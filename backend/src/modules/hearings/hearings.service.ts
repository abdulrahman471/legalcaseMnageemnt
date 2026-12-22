import type { Prisma } from '@prisma/client';
import { HEARING_TYPE_LABELS } from '@lexflow/shared';
import { withTenant, type TenantScope } from '../../shared/db/prisma';
import { AppError, notFound, unprocessable } from '../../shared/errors';
import { can, type Actor, type MemberAuth } from '../../shared/http/context';
import { buildIcs } from '../../shared/calendar/ics';
import { formatIstDateTime, istYmd } from '../../shared/format';
import { pageMeta } from '../../shared/validation';
import { auditService } from '../audit/audit.service';
import { caseAccessWhere, casesService } from '../cases/cases.service';
import { courtsService } from '../courts/courts.service';
import { lawyersService } from '../lawyers/lawyers.service';
import { notificationsService } from '../notifications/notifications.service';
import { taskAccessWhere } from '../tasks/tasks.service';
import { usersService } from '../users/users.service';
import { hearingsRepository } from './hearings.repository';
import type { HearingConflict, HearingDto, RelatedTaskDto } from './hearings.types';
import type {
  CalendarExportQuery,
  CalendarQuery,
  ConflictsQuery,
  CreateHearingBody,
  ListHearingsQuery,
  OutcomeBody,
  ParticipantBody,
  UpdateHearingBody,
} from './hearings.validation';

const MINUTE = 60_000;
const IST_OFFSET = 330 * MINUTE;
const RELATED_TASK_LIMIT = 20;

/** Last instant of the India Standard Time calendar day containing `d` (IST has no DST). */
const endOfIstDay = (d: Date): Date => {
  const ist = new Date(d.getTime() + IST_OFFSET);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), 23, 59, 59, 999) - IST_OFFSET);
};

type HearingRow = Awaited<ReturnType<typeof hearingsRepository.create>>;

const toDto = (h: HearingRow): HearingDto => ({
  id: h.id,
  startAt: h.startAt,
  endAt: h.endAt,
  hearingType: h.hearingType,
  status: h.status,
  purpose: h.purpose,
  causeListItemNo: h.causeListItemNo,
  judgeName: h.judgeName,
  outcomeSummary: h.outcomeSummary,
  adjournmentReason: h.adjournmentReason,
  orderSummary: h.orderSummary,
  nextHearingDate: h.nextHearingDate,
  rescheduledFromId: h.rescheduledFromId,
  conflictOverrideReason: h.conflictOverrideReason,
  case: h.case,
  court: h.court,
  courtLocation: h.courtLocation,
  courtroom: h.courtroom,
  assignedLawyer: h.assignedLawyer
    ? { id: h.assignedLawyer.id, userId: h.assignedLawyer.userId, fullName: h.assignedLawyer.membership.user.fullName }
    : null,
  createdAt: h.createdAt,
});

/** Hearings are visible exactly when their case is visible to the member. */
const accessWhere = (auth: MemberAuth): Prisma.HearingWhereInput => {
  const caseWhere = caseAccessWhere(auth);
  return Object.keys(caseWhere).length ? { case: caseWhere } : {};
};

/**
 * Overlap detection across the WHOLE organization (scheduling integrity must not depend on what the
 * scheduler can see). Details of matters the member cannot access are redacted.
 */
async function detectConflicts(
  scope: TenantScope,
  auth: MemberAuth,
  start: Date,
  end: Date,
  filters: { assignedLawyerId?: string | null; courtroomId?: string | null; excludeId?: string | null },
): Promise<HearingConflict[]> {
  const rows = await hearingsRepository.overlapping(scope, start, end, filters);
  if (rows.length === 0) return [];
  const visibleCaseIds = await hearingsRepository.visibleCaseIds(
    scope,
    [...new Set(rows.map((r) => r.caseId))],
    caseAccessWhere(auth),
  );
  const conflicts: HearingConflict[] = [];
  for (const r of rows) {
    const visible = visibleCaseIds.has(r.caseId);
    const base = {
      hearingId: r.id,
      startAt: r.startAt,
      endAt: r.endAt,
      caseRef: visible ? r.case.caseRef : null,
      caseTitle: visible ? r.case.title : 'Another matter (restricted)',
    };
    if (filters.assignedLawyerId && r.assignedLawyerId === filters.assignedLawyerId) {
      conflicts.push({ ...base, kind: 'ADVOCATE', blocking: true });
    }
    if (filters.courtroomId && r.courtroomId === filters.courtroomId) {
      conflicts.push({ ...base, kind: 'COURTROOM', blocking: false });
    }
  }
  return conflicts;
}

