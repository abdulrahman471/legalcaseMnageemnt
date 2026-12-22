import type { Prisma } from '@prisma/client';
import type { TenantScope } from '../../shared/db/prisma';

/** Most hearings scored in one call (a daily board, a week ahead). */
export const READINESS_LIMIT = 100;

const hearingSelect = {
  id: true,
  caseId: true,
  startAt: true,
  endAt: true,
  hearingType: true,
  purpose: true,
  courtId: true,
  courtroomId: true,
  assignedLawyerId: true,
  assignedLawyer: { select: { membership: { select: { user: { select: { fullName: true } } } } } },
  courtroom: { select: { roomNumber: true } },
  case: { select: { id: true, caseRef: true, title: true, primaryClient: { select: { email: true, phone: true } } } },
} satisfies Prisma.HearingSelect;
export type ReadinessHearingRow = Prisma.HearingGetPayload<{ select: typeof hearingSelect }>;

const LIVE_TASK: Prisma.TaskWhereInput = { deletedAt: null, status: { not: 'DONE' } };

export const preparationRepository = {
  hearings: (scope: TenantScope, where: Prisma.HearingWhereInput) =>
    scope.db.hearing.findMany({
      where: { AND: [{ organizationId: scope.organizationId, deletedAt: null }, where] },
      select: hearingSelect,
      orderBy: { startAt: 'asc' },
      take: READINESS_LIMIT,
    }),

  /** Open tasks on these matters due by `until`. */
  openTasks: (scope: TenantScope, caseIds: string[], until: Date) =>
    scope.db.task.findMany({
      where: { organizationId: scope.organizationId, caseId: { in: caseIds }, dueDate: { lte: until }, ...LIVE_TASK },
      select: { caseId: true, dueDate: true },
    }),

  /** Court directions still pending on these matters, due by `until` (a DATE). */
  openDirections: (scope: TenantScope, caseIds: string[], until: Date) =>
    scope.db.obligation.findMany({
      where: { organizationId: scope.organizationId, caseId: { in: caseIds }, status: { in: ['OPEN', 'IN_PROGRESS'] }, dueDate: { lte: until } },
      select: { caseId: true, dueDate: true },
    }),

  /** Past hearings on these matters still marked scheduled: their outcome was never recorded. */
  unrecordedHearings: (scope: TenantScope, caseIds: string[], before: Date) =>
    scope.db.hearing.findMany({
      where: { organizationId: scope.organizationId, caseId: { in: caseIds }, deletedAt: null, status: 'SCHEDULED', startAt: { lt: before } },
      select: { caseId: true, startAt: true },
    }),

  /** Other scheduled hearings of these advocates in the window (to find double bookings). */
  advocateHearings: (scope: TenantScope, lawyerIds: string[], from: Date, to: Date) =>
    scope.db.hearing.findMany({
      where: {
        organizationId: scope.organizationId,
        assignedLawyerId: { in: lawyerIds },
        deletedAt: null,
        status: 'SCHEDULED',
        startAt: { lt: to },
        endAt: { gt: from },
      },
      select: { id: true, assignedLawyerId: true, startAt: true, endAt: true },
    }),

  parties: (scope: TenantScope, caseIds: string[]) =>
    scope.db.caseParty.groupBy({
      by: ['caseId', 'isOurClient'],
      where: { organizationId: scope.organizationId, caseId: { in: caseIds } },
      _count: { _all: true },
    }),

  documents: (scope: TenantScope, caseIds: string[]) =>
    scope.db.document.groupBy({
      by: ['caseId'],
      where: { organizationId: scope.organizationId, caseId: { in: caseIds }, deletedAt: null },
      _count: { _all: true },
    }),
};
