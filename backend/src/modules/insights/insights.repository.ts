import type { Prisma } from '@prisma/client';
import type { TenantScope } from '../../shared/db/prisma';

/** Links shown per insight; the count is always the full total. */
export const LINK_LIMIT = 8;

const caseRef = { select: { id: true, caseRef: true, title: true } } as const;

const hearingRow = {
  id: true,
  startAt: true,
  endAt: true,
  purpose: true,
  hearingType: true,
  assignedLawyerId: true,
  assignedLawyer: { select: { membership: { select: { user: { select: { fullName: true } } } } } },
  case: caseRef,
} satisfies Prisma.HearingSelect;

const both = async <T>(rows: Promise<T[]>, count: Promise<number>) => {
  const [r, c] = await Promise.all([rows, count]);
  return { rows: r, count: c };
};

export const insightsRepository = {
  /** Hearing date has passed but nobody recorded what happened. */
  pastScheduledHearings: (scope: TenantScope, caseWhere: Prisma.CaseWhereInput, before: Date) => {
    const where: Prisma.HearingWhereInput = {
      organizationId: scope.organizationId,
      deletedAt: null,
      status: 'SCHEDULED',
      startAt: { lt: before },
      case: caseWhere,
    };
    return both(
      scope.db.hearing.findMany({ where, orderBy: { startAt: 'asc' }, take: LINK_LIMIT, select: hearingRow }),
      scope.db.hearing.count({ where }),
    );
  },

  /** Scheduled hearings in a window (for clash and assignment checks). */
  upcomingHearings: (scope: TenantScope, caseWhere: Prisma.CaseWhereInput, from: Date, to: Date) =>
    scope.db.hearing.findMany({
      where: { organizationId: scope.organizationId, deletedAt: null, status: 'SCHEDULED', startAt: { gte: from, lt: to }, case: caseWhere },
      orderBy: { startAt: 'asc' },
      take: 1000,
      select: hearingRow,
    }),

  /** Open matters that have had hearings but carry no next date. */
  openCasesWithoutNextDate: (scope: TenantScope, caseWhere: Prisma.CaseWhereInput, now: Date) => {
    const where: Prisma.CaseWhereInput = {
      AND: [
        caseWhere,
        {
          organizationId: scope.organizationId,
          status: 'OPEN',
          archivedAt: null,
          nextHearingDate: null,
          hearings: { some: { deletedAt: null, startAt: { lt: now } } },
          // A scheduled hearing in the past is reported by the "outcome missing" check instead.
          NOT: { hearings: { some: { deletedAt: null, status: 'SCHEDULED' } } },
        },
      ],
    };
    return both(
      scope.db.case.findMany({ where, orderBy: { updatedAt: 'asc' }, take: LINK_LIMIT, select: { id: true, caseRef: true, title: true, updatedAt: true } }),
      scope.db.case.count({ where }),
    );
  },

  overdueObligations: (scope: TenantScope, caseWhere: Prisma.CaseWhereInput, today: Date) => {
    const where: Prisma.ObligationWhereInput = {
      organizationId: scope.organizationId,
      case: { is: caseWhere },
      status: { in: ['OPEN', 'IN_PROGRESS'] },
      dueDate: { lt: today },
    };
    return both(
      scope.db.obligation.findMany({
        where,
        orderBy: { dueDate: 'asc' },
        take: LINK_LIMIT,
        select: { id: true, title: true, dueDate: true, case: { select: { id: true, caseRef: true } } },
      }),
      scope.db.obligation.count({ where }),
    );
  },

  overdueTasks: (scope: TenantScope, taskWhere: Prisma.TaskWhereInput, caseFilter: Prisma.TaskWhereInput, before: Date) => {
    const where: Prisma.TaskWhereInput = {
      AND: [taskWhere, caseFilter, { organizationId: scope.organizationId, deletedAt: null, status: { not: 'DONE' }, dueDate: { lt: before } }],
    };
    return both(
      scope.db.task.findMany({
        where,
        orderBy: { dueDate: 'asc' },
        take: LINK_LIMIT,
        select: { id: true, title: true, dueDate: true, case: { select: { id: true, caseRef: true } } },
      }),
      scope.db.task.count({ where }),
    );
  },

  /** Open matters with no timeline activity since `since`. */
  staleCases: (scope: TenantScope, caseWhere: Prisma.CaseWhereInput, since: Date) => {
    const where: Prisma.CaseWhereInput = {
      AND: [
        caseWhere,
        {
          organizationId: scope.organizationId,
          status: 'OPEN',
          archivedAt: null,
          updatedAt: { lt: since },
          events: { none: { occurredAt: { gte: since } } },
          OR: [{ nextHearingDate: null }, { nextHearingDate: { lt: new Date() } }],
        },
      ],
    };
    return both(
      scope.db.case.findMany({ where, orderBy: { updatedAt: 'asc' }, take: LINK_LIMIT, select: { id: true, caseRef: true, title: true, updatedAt: true } }),
      scope.db.case.count({ where }),
    );
  },

  closedNotArchived: (scope: TenantScope, caseWhere: Prisma.CaseWhereInput, before: Date) => {
    const where: Prisma.CaseWhereInput = {
      AND: [caseWhere, { organizationId: scope.organizationId, status: 'CLOSED', archivedAt: null, closedAt: { lt: before } }],
    };
    return both(
      scope.db.case.findMany({ where, orderBy: { closedAt: 'asc' }, take: LINK_LIMIT, select: { id: true, caseRef: true, title: true, closedAt: true } }),
      scope.db.case.count({ where }),
    );
  },

  // ---- case journey (one matter, access already checked)
  journeyCase: (scope: TenantScope, caseId: string) =>
    scope.db.case.findFirst({
      where: { id: caseId, organizationId: scope.organizationId },
      select: { id: true, status: true, stage: true, lifecycleConfigKey: true, outcome: true, archivedAt: true },
    }),

  journeyFacts: async (scope: TenantScope, caseId: string, now: Date, today: Date, documentWhere: Prisma.DocumentWhereInput | null) => {
    const org = scope.organizationId;
    const [advocates, nextHearing, unrecorded, unrecordedCount, futureCount, openObligations, overdueObligations, pleadings, openTasks] = await Promise.all([
      scope.db.caseLawyer.count({ where: { organizationId: org, caseId, unassignedAt: null } }),
      scope.db.hearing.findFirst({
        where: { organizationId: org, caseId, deletedAt: null, status: 'SCHEDULED', startAt: { gte: now } },
        orderBy: { startAt: 'asc' },
        select: { id: true, startAt: true },
      }),
      scope.db.hearing.findFirst({
        where: { organizationId: org, caseId, deletedAt: null, status: 'SCHEDULED', startAt: { lt: now } },
        orderBy: { startAt: 'asc' },
        select: { id: true, startAt: true },
      }),
      scope.db.hearing.count({ where: { organizationId: org, caseId, deletedAt: null, status: 'SCHEDULED', startAt: { lt: now } } }),
      scope.db.hearing.count({ where: { organizationId: org, caseId, deletedAt: null, status: 'SCHEDULED', startAt: { gte: now } } }),
      scope.db.obligation.count({ where: { organizationId: org, caseId, status: { in: ['OPEN', 'IN_PROGRESS'] } } }),
      scope.db.obligation.count({ where: { organizationId: org, caseId, status: { in: ['OPEN', 'IN_PROGRESS'] }, dueDate: { lt: today } } }),
      documentWhere
        ? scope.db.document.count({ where: { AND: [documentWhere, { organizationId: org, caseId, deletedAt: null, category: { in: ['PLEADING', 'PETITION'] } }] } })
        : Promise.resolve(null),
      scope.db.task.count({ where: { organizationId: org, caseId, deletedAt: null, status: { not: 'DONE' } } }),
    ]);
    return { advocates, nextHearing, unrecorded, unrecordedCount, futureCount, openObligations, overdueObligations, pleadings, openTasks };
  },

  // ---- workload (counts only over matters and tasks the caller may see)
  advocates: (scope: TenantScope) =>
    scope.db.lawyerProfile.findMany({
      where: { organizationId: scope.organizationId, isActive: true, membership: { status: 'ACTIVE' } },
      select: { id: true, userId: true, designation: true, maxActiveCases: true, membership: { select: { user: { select: { fullName: true } } } } },
      orderBy: { createdAt: 'asc' },
      take: 500,
    }),

  activeAssignments: (scope: TenantScope, caseWhere: Prisma.CaseWhereInput) =>
    scope.db.caseLawyer.groupBy({
      by: ['lawyerId', 'assignmentRole'],
      where: { organizationId: scope.organizationId, unassignedAt: null, case: { AND: [caseWhere, { status: { not: 'CLOSED' }, archivedAt: null }] } },
      _count: { _all: true },
    }),

  activeMatterCount: (scope: TenantScope, caseWhere: Prisma.CaseWhereInput) =>
    scope.db.case.count({ where: { AND: [caseWhere, { organizationId: scope.organizationId, status: { not: 'CLOSED' }, archivedAt: null }] } }),

  windowHearings: (scope: TenantScope, caseWhere: Prisma.CaseWhereInput, from: Date, to: Date) =>
    scope.db.hearing.findMany({
      where: { organizationId: scope.organizationId, deletedAt: null, status: 'SCHEDULED', startAt: { gte: from, lt: to }, case: caseWhere },
      select: { assignedLawyerId: true, startAt: true },
      take: 5000,
    }),

  openTasksBy: (scope: TenantScope, userIds: string[], taskWhere: Prisma.TaskWhereInput, caseWhere: Prisma.CaseWhereInput, now: Date) => {
    const base: Prisma.TaskWhereInput = {
      AND: [
        taskWhere,
        { organizationId: scope.organizationId, deletedAt: null, status: { not: 'DONE' }, assigneeId: { in: userIds } },
        { OR: [{ caseId: null }, { case: { is: caseWhere } }] },
      ],
    };
    return Promise.all([
      scope.db.task.groupBy({ by: ['assigneeId'], where: base, _count: { _all: true } }),
      scope.db.task.groupBy({ by: ['assigneeId'], where: { AND: [base, { dueDate: { lt: now } }] }, _count: { _all: true } }),
    ]);
  },

  openObligationsBy: (scope: TenantScope, userIds: string[], caseWhere: Prisma.CaseWhereInput) =>
    scope.db.obligation.groupBy({
      by: ['ownerId'],
      where: { organizationId: scope.organizationId, ownerId: { in: userIds }, status: { in: ['OPEN', 'IN_PROGRESS'] }, case: caseWhere },
      _count: { _all: true },
    }),
};

export type InsightHearingRow = Awaited<ReturnType<typeof insightsRepository.upcomingHearings>>[number];