function enforceConflicts(conflicts: HearingConflict[], allow: boolean, reason: string | null | undefined): void {
  const blocking = conflicts.filter((c) => c.blocking);
  if (blocking.length === 0) return;
  if (!allow) {
    throw new AppError(409, 'HEARING_CONFLICT', 'The assigned advocate already has a hearing at this time', { conflicts });
  }
  if (!reason || reason.length < 5) {
    throw unprocessable('Explain why the scheduling conflict is being overridden', [
      { path: 'conflictOverrideReason', message: 'Required (5+ characters) when overriding a conflict' },
    ]);
  }
}

async function refreshCaseNextHearing(scope: TenantScope, caseId: string) {
  await casesService.setNextHearingDate(scope, caseId, await hearingsRepository.nextScheduledStart(scope, caseId));
}

async function loadAccessible(scope: TenantScope, auth: MemberAuth, id: string) {
  const h = await hearingsRepository.findById(scope, id);
  if (!h) throw notFound('Hearing');
  await casesService.assertCaseAccess(scope, auth, h.caseId);
  return h;
}

function detailDto(h: NonNullable<Awaited<ReturnType<typeof hearingsRepository.findById>>>) {
  return {
    ...toDto(h),
    participants: h.participants.map((p) => ({
      id: p.id,
      role: p.role,
      attended: p.attended,
      user: p.user,
      caseParty: p.caseParty,
    })),
    rescheduledFrom: h.rescheduledFrom,
    followUps: h.followUps,
  };
}

