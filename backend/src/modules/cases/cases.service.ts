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
import type { Actor, MemberAuth } from '../../shared/http/context';
import { pageMeta } from '../../shared/validation';
import { auditService } from '../audit/audit.service';
import { clientsService } from '../clients/clients.service';
import { courtsService } from '../courts/courts.service';
import { lawyersService } from '../lawyers/lawyers.service';
import { notificationsService } from '../notifications/notifications.service';
import { organizationsService } from '../organizations/organizations.service';
import { casesRepository } from './cases.repository';
import type { CaseAssignmentDto, CaseListItemDto, CaseRef } from './cases.types';
import type {
  AssignLawyerBody,
  ChangeStatusBody,
  CreateCaseBody,
  EventsQuery,
  ListCasesQuery,
  PartyBody,
  ReferenceBody,
  UpdateCaseBody,
} from './cases.validation';

const NO_MATCH = '00000000-0000-0000-0000-000000000000';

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

      const changed = (Object.keys(body) as (keyof UpdateCaseBody)[]).filter(
        (k) => body[k] !== undefined && JSON.stringify(body[k]) !== JSON.stringify(before[k as keyof typeof before]),
      );
      if (changed.length) {
        await casesService.recordEvent(scope, actor.auth.userId, id, 'CASE_UPDATED', `Case details updated (${changed.join(', ')})`, {
          fields: changed,
        });
        await auditService.record(scope, actor, { action: 'case.update', resourceType: 'Case', resourceId: id, before, after: updated });
      }
      return loadDetail(scope, actor.auth, id);
    }),

  /** Lifecycle status with an explicit transition table; closing requires an outcome. */
  changeStatus: (actor: Actor, id: string, body: ChangeStatusBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const ref = await casesService.assertCaseAccess(scope, actor.auth, id, { write: true });
      if (ref.status === body.status) return loadDetail(scope, actor.auth, id);
      if (!CASE_STATUS_TRANSITIONS[ref.status].includes(body.status)) {
        throw unprocessable(`A case cannot move from ${CASE_STATUS_LABELS[ref.status]} to ${CASE_STATUS_LABELS[body.status]}`);
      }
      if (body.status === 'CLOSED' && !body.outcome) {
        throw unprocessable('Record the case outcome to close it', [{ path: 'outcome', message: 'Required when closing' }]);
      }
      const data: Prisma.CaseUncheckedUpdateInput =
        body.status === 'CLOSED'
          ? { status: 'CLOSED', outcome: body.outcome, closedAt: new Date(), nextHearingDate: null }
          : { status: body.status, ...(ref.status === 'CLOSED' ? { outcome: null, closedAt: null } : {}) };
      await casesRepository.update(scope, id, data);

      if (body.status === 'CLOSED') {
        // Pending hearings of a closed matter are cancelled so calendars and conflict checks stay accurate.
        await casesRepository.cancelPendingHearings(scope, id);
      }

      const title =
        body.status === 'CLOSED'
          ? `Case closed — ${CASE_OUTCOME_LABELS[body.outcome!]}`
          : `Status changed: ${CASE_STATUS_LABELS[ref.status]} → ${CASE_STATUS_LABELS[body.status]}`;
      await casesService.recordEvent(scope, actor.auth.userId, id, 'STATUS_CHANGED', title, {
        from: ref.status,
        to: body.status,
        outcome: body.outcome ?? null,
        reason: body.reason ?? null,
      });
      await auditService.record(scope, actor, {
        action: 'case.status_change',
        resourceType: 'Case',
        resourceId: id,
        before: { status: ref.status },
        after: { status: body.status, outcome: body.outcome ?? null },
        metadata: { reason: body.reason ?? null },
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
