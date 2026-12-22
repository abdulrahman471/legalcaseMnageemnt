import type { Prisma } from '@prisma/client';
import { OBLIGATION_KIND_LABELS } from '@lexflow/shared';
import { withTenant, type TenantScope } from '../../shared/db/prisma';
import { forbidden, notFound, unprocessable } from '../../shared/errors';
import { can, type Actor, type MemberAuth } from '../../shared/http/context';
import { pageMeta } from '../../shared/validation';
import { auditService } from '../audit/audit.service';
import { caseAccessWhere, casesService } from '../cases/cases.service';
import { documentAccessWhere } from '../documents/documents.service';
import { notificationsService } from '../notifications/notifications.service';
import { obligationsRepository, type ObligationRow } from './obligations.repository';
import type { ObligationDto, ObligationSummaryDto } from './obligations.types';
import type { CreateObligationBody, ListObligationsQuery, UpdateObligationBody } from './obligations.validation';

const RESOLVED = new Set(['COMPLIED', 'WAIVED']);
const DAY = 86_400_000;

/** Today as a calendar date in India (court dates are IST days), at 00:00 UTC like the DATE column. */
function istToday(now = new Date()): Date {
  const ist = new Date(now.getTime() + 330 * 60_000);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()));
}
const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

const toDto = (o: ObligationRow, today: Date, visibleEvidence: Set<string>): ObligationDto => ({
  id: o.id,
  caseId: o.caseId,
  case: o.case,
  hearingId: o.hearingId,
  kind: o.kind,
  title: o.title,
  details: o.details,
  reference: o.reference,
  directedOn: day(o.directedOn),
  dueDate: day(o.dueDate),
  status: o.status,
  isOverdue: !RESOLVED.has(o.status) && !!o.dueDate && o.dueDate.getTime() < today.getTime(),
  owner: o.owner,
  resolutionNote: o.resolutionNote,
  // A private or deleted proof document is not named to someone who may not open it (same rule as the timeline).
  evidenceDocument: o.evidenceDocument && visibleEvidence.has(o.evidenceDocument.id) ? o.evidenceDocument : null,
  evidenceRestricted: !!o.evidenceDocument && !visibleEvidence.has(o.evidenceDocument.id),
  resolvedAt: o.resolvedAt,
  resolvedBy: o.resolvedBy,
  createdBy: o.createdBy,
  createdAt: o.createdAt,
  updatedAt: o.updatedAt,
});

/** The owner must be able to open the matter, or the duty lands on someone who cannot act on it. */
async function assertOwner(scope: TenantScope, ownerId: string | null | undefined, caseId: string) {
  if (!ownerId) return;
  if (!(await casesService.memberCanReadCase(scope, ownerId, caseId)) || !(await obligationsRepository.memberCanWriteCases(scope, ownerId))) {
    throw unprocessable('The owner must be able to open and update this matter. Assign them to the matter first.', [
      { path: 'ownerId', message: 'No access to this matter' },
    ]);
  }
}

/** Evidence the caller may open; members without documents:read see none of it by name. */
async function visibleEvidence(scope: TenantScope, auth: MemberAuth, rows: ObligationRow[]): Promise<Set<string>> {
  if (!can(auth, 'documents:read')) return new Set();
  const ids = [...new Set(rows.flatMap((o) => (o.evidenceDocumentId ? [o.evidenceDocumentId] : [])))];
  return obligationsRepository.visibleDocumentIds(scope, ids, documentAccessWhere(auth));
}

async function assertHearing(scope: TenantScope, hearingId: string | null | undefined, caseId: string) {
  if (hearingId && !(await obligationsRepository.hearingOnCase(scope, hearingId, caseId))) {
    throw unprocessable('The hearing is not on this matter', [{ path: 'hearingId', message: 'Not on this matter' }]);
  }
}

async function load(scope: TenantScope, auth: MemberAuth, id: string, write = false) {
  // A write locks the row first: concurrent edits see each other's result and get a 422, not a CHECK error.
  if (write) await obligationsRepository.lockForUpdate(scope, id);
  const o = await obligationsRepository.findById(scope, id);
  if (!o) throw notFound('Obligation');
  // Same rule as the matter: unknown, foreign and inaccessible look alike (404); archived is read-only.
  await casesService.assertCaseAccess(scope, auth, o.caseId, { write });
  return o;
}