export const hearingsService = {
  list: (actor: Actor, q: ListHearingsQuery) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const where: Prisma.HearingWhereInput = {
        AND: [
          accessWhere(actor.auth),
          q.caseId ? { caseId: q.caseId } : {},
          q.lawyerId ? { assignedLawyerId: q.lawyerId } : {},
          q.courtId ? { courtId: q.courtId } : {},
          q.status ? { status: q.status } : {},
          q.mine ? { assignedLawyerId: actor.auth.lawyerProfileId ?? '00000000-0000-0000-0000-000000000000' } : {},
          q.from || q.to ? { startAt: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lte: q.to } : {}) } } : {},
        ],
      };
      const { items, total } = await hearingsRepository.list(scope, where, q);
      return { items: items.map(toDto), meta: pageMeta(q, total) };
    }),

  /**
   * One-off .ics export of the same hearings the calendar shows (cancelled ones excluded). Audited:
   * the file leaves LEXFLOW and is usually imported into a third-party calendar.
   */
  calendarIcs: async (actor: Actor, q: CalendarExportQuery) => {
    const hearings = await hearingsService.calendar(actor, { from: q.from, to: q.to, lawyerId: q.lawyerId, courtId: q.courtId, mine: q.mine, includeCancelled: false });
    const full = q.detail === 'full';
    const body = buildIcs(
      'LEXFLOW hearings',
      hearings.map((h) => ({
        uid: `${h.id}@lexflow`,
        start: h.startAt,
        end: h.endAt,
        summary: `${HEARING_TYPE_LABELS[h.hearingType]} · ${h.case.caseRef}${full ? ` · ${h.case.title}` : ''}`,
        description: [
          h.purpose && full ? `Purpose: ${h.purpose}` : null,
          h.causeListItemNo ? `Cause-list item: ${h.causeListItemNo}` : null,
          h.assignedLawyer ? `Advocate: ${h.assignedLawyer.fullName}` : null,
          'Times are India Standard Time. Check the court\'s official cause list.',
        ]
          .filter(Boolean)
          .join('\n'),
        location: [h.court?.name, h.courtLocation?.benchName, h.courtroom?.roomNumber].filter(Boolean).join(', ') || undefined,
        status: 'CONFIRMED' as const,
      })),
    );
    await withTenant(actor.auth.organizationId, (scope) =>
      auditService.record(scope, actor, { action: 'hearing.calendar_export', resourceType: 'Hearing', after: { count: hearings.length, detail: q.detail, from: q.from, to: q.to } }),
    );
    return { filename: `lexflow-hearings-${istYmd(q.from)}.ics`, body };
  },

  calendar: (actor: Actor, q: CalendarQuery) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const rows = await hearingsRepository.range(scope, {
        AND: [
          accessWhere(actor.auth),
          { startAt: { gte: q.from, lt: q.to } },
          q.includeCancelled ? {} : { status: { not: 'CANCELLED' } },
          q.lawyerId ? { assignedLawyerId: q.lawyerId } : {},
          q.courtId ? { courtId: q.courtId } : {},
          q.mine ? { assignedLawyerId: actor.auth.lawyerProfileId ?? '00000000-0000-0000-0000-000000000000' } : {},
        ],
      });
      return rows.map(toDto);
    }),

  conflicts: (actor: Actor, q: ConflictsQuery) =>
    withTenant(actor.auth.organizationId, (scope) =>
      detectConflicts(scope, actor.auth, q.startAt, new Date(q.startAt.getTime() + q.durationMinutes * MINUTE), {
        assignedLawyerId: q.assignedLawyerId,
        courtroomId: q.courtroomId,
        excludeId: q.excludeHearingId,
      }),
    ),

  get: (actor: Actor, id: string) => withTenant(actor.auth.organizationId, async (scope) => detailDto(await loadAccessible(scope, actor.auth, id))),

  /** Journeys 8 & 9: schedule with conflict detection; atomically updates the case's next date. */
  create: (actor: Actor, body: CreateHearingBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const caseRef = await casesService.assertCaseAccess(scope, actor.auth, body.caseId, { write: true });
      if (caseRef.status === 'CLOSED') throw unprocessable('Hearings cannot be scheduled on a closed case');

      const courtId = body.courtId ?? caseRef.courtId;
      const courtLocationId = body.courtLocationId ?? (body.courtId ? null : caseRef.courtLocationId);
      await courtsService.validatePlacement(scope, { courtId, courtLocationId, courtroomId: body.courtroomId });
      const lawyer = body.assignedLawyerId ? await lawyersService.assertActiveLawyer(scope, body.assignedLawyerId) : null;

      const startAt = body.startAt;
      const endAt = new Date(startAt.getTime() + body.durationMinutes * MINUTE);
      await hearingsRepository.lockAdvocateCalendar(scope, lawyer?.id);
      const conflicts = await detectConflicts(scope, actor.auth, startAt, endAt, {
        assignedLawyerId: lawyer?.id,
        courtroomId: body.courtroomId,
      });
      enforceConflicts(conflicts, body.allowConflicts, body.conflictOverrideReason);
      const overridden = conflicts.some((c) => c.blocking);

      const hearing = await hearingsRepository.create(scope, {
        caseId: body.caseId,
        courtId: courtId ?? null,
        courtLocationId: courtLocationId ?? null,
        courtroomId: body.courtroomId ?? null,
        assignedLawyerId: lawyer?.id ?? null,
        startAt,
        endAt,
        hearingType: body.hearingType,
        purpose: body.purpose ?? null,
        causeListItemNo: body.causeListItemNo ?? null,
        judgeName: body.judgeName ?? null,
        conflictOverrideReason: overridden ? body.conflictOverrideReason : null,
        createdById: actor.auth.userId,
      });
      if (lawyer) {
        await hearingsRepository.addParticipant(scope, { hearingId: hearing.id, userId: lawyer.userId, role: 'Appearing advocate' });
        await notificationsService.notify(scope, actor.auth.userId, {
          userId: lawyer.userId,
          type: 'HEARING_SCHEDULED',
          title: 'Hearing scheduled for you',
          body: `${caseRef.caseRef} — ${HEARING_TYPE_LABELS[body.hearingType]} on ${formatIstDateTime(startAt)}`,
          link: `/hearings/${hearing.id}`,
        });
      }
      await refreshCaseNextHearing(scope, body.caseId);
      await casesService.recordEvent(scope, actor.auth.userId, body.caseId, 'HEARING_SCHEDULED', `${HEARING_TYPE_LABELS[body.hearingType]} hearing scheduled`, {
        hearingId: hearing.id,
        startAt,
      });
      await auditService.record(scope, actor, {
        action: overridden ? 'hearing.create_conflict_override' : 'hearing.create',
        resourceType: 'Hearing',
        resourceId: hearing.id,
        after: hearing,
        metadata: overridden ? { conflicts, reason: body.conflictOverrideReason } : undefined,
      });
      return { hearing: toDto(hearing), warnings: conflicts.filter((c) => !c.blocking) };
    }),

  /** Reschedule / edit a SCHEDULED hearing (re-runs conflict detection when timing or placement changes). */
  update: (actor: Actor, id: string, body: UpdateHearingBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const before = await loadAccessible(scope, actor.auth, id);
      await casesService.assertCaseAccess(scope, actor.auth, before.caseId, { write: true });
      if (before.status !== 'SCHEDULED') throw unprocessable('Only scheduled hearings can be edited');

      const courtId = body.courtId !== undefined ? body.courtId : before.courtId;
      const courtLocationId = body.courtLocationId !== undefined ? body.courtLocationId : before.courtLocationId;
      const courtroomId = body.courtroomId !== undefined ? body.courtroomId : before.courtroomId;
      await courtsService.validatePlacement(scope, { courtId, courtLocationId, courtroomId });
      const assignedLawyerId = body.assignedLawyerId !== undefined ? body.assignedLawyerId : before.assignedLawyerId;
      const lawyer = assignedLawyerId ? await lawyersService.assertActiveLawyer(scope, assignedLawyerId) : null;

      const startAt = body.startAt ?? before.startAt;
      const minutes = body.durationMinutes ?? Math.round((before.endAt.getTime() - before.startAt.getTime()) / MINUTE);
      const endAt = new Date(startAt.getTime() + minutes * MINUTE);
      await hearingsRepository.lockAdvocateCalendar(scope, lawyer?.id);
      const conflicts = await detectConflicts(scope, actor.auth, startAt, endAt, { assignedLawyerId: lawyer?.id, courtroomId, excludeId: id });
      enforceConflicts(conflicts, body.allowConflicts, body.conflictOverrideReason);
      const overridden = conflicts.some((c) => c.blocking);

      const updated = await hearingsRepository.update(scope, id, {
        startAt,
        endAt,
        courtId: courtId ?? null,
        courtLocationId: courtLocationId ?? null,
        courtroomId: courtroomId ?? null,
        assignedLawyerId: lawyer?.id ?? null,
        ...(body.hearingType ? { hearingType: body.hearingType } : {}),
        ...(body.purpose !== undefined ? { purpose: body.purpose } : {}),
        ...(body.causeListItemNo !== undefined ? { causeListItemNo: body.causeListItemNo } : {}),
        ...(body.judgeName !== undefined ? { judgeName: body.judgeName } : {}),
        conflictOverrideReason: overridden ? body.conflictOverrideReason : before.conflictOverrideReason,
      });

      if (startAt.getTime() !== before.startAt.getTime()) {
        await casesService.recordEvent(scope, actor.auth.userId, before.caseId, 'HEARING_RESCHEDULED', 'Hearing rescheduled', {
          hearingId: id,
          from: before.startAt,
          to: startAt,
        });
        if (lawyer) {
          await notificationsService.notify(scope, actor.auth.userId, {
            userId: lawyer.userId,
            type: 'HEARING_RESCHEDULED',
            title: 'Hearing rescheduled',
            body: `${before.case.caseRef} moved to ${formatIstDateTime(startAt)}`,
            link: `/hearings/${id}`,
          });
        }
      }
      await refreshCaseNextHearing(scope, before.caseId);
      await auditService.record(scope, actor, {
        action: overridden ? 'hearing.update_conflict_override' : 'hearing.update',
        resourceType: 'Hearing',
        resourceId: id,
        before,
        after: updated,
        metadata: overridden ? { conflicts, reason: body.conflictOverrideReason } : undefined,
      });
      return { hearing: toDto(updated), warnings: conflicts.filter((c) => !c.blocking) };
    }),

  /**
   * Records what happened in court. An adjournment needs either the next date or "next date awaited"
   * (BL-R1-03). With a next date the follow-up hearing is created and Case.nextHearingDate is updated in
   * the same transaction; the adjourned hearing itself is kept (status ADJOURNED). With "date awaited"
   * no follow-up is created and the case's next date falls back to any other scheduled hearing (none →
   * cleared). Open tasks due on or before the adjourned date are returned for optional re-dating; they
   * are never changed here.
   */
  recordOutcome: (actor: Actor, id: string, body: OutcomeBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const hearing = await loadAccessible(scope, actor.auth, id);
      const caseRef = await casesService.assertCaseAccess(scope, actor.auth, hearing.caseId, { write: true });
      if (hearing.status !== 'SCHEDULED') throw unprocessable('An outcome has already been recorded for this hearing');
      // What happened at a hearing may still be recorded after closure, but a closed matter gets no
      // new dates (that would silently re-open its diary). Re-open the case first.
      if (caseRef.status === 'CLOSED' && body.nextHearingAt) {
        throw unprocessable('This case is closed. Re-open it before fixing a next hearing date.', [
          { path: 'nextHearingAt', message: 'The case is closed' },
        ]);
      }
      if (body.nextHearingAt && body.nextHearingAt <= hearing.startAt) {
        throw unprocessable('The next hearing must be after this hearing', [{ path: 'nextHearingAt', message: 'Must be later than this hearing' }]);
      }

      const updated = await hearingsRepository.setStatus(scope, id, body.status, {
        outcomeSummary: body.outcomeSummary ?? null,
        adjournmentReason: body.status === 'ADJOURNED' ? (body.adjournmentReason ?? null) : null,
        orderSummary: body.orderSummary ?? null,
        nextHearingDate: body.nextHearingAt ?? null,
      });
      const dateAwaited = !body.nextHearingAt && body.nextDateAwaited === true;
      if (body.attendedUserIds?.length) await hearingsRepository.markAttendance(scope, id, body.attendedUserIds);

      let followUp: HearingRow | null = null;
      let warnings: HearingConflict[] = [];
      if (body.nextHearingAt) {
        const minutes = Math.round((hearing.endAt.getTime() - hearing.startAt.getTime()) / MINUTE);
        const end = new Date(body.nextHearingAt.getTime() + minutes * MINUTE);
        // The court fixes the next date, so conflicts are surfaced as warnings rather than blocking.
        // The follow-up keeps the advocate only while they are active and can still open the matter
        // (they may have handed it over). Otherwise it is left unassigned, surfaced by the "hearing has
        // no advocate" insight, and nobody outside the matter is added or notified.
        const carried = hearing.assignedLawyer;
        const keepAdvocate =
          !!carried &&
          (await lawyersService.isActiveLawyer(scope, carried.id)) &&
          (await casesService.memberCanReadCase(scope, carried.userId, hearing.caseId));
        const followUpLawyerId = keepAdvocate ? carried.id : null;
        await hearingsRepository.lockAdvocateCalendar(scope, followUpLawyerId);
        warnings = await detectConflicts(scope, actor.auth, body.nextHearingAt, end, {
          assignedLawyerId: followUpLawyerId,
          courtroomId: hearing.courtroomId,
        });
        followUp = await hearingsRepository.create(scope, {
          caseId: hearing.caseId,
          courtId: hearing.courtId,
          courtLocationId: hearing.courtLocationId,
          courtroomId: hearing.courtroomId,
          assignedLawyerId: followUpLawyerId,
          startAt: body.nextHearingAt,
          endAt: end,
          hearingType: body.nextHearingType ?? hearing.hearingType,
          purpose: body.nextPurpose ?? hearing.purpose,
          judgeName: hearing.judgeName,
          rescheduledFromId: hearing.id,
          createdById: actor.auth.userId,
        });
        if (keepAdvocate) {
          await hearingsRepository.addParticipant(scope, { hearingId: followUp.id, userId: carried.userId, role: 'Appearing advocate' });
          await notificationsService.notify(scope, actor.auth.userId, {
            userId: carried.userId,
            type: 'HEARING_SCHEDULED',
            title: 'Next date of hearing fixed',
            body: `${hearing.case.caseRef} — next hearing on ${formatIstDateTime(body.nextHearingAt)}`,
            link: `/hearings/${followUp.id}`,
          });
        }
      }
      await refreshCaseNextHearing(scope, hearing.caseId);

      const title =
        body.status === 'ADJOURNED'
          ? `Hearing adjourned${body.adjournmentReason ? ` — ${body.adjournmentReason.slice(0, 120)}` : ''}`
          : 'Hearing completed — outcome recorded';
      await casesService.recordEvent(scope, actor.auth.userId, hearing.caseId, 'HEARING_OUTCOME', title, {
        hearingId: id,
        status: body.status,
        nextHearingAt: body.nextHearingAt ?? null,
        nextDateAwaited: dateAwaited,
        followUpHearingId: followUp?.id ?? null,
      });
      if (dateAwaited) {
        await casesService.recordEvent(scope, actor.auth.userId, hearing.caseId, 'NEXT_DATE_AWAITED', 'Next date awaited', { hearingId: id });
      }
      await auditService.record(scope, actor, {
        action: 'hearing.outcome',
        resourceType: 'Hearing',
        resourceId: id,
        before: { status: hearing.status },
        after: {
          status: body.status,
          nextHearingAt: body.nextHearingAt ?? null,
          nextDateAwaited: dateAwaited,
          followUpHearingId: followUp?.id ?? null,
        },
      });

      // Work planned around the old date may need to move with the matter (offered, never automatic).
      const relatedTasks: RelatedTaskDto[] =
        body.status === 'ADJOURNED' && can(actor.auth, 'tasks:read')
          ? await hearingsRepository.openTasksDueBy(scope, hearing.caseId, endOfIstDay(hearing.startAt), taskAccessWhere(actor.auth), RELATED_TASK_LIMIT)
          : [];
      return { hearing: toDto(updated), followUp: followUp ? toDto(followUp) : null, warnings, relatedTasks };
    }),

  cancel: (actor: Actor, id: string, reason: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const hearing = await loadAccessible(scope, actor.auth, id);
      await casesService.assertCaseAccess(scope, actor.auth, hearing.caseId, { write: true });
      if (hearing.status !== 'SCHEDULED') throw unprocessable('Only scheduled hearings can be cancelled');
      const updated = await hearingsRepository.setStatus(scope, id, 'CANCELLED', { adjournmentReason: reason });
      await refreshCaseNextHearing(scope, hearing.caseId);
      await casesService.recordEvent(scope, actor.auth.userId, hearing.caseId, 'HEARING_CANCELLED', `Hearing cancelled — ${reason.slice(0, 120)}`, {
        hearingId: id,
      });
      await auditService.record(scope, actor, { action: 'hearing.cancel', resourceType: 'Hearing', resourceId: id, metadata: { reason } });
      return toDto(updated);
    }),

  addParticipant: (actor: Actor, id: string, body: ParticipantBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const hearing = await loadAccessible(scope, actor.auth, id);
      if (!body.userId && !body.casePartyId) throw unprocessable('Choose a team member or a case party');
      if (body.userId && !(await usersService.isActiveMember(scope, body.userId))) throw notFound('Team member');
      if (body.casePartyId && !(await hearingsRepository.findCaseParty(scope, hearing.caseId, body.casePartyId))) throw notFound('Case party');
      const participant = await hearingsRepository.addParticipant(scope, { ...body, hearingId: id });
      await auditService.record(scope, actor, { action: 'hearing.participant_add', resourceType: 'HearingParticipant', resourceId: participant.id, after: participant });
      return participant;
    }),

  setAttendance: (actor: Actor, id: string, participantId: string, attended: boolean) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      await loadAccessible(scope, actor.auth, id);
      if (!(await hearingsRepository.findParticipant(scope, id, participantId))) throw notFound('Participant');
      return hearingsRepository.updateParticipant(scope, participantId, { attended });
    }),

  removeParticipant: (actor: Actor, id: string, participantId: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      await loadAccessible(scope, actor.auth, id);
      const p = await hearingsRepository.findParticipant(scope, id, participantId);
      if (!p) throw notFound('Participant');
      await hearingsRepository.deleteParticipant(scope, participantId);
      await auditService.record(scope, actor, { action: 'hearing.participant_remove', resourceType: 'HearingParticipant', resourceId: participantId, before: p });
      return { id: participantId };
    }),
};
