import type { Prisma } from '@prisma/client';
import {
  ASSIGNMENT_ROLE_LABELS,
  CASE_OUTCOME_LABELS,
  CASE_STATUS_LABELS,
  CASE_STATUS_TRANSITIONS,
  DEFAULT_LIFECYCLE_BY_CATEGORY,
  PARTY_ROLE_LABELS,
  getLifecycle,
} from '@lexflow/shared';
import { withTenant, type TenantScope } from '../../shared/db/prisma';
import { conflict, notFound, unprocessable } from '../../shared/errors';
import { can, type Actor, type MemberAuth } from '../../shared/http/context';
import { pageMeta } from '../../shared/validation';
import { auditService } from '../audit/audit.service';
import { clientsService } from '../clients/clients.service';
import { courtsService } from '../courts/courts.service';
import { documentsRepository } from '../documents/documents.repository';
import { lawyersService } from '../lawyers/lawyers.service';
import { notificationsService } from '../notifications/notifications.service';
import { organizationsService } from '../organizations/organizations.service';
import { taskAccessWhere } from '../tasks/tasks.service';
import { casesRepository } from './cases.repository';
import type { CaseAssignmentDto, CaseClosureCheckDto, CaseDuplicateField, CaseDuplicatesDto, CaseListItemDto, CaseRef } from './cases.types';
import type {
  AssignLawyerBody,
  ChangeStatusBody,
  CreateCaseBody,
  DuplicateCheckBody,
  EventsQuery,
  ListCasesQuery,
  PartyBody,
  ReferenceBody,
  UpdateCaseBody,
} from './cases.validation';

const NO_MATCH = '00000000-0000-0000-0000-000000000000';
const CLOSURE_LIST_LIMIT = 10;
const DISPOSAL_CANCEL_REASON = 'Case disposed';
/** YYYY-MM-DD of the India Standard Time day containing `d` (IST is UTC+05:30, no DST). */
const istDay = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);

// ----------------------------------------------------------------------------- Access rules

/**
 * "Assigned matters" rule (USER_ROLES.md): members without `cases:read_all` only see cases on which
 * they are an ACTIVE assigned advocate. Applied to every case query and to every module that reads
 * case-linked data (hearings, documents, notes, tasks, dashboard, search).
 */
export function caseAccessWhere(auth: MemberAuth): Prisma.CaseWhereInput {
  if (auth.permissions.has('cases:read_all')) return {};
  return { lawyers: { some: { lawyerId: auth.lawyerProfileId ?? NO_MATCH, unassignedAt: null } } };
}

type ListRow = Awaited<ReturnType<typeof casesRepository.list>>['items'][number];
type AssignmentRow = ListRow['lawyers'][number];

const toAssignment = (a: AssignmentRow): CaseAssignmentDto => ({
  id: a.id,
  assignmentRole: a.assignmentRole,
  assignedAt: a.assignedAt,
  lawyer: {
    id: a.lawyer.id,
    userId: a.lawyer.userId,
    fullName: a.lawyer.membership.user.fullName,
    designation: a.lawyer.designation,
  },
});

const stageLabel = (lifecycleKey: string, stage: string) =>
  getLifecycle(lifecycleKey).stages.find((s) => s.key === stage)?.label ?? stage;