/**
 * Records a duty on a matter inside the caller's transaction, with every rule of the register (write
 * access, hearing and owner on the matter, due date not before the order), the timeline, the audit and
 * the owner's notification. Used by the create route and by order-to-deadline proposals.
 */
export async function createObligationInScope(scope: TenantScope, actor: Actor, caseId: string, body: CreateObligationBody): Promise<ObligationDto> {
  const ref = await casesService.assertCaseAccess(scope, actor.auth, caseId, { write: true });
  await assertHearing(scope, body.hearingId, caseId);
  await assertOwner(scope, body.ownerId, caseId);
  if (body.directedOn && body.dueDate && body.dueDate < body.directedOn) {
    throw unprocessable('The due date is before the date of the order', [{ path: 'dueDate', message: 'Before the order date' }]);
  }
  const o = await obligationsRepository.create(scope, {
    caseId,
    kind: body.kind,
    title: body.title,
    details: body.details ?? null,
    reference: body.reference ?? null,
    hearingId: body.hearingId ?? null,
    directedOn: body.directedOn ?? null,
    dueDate: body.dueDate ?? null,
    ownerId: body.ownerId ?? null,
    createdById: actor.auth.userId,
  });
  await casesService.recordEvent(scope, actor.auth.userId, caseId, 'OBLIGATION_ADDED', `${OBLIGATION_KIND_LABELS[o.kind]}: ${o.title}`.slice(0, 300), {
    obligationId: o.id,
    kind: o.kind,
    dueDate: day(o.dueDate),
  });
  await auditService.record(scope, actor, { action: 'obligation.create', resourceType: 'Obligation', resourceId: o.id, after: o });
  if (o.ownerId) {
    await notificationsService.notify(scope, actor.auth.userId, {
      userId: o.ownerId,
      type: 'OBLIGATION_ASSIGNED',
      title: `${OBLIGATION_KIND_LABELS[o.kind]} assigned to you`,
      body: `${ref.caseRef}: ${o.title}`.slice(0, 300),
      link: `/cases/${caseId}?tab=compliance`,
    });
  }
  return toDto(o, istToday(), await visibleEvidence(scope, actor.auth, [o]));
}

