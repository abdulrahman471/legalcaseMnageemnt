import { z } from 'zod';
import { HEARING_STATUSES, HEARING_TYPES } from '@lexflow/shared';
import {
  booleanQuery,
  isoDateTime,
  optionalDateTime,
  optionalText,
  optionalUuid,
  paginationQuery,
  text,
  uuid,
} from '../../shared/validation';

const duration = () => z.coerce.number().int().min(5).max(8 * 60).default(60);

const placement = {
  courtId: optionalUuid(),
  courtLocationId: optionalUuid(),
  courtroomId: optionalUuid(),
  assignedLawyerId: optionalUuid(),
};

export const createHearingBody = z.object({
  caseId: uuid(),
  startAt: isoDateTime(),
  durationMinutes: duration(),
  hearingType: z.enum(HEARING_TYPES),
  purpose: optionalText(500),
  causeListItemNo: optionalText(20),
  judgeName: optionalText(160),
  ...placement,
  allowConflicts: z.boolean().default(false),
  conflictOverrideReason: optionalText(500),
});
export type CreateHearingBody = z.infer<typeof createHearingBody>;

export const updateHearingBody = z.object({
  startAt: isoDateTime().optional(),
  durationMinutes: z.coerce.number().int().min(5).max(8 * 60).optional(),
  hearingType: z.enum(HEARING_TYPES).optional(),
  purpose: optionalText(500),
  causeListItemNo: optionalText(20),
  judgeName: optionalText(160),
  ...placement,
  allowConflicts: z.boolean().default(false),
  conflictOverrideReason: optionalText(500),
});
export type UpdateHearingBody = z.infer<typeof updateHearingBody>;

export const outcomeBody = z
  .object({
    status: z.enum(['COMPLETED', 'ADJOURNED']),
    outcomeSummary: optionalText(5000),
    adjournmentReason: optionalText(1000),
    orderSummary: optionalText(5000),
    nextHearingAt: optionalDateTime(),
    nextHearingType: z.enum(HEARING_TYPES).optional(),
    nextPurpose: optionalText(500),
    attendedUserIds: z.array(uuid()).max(20).optional(),
    /** BL-R1-03: the court has not fixed the next date yet ("date awaited"); no follow-up is created. */
    nextDateAwaited: z.boolean().optional(),
  })
  .refine((b) => b.status !== 'ADJOURNED' || !!b.adjournmentReason, {
    message: 'Give the reason for the adjournment',
    path: ['adjournmentReason'],
  })
  .refine((b) => b.status !== 'ADJOURNED' || !!b.nextHearingAt || b.nextDateAwaited === true, {
    message: 'An adjourned matter needs the next date of hearing, or mark the next date as awaited',
    path: ['nextHearingAt'],
  })
  .refine((b) => !(b.nextHearingAt && b.nextDateAwaited), {
    message: 'Give a next date or mark it as awaited, not both',
    path: ['nextDateAwaited'],
  });
export type OutcomeBody = z.infer<typeof outcomeBody>;

export const cancelBody = z.object({ reason: text(500, 3) });

export const listHearingsQuery = paginationQuery(['startAt', 'createdAt'], 'startAt').extend({
  from: optionalDateTime(),
  to: optionalDateTime(),
  caseId: optionalUuid(),
  lawyerId: optionalUuid(),
  courtId: optionalUuid(),
  status: z.enum(HEARING_STATUSES).optional(),
  mine: booleanQuery(),
  sortOrder: z.enum(['asc', 'desc']).default('asc'),
});
export type ListHearingsQuery = z.infer<typeof listHearingsQuery>;

export const calendarQuery = z
  .object({
    from: isoDateTime(),
    to: isoDateTime(),
    lawyerId: optionalUuid(),
    courtId: optionalUuid(),
    mine: booleanQuery(),
    includeCancelled: booleanQuery(),
  })
  .refine((q) => q.to > q.from, { message: '"to" must be after "from"', path: ['to'] })
  .refine((q) => q.to.getTime() - q.from.getTime() <= 100 * 24 * 60 * 60 * 1000, {
    message: 'Calendar range is limited to 100 days',
    path: ['to'],
  });
export type CalendarQuery = z.infer<typeof calendarQuery>;

export const conflictsQuery = z.object({
  startAt: isoDateTime(),
  durationMinutes: duration(),
  assignedLawyerId: optionalUuid(),
  courtroomId: optionalUuid(),
  excludeHearingId: optionalUuid(),
});
export type ConflictsQuery = z.infer<typeof conflictsQuery>;

export const participantBody = z.object({
  userId: optionalUuid(),
  casePartyId: optionalUuid(),
  role: text(80, 2),
  attended: z.boolean().default(false),
});
export type ParticipantBody = z.infer<typeof participantBody>;

export const participantParams = z.object({ id: uuid(), participantId: uuid() });
export const attendanceBody = z.object({ attended: z.boolean() });

/**
 * Calendar file export (.ics). Same range rules as the calendar. By default an event names the matter
 * only by its reference (calendar apps sync to third-party clouds); party names need `detail=full`.
 */
export const calendarExportQuery = z
  .object({
    from: isoDateTime(),
    to: isoDateTime(),
    lawyerId: optionalUuid(),
    courtId: optionalUuid(),
    mine: booleanQuery(),
    detail: z.enum(['minimal', 'full']).default('minimal'),
  })
  .refine((q) => q.to > q.from, { message: '"to" must be after "from"', path: ['to'] })
  .refine((q) => q.to.getTime() - q.from.getTime() <= 100 * 24 * 60 * 60 * 1000, { message: 'Export range is limited to 100 days', path: ['to'] });
export type CalendarExportQuery = z.infer<typeof calendarExportQuery>;