const toListItem = (c: ListRow): CaseListItemDto => {
  const lead = c.lawyers.find((l) => l.assignmentRole === 'LEAD') ?? c.lawyers[0];
  return {
    id: c.id,
    caseRef: c.caseRef,
    title: c.title,
    category: c.category,
    caseType: c.caseType,
    status: c.status,
    priority: c.priority,
    stage: c.stage,
    stageLabel: stageLabel(c.lifecycleConfigKey, c.stage),
    outcome: c.outcome,
    courtCaseNumber: c.courtCaseNumber,
    cnrNumber: c.cnrNumber,
    nextHearingDate: c.nextHearingDate,
    client: c.primaryClient,
    court: c.court,
    leadAdvocate: lead ? { id: lead.lawyer.id, fullName: lead.lawyer.membership.user.fullName } : null,
    archivedAt: c.archivedAt,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
};

async function loadDetail(scope: TenantScope, auth: MemberAuth, id: string) {
  const c = await casesRepository.findDetail(scope, id, caseAccessWhere(auth));
  if (!c) throw notFound('Case');
  const lifecycle = getLifecycle(c.lifecycleConfigKey);
  const nextHearing = await casesRepository.nextHearing(scope, id);
  return {
    ...toListItem(c),
    description: c.description,
    filingNumber: c.filingNumber,
    filingDate: c.filingDate,
    jurisdiction: c.jurisdiction,
    judgeName: c.judgeName,
    closedAt: c.closedAt,
    lifecycle: { key: lifecycle.key, name: lifecycle.name, stages: lifecycle.stages },
    client: c.primaryClient,
    court: c.court,
    courtLocation: c.courtLocation,
    parties: c.parties,
    advocates: c.lawyers.map(toAssignment),
    references: c.courtReferences,
    createdBy: c.createdBy,
    counts: {
      hearings: c._count.hearings,
      documents: c._count.documents,
      openTasks: c._count.tasks,
      notes: c._count.notes,
    },
    nextHearing,
    allowedTransitions: CASE_STATUS_TRANSITIONS[c.status],
  };
}

// ----------------------------------------------------------------------------- Service

export const casesService = {
  /**
   * BL-R1-01 soft duplicate warning. Searches the whole firm (two people registering the same matter is
   * the risk), but only describes matters the caller may open; others are only counted.
   */
  duplicateCheck: (actor: Actor, body: DuplicateCheckBody) =>
    withTenant(actor.auth.organizationId, async (scope): Promise<CaseDuplicatesDto> => {
      const courtCaseNumber = body.courtCaseNumber?.trim() || undefined;
      const rows = await casesRepository.findDuplicates(scope, {
        cnrNumber: body.cnrNumber ?? undefined,
        courtCaseNumber,
        courtId: body.courtId ?? undefined,
        excludeId: body.excludeId,
      });
      if (!rows.length) return { matches: [], restrictedCount: 0 };
      const visible = new Set(await casesRepository.findAccessibleIds(scope, rows.map((r) => r.id), caseAccessWhere(actor.auth)));
      const matches = rows
        .filter((r) => visible.has(r.id))
        .map((r) => {
          const matched: CaseDuplicateField[] = [];
          if (body.cnrNumber && (r.cnrNumber === body.cnrNumber || r.courtReferences.some((x) => x.referenceNumber === body.cnrNumber))) matched.push('cnrNumber');
          if (courtCaseNumber && r.courtCaseNumber?.toLowerCase() === courtCaseNumber.toLowerCase()) matched.push('courtCaseNumber');
          return { id: r.id, caseRef: r.caseRef, title: r.title, status: r.status, archived: r.archivedAt !== null, matched };
        })
        .slice(0, 5);
      return { matches, restrictedCount: rows.length - visible.size };
    }),

  /**
   * Could ANOTHER member open this case? Used before handing them work linked to it (tasks,
   * handover), so assigning never leaks a restricted matter's reference and title.
   */
  async memberCanReadCase(scope: TenantScope, userId: string, caseId: string): Promise<boolean> {
    return (await casesService.memberCaseReader(scope, userId))(caseId);
  },

  /**
   * Same rule as memberCanReadCase for many matters: the member's access is loaded once (2 queries)
   * and the returned check is synchronous. Reflects assignments as they stood when it was built.
   */
  async memberCaseReader(scope: TenantScope, userId: string): Promise<(caseId: string) => boolean> {
    const m = await casesRepository.memberAccessProfile(scope, userId);
    const keys = new Set(m?.role.permissions.map((p) => p.permission.key) ?? []);
    if (!m || !keys.has('cases:read')) return () => false;
    if (keys.has('cases:read_all')) return () => true;
    if (!m.lawyerProfile?.isActive) return () => false;
    const ids = new Set(await casesRepository.activeCaseIds(scope, m.lawyerProfile.id));
    return (caseId) => ids.has(caseId);
  },

  /**
   * For other modules: confirms the case exists in this organization AND the member may access it.
   * Unknown, foreign-tenant and inaccessible cases are indistinguishable (404).
   */
  async assertCaseAccess(scope: TenantScope, auth: MemberAuth, caseId: string, opts: { write?: boolean } = {}): Promise<CaseRef> {
    const c = await casesRepository.findRef(scope, caseId, caseAccessWhere(auth));
    if (!c) throw notFound('Case');
    if (opts.write && c.archivedAt) throw unprocessable('This case is archived and read-only. Restore it first.');
    return c;
  },

  /** Appends to the immutable matter timeline. */
  async recordEvent(
    scope: TenantScope,
    actorUserId: string | null,
    caseId: string,
    eventType: string,
    title: string,
    metadata?: Record<string, unknown>,
  ): Promise<void> {
    await casesRepository.createEvent(scope, {
      caseId,
      actorId: actorUserId,
      eventType,
      title,
      metadataJson: metadata ? (JSON.parse(JSON.stringify(metadata)) as Prisma.InputJsonValue) : undefined,
    });
  },

  async setNextHearingDate(scope: TenantScope, caseId: string, date: Date | null): Promise<void> {
    await casesRepository.update(scope, caseId, { nextHearingDate: date });
  },

  /** User ids of the advocates actively assigned to a case (for notifications). */
  async assignedUserIds(scope: TenantScope, caseId: string): Promise<string[]> {
    return (await casesRepository.activeAssignments(scope, caseId)).map((a) => a.lawyer.userId);
  },

  list: (actor: Actor, q: ListCasesQuery) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const { items, total } = await casesRepository.list(scope, q, caseAccessWhere(actor.auth), actor.auth.lawyerProfileId);
      return { items: items.map(toListItem), meta: pageMeta(q, total) };
    }),

  get: (actor: Actor, id: string) => withTenant(actor.auth.organizationId, (scope) => loadDetail(scope, actor.auth, id)),

  /** Journey 5: client check + case number + parties + lead advocate + timeline + audit, atomically. */
  create: (actor: Actor, body: CreateCaseBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const client = await clientsService.assertExists(scope, body.primaryClientId);
      await courtsService.validatePlacement(scope, { courtId: body.courtId, courtLocationId: body.courtLocationId });

      const lifecycleConfigKey = body.lifecycleConfigKey ?? DEFAULT_LIFECYCLE_BY_CATEGORY[body.category];
      const lifecycle = getLifecycle(lifecycleConfigKey);
      const stage = body.stage ?? lifecycle.stages[0]!.key;
      if (!lifecycle.stages.some((s) => s.key === stage)) throw unprocessable(`Stage "${stage}" is not part of the ${lifecycle.name} lifecycle`);

      let caseRef = body.caseRef;
      if (caseRef) {
        if (await casesRepository.caseRefExists(scope, caseRef)) throw conflict('This case reference is already in use');
      } else {
        do caseRef = await organizationsService.nextCaseRef(scope);
        while (await casesRepository.caseRefExists(scope, caseRef));
      }

      // Lead advocate: as requested, or the creating advocate (so assigned-only advocates keep access).
      const leadLawyerId = body.leadLawyerId ?? actor.auth.lawyerProfileId;
      const lead = leadLawyerId ? await lawyersService.assertActiveLawyer(scope, leadLawyerId) : null;

      const created = await casesRepository.create(scope, {
        primaryClientId: client.id,
        caseRef,
        title: body.title,
        description: body.description ?? null,
        category: body.category,
        caseType: body.caseType,
        priority: body.priority,
        courtId: body.courtId ?? null,
        courtLocationId: body.courtLocationId ?? null,
        courtCaseNumber: body.courtCaseNumber ?? null,
        filingNumber: body.filingNumber ?? null,
        cnrNumber: body.cnrNumber ?? null,
        filingDate: body.filingDate ?? null,
        jurisdiction: body.jurisdiction ?? null,
        judgeName: body.judgeName ?? null,
        lifecycleConfigKey,
        stage,
        createdById: actor.auth.userId,
      });

      for (const party of body.parties) await casesRepository.createParty(scope, created.id, party);
      if (lead) {
        await casesRepository.createAssignment(scope, {
          caseId: created.id,
          lawyerId: lead.id,
          assignmentRole: 'LEAD',
          assignedById: actor.auth.userId,
        });
        await notificationsService.notify(scope, actor.auth.userId, {
          userId: lead.userId,
          type: 'CASE_ASSIGNED',
          title: 'New case assigned to you',
          body: `${caseRef} — ${body.title} (Lead advocate)`,
          link: `/cases/${created.id}`,
        });
      }

      await casesService.recordEvent(scope, actor.auth.userId, created.id, 'CASE_CREATED', `Case ${caseRef} opened`, {
        category: body.category,
        parties: body.parties.length,
      });
      await auditService.record(scope, actor, {
        action: 'case.create',
        resourceType: 'Case',
        resourceId: created.id,
        after: { ...created, parties: body.parties.map((p) => ({ role: p.partyRole, name: p.name })), leadLawyerId: lead?.id ?? null },
      });
      // The creator may lack cases:read_all; a lead was auto-assigned above when possible.
      const visible = await casesRepository.findRef(scope, created.id, caseAccessWhere(actor.auth));
      return visible ? loadDetail(scope, actor.auth, created.id) : { id: created.id, caseRef, title: created.title, visible: false };
    }),

  update: (actor: Actor, id: string, body: UpdateCaseBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      await casesService.assertCaseAccess(scope, actor.auth, id, { write: true });
      const before = (await casesRepository.findRaw(scope, id))!;

      if (body.primaryClientId && body.primaryClientId !== before.primaryClientId) {
        await clientsService.assertExists(scope, body.primaryClientId);
      }
      const courtId = body.courtId !== undefined ? body.courtId : before.courtId;
      const courtLocationId = body.courtLocationId !== undefined ? body.courtLocationId : before.courtLocationId;
      await courtsService.validatePlacement(scope, { courtId, courtLocationId });

      const data: Prisma.CaseUncheckedUpdateInput = { ...body };
      if (body.lifecycleConfigKey && body.lifecycleConfigKey !== before.lifecycleConfigKey) {
        const lifecycle = getLifecycle(body.lifecycleConfigKey);
        if (!lifecycle.stages.some((s) => s.key === before.stage)) data.stage = lifecycle.stages[0]!.key;
      }
      const updated = await casesRepository.update(scope, id, data);
      const clientChanged = !!body.primaryClientId && body.primaryClientId !== before.primaryClientId;
      const documentsMoved = clientChanged ? await documentsRepository.relinkCaseClient(scope, id, before.primaryClientId, body.primaryClientId!) : 0;

      const changed = (Object.keys(body) as (keyof UpdateCaseBody)[]).filter(
        (k) => body[k] !== undefined && JSON.stringify(body[k]) !== JSON.stringify(before[k as keyof typeof before]),
      );
      if (changed.length) {
        // A CNR arriving after filing is a milestone of its own (BL-R1-02), not just "details updated".
        if (changed.includes('cnrNumber')) {
          const next = body.cnrNumber ?? null;
          const [eventType, title] = !before.cnrNumber
            ? ['CNR_RECORDED', `CNR recorded: ${next}`]
            : !next
              ? ['CNR_REMOVED', `CNR removed (was ${before.cnrNumber})`]
              : ['CNR_CHANGED', `CNR changed: ${before.cnrNumber} → ${next}`];
          await casesService.recordEvent(scope, actor.auth.userId, id, eventType, title, { previous: before.cnrNumber, current: next });
        }
        const others = changed.filter((k) => k !== 'cnrNumber');
        if (others.length) {
          await casesService.recordEvent(scope, actor.auth.userId, id, 'CASE_UPDATED', `Case details updated (${others.join(', ')})`, {
            fields: others,
            ...(clientChanged ? { documentsMoved } : {}),
          });
        }
        await auditService.record(scope, actor, { action: 'case.update', resourceType: 'Case', resourceId: id, before, after: updated });
      }
      return loadDetail(scope, actor.auth, id);
    }),

  /**
   * BL-R1-06 closure checklist: open tasks and future hearings the user should deal with before
   * disposing of the matter. Read-only; nothing is changed here.
   */
  closureCheck: (actor: Actor, id: string) =>
    withTenant(actor.auth.organizationId, async (scope): Promise<CaseClosureCheckDto> => {
      await casesService.assertCaseAccess(scope, actor.auth, id);
      const now = new Date();
      const [openTaskCount, openTasks, hearings] = await Promise.all([
        casesRepository.countOpenTasks(scope, id),
        // Only tasks the member could open are described; the total is a count only.
        can(actor.auth, 'tasks:read') ? casesRepository.openTasks(scope, id, taskAccessWhere(actor.auth), CLOSURE_LIST_LIMIT) : Promise.resolve([]),
        casesRepository.futureHearings(scope, id, now, CLOSURE_LIST_LIMIT),
      ]);
      return { openTasks, openTaskCount, futureHearings: hearings.items, futureHearingCount: hearings.total };
    }),

  /**
   * Lifecycle status with an explicit transition table. Closing (disposal, BL-R1-06) requires an
   * outcome and records the disposal date; future hearings are cancelled only when the caller asks
   * (`cancelFutureHearings`), and open tasks are never touched.
   */
  changeStatus: (actor: Actor, id: string, body: ChangeStatusBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const ref = await casesService.assertCaseAccess(scope, actor.auth, id, { write: true });
      if (ref.status === body.status) return loadDetail(scope, actor.auth, id);
      if (!CASE_STATUS_TRANSITIONS[ref.status].includes(body.status)) {
        throw unprocessable(`A case cannot move from ${CASE_STATUS_LABELS[ref.status]} to ${CASE_STATUS_LABELS[body.status]}`);
      }
      const closing = body.status === 'CLOSED';
      if (closing && !body.outcome) {
        throw unprocessable('Record the case outcome to close it', [{ path: 'outcome', message: 'Required when closing' }]);
      }
      const now = new Date();
      const disposedAt = closing ? (body.disposalDate ?? now) : null;
      if (disposedAt && body.disposalDate) {
        const raw = (await casesRepository.findRaw(scope, id))!;
        // Compare calendar days: filingDate is a DATE column, the disposal date is an instant (IST day).
        if (raw.filingDate && istDay(disposedAt) < raw.filingDate.toISOString().slice(0, 10)) {
          throw unprocessable('The disposal date cannot be before the filing date', [
            { path: 'disposalDate', message: 'Must be on or after the filing date' },
          ]);
        }
      }
      const data: Prisma.CaseUncheckedUpdateInput = closing
        ? { status: 'CLOSED', outcome: body.outcome, closedAt: disposedAt, nextHearingDate: null }
        : { status: body.status, ...(ref.status === 'CLOSED' ? { outcome: null, closedAt: null } : {}) };
      await casesRepository.update(scope, id, data);

      // Same transaction as the status change: either both happen or neither does.
      let cancelledHearingIds: string[] = [];
      if (closing && body.cancelFutureHearings) {
        cancelledHearingIds = await casesRepository.futureHearingIds(scope, id, now);
        if (cancelledHearingIds.length) {
          await casesRepository.cancelHearings(scope, id, cancelledHearingIds, DISPOSAL_CANCEL_REASON);
          for (const hearingId of cancelledHearingIds) {
            await auditService.record(scope, actor, {
              action: 'hearing.cancel',
              resourceType: 'Hearing',
              resourceId: hearingId,
              metadata: { reason: DISPOSAL_CANCEL_REASON, caseId: id, via: 'case.status_change' },
            });
          }
        }
      }

      const title = closing
        ? `Case closed — ${CASE_OUTCOME_LABELS[body.outcome!]}`
        : `Status changed: ${CASE_STATUS_LABELS[ref.status]} → ${CASE_STATUS_LABELS[body.status]}`;
      await casesService.recordEvent(scope, actor.auth.userId, id, 'STATUS_CHANGED', title, {
        from: ref.status,
        to: body.status,
        outcome: body.outcome ?? null,
        reason: body.reason ?? null,
        ...(closing ? { disposalDate: disposedAt, cancelledHearings: cancelledHearingIds.length } : {}),
      });
      if (cancelledHearingIds.length) {
        const n = cancelledHearingIds.length;
        await casesService.recordEvent(
          scope,
          actor.auth.userId,
          id,
          'HEARING_CANCELLED',
          `${n} future hearing${n === 1 ? '' : 's'} cancelled — ${DISPOSAL_CANCEL_REASON}`,
          { hearingIds: cancelledHearingIds },
        );
      }
      await auditService.record(scope, actor, {
        action: 'case.status_change',
        resourceType: 'Case',
        resourceId: id,
        before: { status: ref.status },
        after: { status: body.status, outcome: body.outcome ?? null, ...(closing ? { closedAt: disposedAt } : {}) },
        metadata: { reason: body.reason ?? null, ...(closing ? { cancelledHearingIds } : {}) },
      });
      return loadDetail(scope, actor.auth, id);
    }),

  changeStage: (actor: Actor, id: string, stage: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      await casesService.assertCaseAccess(scope, actor.auth, id, { write: true });
      const before = (await casesRepository.findRaw(scope, id))!;
      if (before.status === 'CLOSED') throw unprocessable('Reopen the case before changing its stage');
      const lifecycle = getLifecycle(before.lifecycleConfigKey);
      const target = lifecycle.stages.find((s) => s.key === stage);
      if (!target) throw unprocessable(`"${stage}" is not a stage of the ${lifecycle.name} lifecycle`);
      if (before.stage === stage) return loadDetail(scope, actor.auth, id);
      await casesRepository.update(scope, id, { stage });
      await casesService.recordEvent(
        scope,
        actor.auth.userId,
        id,
        'STAGE_CHANGED',
        `Stage: ${stageLabel(before.lifecycleConfigKey, before.stage)} → ${target.label}`,
        { from: before.stage, to: stage },
      );
      await auditService.record(scope, actor, {
        action: 'case.stage_change',
        resourceType: 'Case',
        resourceId: id,
        before: { stage: before.stage },
        after: { stage },
      });
      return loadDetail(scope, actor.auth, id);
    }),

  archive: (actor: Actor, id: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const ref = await casesService.assertCaseAccess(scope, actor.auth, id);
      if (ref.archivedAt) return loadDetail(scope, actor.auth, id);
      if (ref.status !== 'CLOSED') throw unprocessable('Only closed cases can be archived');
      await casesRepository.update(scope, id, { archivedAt: new Date() });
      await casesService.recordEvent(scope, actor.auth.userId, id, 'CASE_ARCHIVED', 'Case archived');
      await auditService.record(scope, actor, { action: 'case.archive', resourceType: 'Case', resourceId: id });
      return loadDetail(scope, actor.auth, id);
    }),

  restore: (actor: Actor, id: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const ref = await casesService.assertCaseAccess(scope, actor.auth, id);
      if (!ref.archivedAt) return loadDetail(scope, actor.auth, id);
      await casesRepository.update(scope, id, { archivedAt: null });
      await casesService.recordEvent(scope, actor.auth.userId, id, 'CASE_RESTORED', 'Case restored from archive');
      await auditService.record(scope, actor, { action: 'case.restore', resourceType: 'Case', resourceId: id });
      return loadDetail(scope, actor.auth, id);
    }),

  // ---- parties (REQ-CASE-002)
  listParties: (actor: Actor, caseId: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      await casesService.assertCaseAccess(scope, actor.auth, caseId);
      return casesRepository.listParties(scope, caseId);
    }),

  addParty: (actor: Actor, caseId: string, body: PartyBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      await casesService.assertCaseAccess(scope, actor.auth, caseId, { write: true });
      const party = await casesRepository.createParty(scope, caseId, body);
      await casesService.recordEvent(scope, actor.auth.userId, caseId, 'PARTY_ADDED', `${PARTY_ROLE_LABELS[body.partyRole]} added: ${body.name}`);
      await auditService.record(scope, actor, { action: 'case.party_add', resourceType: 'CaseParty', resourceId: party.id, after: party });
      return party;
    }),

  updateParty: (actor: Actor, caseId: string, partyId: string, body: PartyBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      await casesService.assertCaseAccess(scope, actor.auth, caseId, { write: true });
      const before = await casesRepository.findParty(scope, caseId, partyId);
      if (!before) throw notFound('Party');
      const party = await casesRepository.updateParty(scope, partyId, body);
      await auditService.record(scope, actor, { action: 'case.party_update', resourceType: 'CaseParty', resourceId: partyId, before, after: party });
      return party;
    }),

  removeParty: (actor: Actor, caseId: string, partyId: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      await casesService.assertCaseAccess(scope, actor.auth, caseId, { write: true });
      const before = await casesRepository.findParty(scope, caseId, partyId);
      if (!before) throw notFound('Party');
      await casesRepository.deleteParty(scope, partyId);
      await casesService.recordEvent(scope, actor.auth.userId, caseId, 'PARTY_REMOVED', `${PARTY_ROLE_LABELS[before.partyRole]} removed: ${before.name}`);
      await auditService.record(scope, actor, { action: 'case.party_remove', resourceType: 'CaseParty', resourceId: partyId, before });
      return { id: partyId };
    }),

  // ---- advocate assignments (Journey 7)
  listAssignments: (actor: Actor, caseId: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      await casesService.assertCaseAccess(scope, actor.auth, caseId);
      return (await casesRepository.activeAssignments(scope, caseId)).map(toAssignment);
    }),

  assignLawyer: (actor: Actor, caseId: string, body: AssignLawyerBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const ref = await casesService.assertCaseAccess(scope, actor.auth, caseId, { write: true });
      const lawyer = await lawyersService.assertActiveLawyer(scope, body.lawyerId);
      const current = await casesRepository.activeAssignments(scope, caseId);
      if (current.some((a) => a.lawyerId === lawyer.id)) throw conflict('This advocate is already assigned to the case');

      if (body.assignmentRole === 'LEAD') {
        // Only one lead advocate at a time: the previous lead becomes assisting.
        for (const a of current.filter((x) => x.assignmentRole === 'LEAD')) {
          await casesRepository.updateAssignment(scope, a.id, { assignmentRole: 'ASSISTING' });
        }
      }
      const assignment = await casesRepository.createAssignment(scope, {
        caseId,
        lawyerId: lawyer.id,
        assignmentRole: body.assignmentRole,
        assignedById: actor.auth.userId,
      });
      const name = lawyer.membership.user.fullName;
      await casesService.recordEvent(
        scope,
        actor.auth.userId,
        caseId,
        'ADVOCATE_ASSIGNED',
        `${name} assigned as ${ASSIGNMENT_ROLE_LABELS[body.assignmentRole]}`,
        { lawyerId: lawyer.id, role: body.assignmentRole },
      );
      await auditService.record(scope, actor, {
        action: 'case.lawyer_assign',
        resourceType: 'CaseLawyer',
        resourceId: assignment.id,
        after: { caseId, lawyerId: lawyer.id, assignmentRole: body.assignmentRole },
      });
      await notificationsService.notify(scope, actor.auth.userId, {
        userId: lawyer.userId,
        type: 'CASE_ASSIGNED',
        title: 'You were assigned to a case',
        body: `${ref.caseRef} — ${ref.title} (${ASSIGNMENT_ROLE_LABELS[body.assignmentRole]})`,
        link: `/cases/${caseId}`,
      });
      return toAssignment(assignment);
    }),

  unassignLawyer: (actor: Actor, caseId: string, assignmentId: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      await casesService.assertCaseAccess(scope, actor.auth, caseId, { write: true });
      const assignment = await casesRepository.findAssignment(scope, caseId, assignmentId);
      if (!assignment) throw notFound('Assignment');
      // UNASSIGN-01: a matter with a team keeps a lead, and nobody removes their own only way in.
      const others = (await casesRepository.activeAssignments(scope, caseId)).filter((a) => a.id !== assignmentId);
      if (assignment.assignmentRole === 'LEAD' && others.length > 0) {
        throw unprocessable('Assign another advocate as lead first (this one then becomes assisting), then remove them.');
      }
      if (assignment.lawyerId === actor.auth.lawyerProfileId && !actor.auth.permissions.has('cases:read_all')) {
        throw unprocessable('Removing yourself would end your access to this matter. Ask a colleague who can see all matters, or hand it over.');
      }
      await casesRepository.updateAssignment(scope, assignmentId, { unassignedAt: new Date() });
      await casesService.recordEvent(
        scope,
        actor.auth.userId,
        caseId,
        'ADVOCATE_UNASSIGNED',
        `${assignment.lawyer.membership.user.fullName} removed from the case`,
        { lawyerId: assignment.lawyerId },
      );
      await auditService.record(scope, actor, {
        action: 'case.lawyer_unassign',
        resourceType: 'CaseLawyer',
        resourceId: assignmentId,
        before: { lawyerId: assignment.lawyerId, assignmentRole: assignment.assignmentRole },
      });
      return { id: assignmentId };
    }),

  // ---- court references (CNR / filing / registration numbers)
  listReferences: (actor: Actor, caseId: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      await casesService.assertCaseAccess(scope, actor.auth, caseId);
      return casesRepository.listReferences(scope, caseId);
    }),

  addReference: (actor: Actor, caseId: string, body: ReferenceBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      await casesService.assertCaseAccess(scope, actor.auth, caseId, { write: true });
      if (body.courtId) await courtsService.validatePlacement(scope, { courtId: body.courtId });
      const ref = await casesRepository.createReference(scope, caseId, { ...body, referenceNumber: body.referenceNumber.toUpperCase() });
      await casesService.recordEvent(scope, actor.auth.userId, caseId, 'REFERENCE_ADDED', `${body.referenceType} reference added: ${ref.referenceNumber}`);
      await auditService.record(scope, actor, { action: 'case.reference_add', resourceType: 'CourtCaseReference', resourceId: ref.id, after: ref });
      return ref;
    }),

  removeReference: (actor: Actor, caseId: string, referenceId: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      await casesService.assertCaseAccess(scope, actor.auth, caseId, { write: true });
      const before = await casesRepository.findReference(scope, caseId, referenceId);
      if (!before) throw notFound('Reference');
      await casesRepository.deleteReference(scope, referenceId);
      await auditService.record(scope, actor, { action: 'case.reference_remove', resourceType: 'CourtCaseReference', resourceId: referenceId, before });
      return { id: referenceId };
    }),

  // ---- timeline
  events: (actor: Actor, caseId: string, q: EventsQuery) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      await casesService.assertCaseAccess(scope, actor.auth, caseId);
      const { items, total } = await casesRepository.listEvents(scope, caseId, q);
      return { items, meta: pageMeta(q, total) };
    }),
};