export const obligationsService = {
  /** Firm register: every open duty on matters the member can open. */
  list: (actor: Actor, q: ListObligationsQuery) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const today = istToday();
      const { rows, total } = await obligationsRepository.list(scope, caseAccessWhere(actor.auth), q, actor.auth.userId, today);
      const visible = await visibleEvidence(scope, actor.auth, rows);
      return { data: rows.map((o) => toDto(o, today, visible)), meta: pageMeta(q, total) };
    }),

  summary: (actor: Actor): Promise<ObligationSummaryDto> =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const today = istToday();
      return obligationsRepository.summary(scope, caseAccessWhere(actor.auth), today, new Date(today.getTime() + 7 * DAY));
    }),

  listForCase: (actor: Actor, caseId: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      await casesService.assertCaseAccess(scope, actor.auth, caseId);
      const today = istToday();
      const rows = await obligationsRepository.listForCase(scope, caseId);
      const visible = await visibleEvidence(scope, actor.auth, rows);
      return rows.map((o) => toDto(o, today, visible));
    }),

  create: (actor: Actor, caseId: string, body: CreateObligationBody) =>
    withTenant(actor.auth.organizationId, (scope) => createObligationInScope(scope, actor, caseId, body)),

  update: (actor: Actor, id: string, body: UpdateObligationBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const before = await load(scope, actor.auth, id, true);
      await assertHearing(scope, body.hearingId, before.caseId);
      const ownerChanged = body.ownerId !== undefined && body.ownerId !== before.ownerId;
      if (ownerChanged) await assertOwner(scope, body.ownerId, before.caseId);
      if (body.evidenceDocumentId && !can(actor.auth, 'documents:read')) throw forbidden('Attaching a document needs permission to read documents');
      if (body.evidenceDocumentId && !(await obligationsRepository.documentOnCase(scope, body.evidenceDocumentId, before.caseId, documentAccessWhere(actor.auth)))) {
        throw unprocessable('The evidence must be a document on this matter that you can open', [
          { path: 'evidenceDocumentId', message: 'Not a document on this matter' },
        ]);
      }
      const directedOn = body.directedOn !== undefined ? body.directedOn : before.directedOn;
      const dueDate = body.dueDate !== undefined ? body.dueDate : before.dueDate;
      if (directedOn && dueDate && dueDate < directedOn) {
        throw unprocessable('The due date is before the date of the order', [{ path: 'dueDate', message: 'Before the order date' }]);
      }

      const status = body.status ?? before.status;
      const wasResolved = RESOLVED.has(before.status);
      const nowResolved = RESOLVED.has(status);
      const note = body.resolutionNote !== undefined ? body.resolutionNote : before.resolutionNote;
      const evidence = body.evidenceDocumentId !== undefined ? body.evidenceDocumentId : before.evidenceDocumentId;
      if (status === 'WAIVED' && !note) {
        throw unprocessable('Say why the obligation is waived', [{ path: 'resolutionNote', message: 'Required to waive' }]);
      }
      if (status === 'COMPLIED' && !note && !evidence) {
        throw unprocessable('Record how it was complied with: a note or a document', [{ path: 'resolutionNote', message: 'Note or evidence required' }]);
      }

      const data: Prisma.ObligationUncheckedUpdateInput = {
        ...(body.kind ? { kind: body.kind } : {}),
        ...(body.title ? { title: body.title } : {}),
        ...(body.details !== undefined ? { details: body.details } : {}),
        ...(body.reference !== undefined ? { reference: body.reference } : {}),
        ...(body.hearingId !== undefined ? { hearingId: body.hearingId } : {}),
        ...(body.directedOn !== undefined ? { directedOn: body.directedOn } : {}),
        ...(body.dueDate !== undefined ? { dueDate: body.dueDate } : {}),
        ...(ownerChanged ? { ownerId: body.ownerId } : {}),
        ...(body.evidenceDocumentId !== undefined ? { evidenceDocumentId: body.evidenceDocumentId } : {}),
        ...(body.status ? { status } : {}),
        resolutionNote: nowResolved ? note : body.resolutionNote !== undefined ? body.resolutionNote : before.resolutionNote,
        // Resolution is stamped by the server, never taken from the request.
        // Stamped on every change into a resolved state (complied → waived records who waived it).
        ...(nowResolved && status !== before.status ? { resolvedAt: new Date(), resolvedById: actor.auth.userId } : {}),
        ...(!nowResolved && wasResolved ? { resolvedAt: null, resolvedById: null } : {}),
      };
      const o = await obligationsRepository.update(scope, id, data);

      if (nowResolved !== wasResolved || (nowResolved && status !== before.status)) {
        const verb = !nowResolved ? 'reopened' : status === 'COMPLIED' ? 'complied with' : 'waived';
        await casesService.recordEvent(scope, actor.auth.userId, o.caseId, nowResolved ? 'OBLIGATION_RESOLVED' : 'OBLIGATION_REOPENED', `${OBLIGATION_KIND_LABELS[o.kind]} ${verb}: ${o.title}`.slice(0, 300), {
          obligationId: o.id,
          status: o.status,
          evidenceDocumentId: o.evidenceDocumentId,
        });
      }
      await auditService.record(scope, actor, { action: nowResolved !== wasResolved ? 'obligation.status_change' : 'obligation.update', resourceType: 'Obligation', resourceId: id, before, after: o });
      if (ownerChanged && o.ownerId) {
        await notificationsService.notify(scope, actor.auth.userId, {
          userId: o.ownerId,
          type: 'OBLIGATION_ASSIGNED',
          title: `${OBLIGATION_KIND_LABELS[o.kind]} assigned to you`,
          body: `${o.case.caseRef}: ${o.title}`.slice(0, 300),
          link: `/cases/${o.caseId}?tab=compliance`,
        });
      }
      return toDto(o, istToday(), await visibleEvidence(scope, actor.auth, [o]));
    }),
};

export { istToday };
