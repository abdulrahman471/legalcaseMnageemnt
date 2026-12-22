import type { Prisma } from '@prisma/client';
import type { TenantScope } from '../../shared/db/prisma';
import type { ListLawyersQuery } from './lawyers.validation';

export const lawyerInclude = {
  membership: {
    select: {
      status: true,
      role: { select: { name: true } },
      user: { select: { fullName: true, email: true, phone: true } },
    },
  },
} satisfies Prisma.LawyerProfileInclude;

const staffInclude = {
  membership: { select: { role: { select: { name: true } }, user: { select: { fullName: true, email: true } } } },
} satisfies Prisma.StaffProfileInclude;

export const lawyersRepository = {
  list: (scope: TenantScope, q: ListLawyersQuery) =>
    scope.db.lawyerProfile.findMany({
      where: {
        organizationId: scope.organizationId,
        ...(q.includeInactive ? {} : { isActive: true }),
        ...(q.availabilityStatus ? { availabilityStatus: q.availabilityStatus } : {}),
        ...(q.practiceArea ? { practiceAreas: { has: q.practiceArea } } : {}),
        ...(q.search
          ? {
              OR: [
                { membership: { user: { fullName: { contains: q.search, mode: 'insensitive' } } } },
                { barEnrollmentNo: { contains: q.search, mode: 'insensitive' } },
                { designation: { contains: q.search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: lawyerInclude,
      orderBy: { membership: { user: { fullName: 'asc' } } },
    }),

  findById: (scope: TenantScope, id: string) =>
    scope.db.lawyerProfile.findFirst({ where: { id, organizationId: scope.organizationId }, include: lawyerInclude }),

  create: (scope: TenantScope, data: Omit<Prisma.LawyerProfileUncheckedCreateInput, 'organizationId'>) =>
    scope.db.lawyerProfile.create({ data: { ...data, organizationId: scope.organizationId }, include: lawyerInclude }),

  update: (scope: TenantScope, id: string, data: Prisma.LawyerProfileUncheckedUpdateInput) =>
    scope.db.lawyerProfile.update({ where: { id, organizationId: scope.organizationId }, data, include: lawyerInclude }),

  /** Live workload from real rows (REQ-LAWYER-002). */
  async workload(scope: TenantScope, lawyerIds: string[]) {
    if (lawyerIds.length === 0) return new Map<string, { activeCases: number; upcomingHearings: number; openTasks: number }>();
    const now = new Date();
    const in14 = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
    const [cases, hearings, profiles] = await Promise.all([
      scope.db.caseLawyer.groupBy({
        by: ['lawyerId'],
        where: {
          organizationId: scope.organizationId,
          lawyerId: { in: lawyerIds },
          unassignedAt: null,
          case: { status: { in: ['OPEN', 'ON_HOLD'] }, archivedAt: null },
        },
        _count: { _all: true },
      }),
      scope.db.hearing.groupBy({
        by: ['assignedLawyerId'],
        where: {
          organizationId: scope.organizationId,
          assignedLawyerId: { in: lawyerIds },
          status: 'SCHEDULED',
          deletedAt: null,
          startAt: { gte: now, lte: in14 },
        },
        _count: { _all: true },
      }),
      scope.db.lawyerProfile.findMany({ where: { id: { in: lawyerIds }, organizationId: scope.organizationId }, select: { id: true, userId: true } }),
    ]);
    const tasks = await scope.db.task.groupBy({
      by: ['assigneeId'],
      where: {
        organizationId: scope.organizationId,
        assigneeId: { in: profiles.map((p) => p.userId) },
        status: { not: 'DONE' },
        deletedAt: null,
      },
      _count: { _all: true },
    });
    const result = new Map<string, { activeCases: number; upcomingHearings: number; openTasks: number }>();
    for (const p of profiles) {
      result.set(p.id, {
        activeCases: cases.find((c) => c.lawyerId === p.id)?._count._all ?? 0,
        upcomingHearings: hearings.find((h) => h.assignedLawyerId === p.id)?._count._all ?? 0,
        openTasks: tasks.find((t) => t.assigneeId === p.userId)?._count._all ?? 0,
      });
    }
    return result;
  },

  /** `callerCases` is the caller's own case access: a profile never names matters they cannot open. */
  activeAssignments: (scope: TenantScope, lawyerId: string, callerCases: Prisma.CaseWhereInput) =>
    scope.db.caseLawyer.findMany({
      where: { organizationId: scope.organizationId, lawyerId, unassignedAt: null, case: { AND: [{ archivedAt: null }, callerCases] } },
      include: { case: { select: { id: true, caseRef: true, title: true, status: true, nextHearingDate: true, priority: true } } },
      orderBy: { assignedAt: 'desc' },
      take: 50,
    }),

  upcomingHearings: (scope: TenantScope, lawyerId: string, callerCases: Prisma.CaseWhereInput) =>
    scope.db.hearing.findMany({
      where: {
        organizationId: scope.organizationId,
        assignedLawyerId: lawyerId,
        status: 'SCHEDULED',
        deletedAt: null,
        startAt: { gte: new Date() },
        case: callerCases,
      },
      include: { case: { select: { id: true, caseRef: true, title: true } }, court: { select: { name: true } } },
      orderBy: { startAt: 'asc' },
      take: 10,
    }),

  // ---- handover (BL-R1-07). Same definitions as the workload above: active assignments on
  // non-archived matters, SCHEDULED future hearings, tasks not DONE.
  // HAND-02: `callerCases` / `callerTasks` are the CALLER's own access rules, so a handover never
  // lists or moves work the person doing it cannot see (custom roles with lawyers:manage only).
  handoverCaseWhere: (scope: TenantScope, lawyerId: string, callerCases: Prisma.CaseWhereInput): Prisma.CaseLawyerWhereInput => ({
    organizationId: scope.organizationId,
    lawyerId,
    unassignedAt: null,
    case: { AND: [{ archivedAt: null }, callerCases] },
  }),
  handoverHearingWhere: (scope: TenantScope, lawyerId: string, now: Date, callerCases: Prisma.CaseWhereInput): Prisma.HearingWhereInput => ({
    organizationId: scope.organizationId,
    assignedLawyerId: lawyerId,
    status: 'SCHEDULED',
    deletedAt: null,
    startAt: { gte: now },
    case: callerCases,
  }),
  handoverTaskWhere: (
    scope: TenantScope,
    userId: string,
    callerCases: Prisma.CaseWhereInput,
    callerTasks: Prisma.TaskWhereInput,
  ): Prisma.TaskWhereInput => ({
    organizationId: scope.organizationId,
    assigneeId: userId,
    status: { not: 'DONE' },
    deletedAt: null,
    // `case` is optional on tasks: apply the caller's matter rule only when there is one, via `is`.
    AND: [callerTasks, Object.keys(callerCases).length ? { OR: [{ caseId: null }, { case: { is: callerCases } }] } : {}],
  }),

  handoverAssignments: (scope: TenantScope, where: Prisma.CaseLawyerWhereInput, take?: number) =>
    scope.db.caseLawyer.findMany({
      where,
      include: { case: { select: { id: true, caseRef: true, title: true } } },
      orderBy: { assignedAt: 'asc' },
      take,
    }),
  countAssignments: (scope: TenantScope, where: Prisma.CaseLawyerWhereInput) => scope.db.caseLawyer.count({ where }),

  handoverHearings: (scope: TenantScope, where: Prisma.HearingWhereInput, take?: number) =>
    scope.db.hearing.findMany({
      where,
      select: { id: true, startAt: true, endAt: true, hearingType: true, case: { select: { id: true, caseRef: true, title: true } } },
      orderBy: { startAt: 'asc' },
      take,
    }),
  countHearings: (scope: TenantScope, where: Prisma.HearingWhereInput) => scope.db.hearing.count({ where }),

  handoverTasks: (scope: TenantScope, where: Prisma.TaskWhereInput, take?: number) =>
    scope.db.task.findMany({
      where,
      select: { id: true, title: true, status: true, dueDate: true, case: { select: { id: true, caseRef: true } } },
      orderBy: [{ dueDate: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
      take,
    }),
  countTasks: (scope: TenantScope, where: Prisma.TaskWhereInput) => scope.db.task.count({ where }),

  /** Active assignments of one advocate on the given matters (to avoid duplicate assignments). */
  activeAssignmentsOn: (scope: TenantScope, lawyerId: string, caseIds: string[]) =>
    scope.db.caseLawyer.findMany({ where: { organizationId: scope.organizationId, lawyerId, caseId: { in: caseIds }, unassignedAt: null } }),
  createAssignment: (scope: TenantScope, data: Omit<Prisma.CaseLawyerUncheckedCreateInput, 'organizationId'>) =>
    scope.db.caseLawyer.create({ data: { ...data, organizationId: scope.organizationId } }),
  updateAssignment: (scope: TenantScope, id: string, data: Prisma.CaseLawyerUncheckedUpdateInput) =>
    scope.db.caseLawyer.update({ where: { id, organizationId: scope.organizationId }, data }),

  setHearingLawyer: (scope: TenantScope, id: string, lawyerId: string) =>
    scope.db.hearing.update({ where: { id, organizationId: scope.organizationId }, data: { assignedLawyerId: lawyerId } }),
  participantsOf: (scope: TenantScope, hearingId: string, userIds: string[]) =>
    scope.db.hearingParticipant.findMany({ where: { organizationId: scope.organizationId, hearingId, userId: { in: userIds } } }),
  updateParticipantUser: (scope: TenantScope, id: string, userId: string) =>
    scope.db.hearingParticipant.update({ where: { id, organizationId: scope.organizationId }, data: { userId } }),
  deleteParticipant: (scope: TenantScope, id: string) => scope.db.hearingParticipant.delete({ where: { id, organizationId: scope.organizationId } }),
  /** Other SCHEDULED hearings of an advocate overlapping [startAt, endAt). */
  overlappingHearing: (scope: TenantScope, lawyerId: string, startAt: Date, endAt: Date, excludeIds: string[]) =>
    scope.db.hearing.findFirst({
      where: {
        organizationId: scope.organizationId,
        assignedLawyerId: lawyerId,
        status: 'SCHEDULED',
        deletedAt: null,
        id: { notIn: excludeIds },
        startAt: { lt: endAt },
        endAt: { gt: startAt },
      },
      select: { id: true },
    }),

  setTaskAssignee: (scope: TenantScope, id: string, userId: string) =>
    scope.db.task.update({ where: { id, organizationId: scope.organizationId }, data: { assigneeId: userId } }),

  // ---- staff
  listStaff: (scope: TenantScope, includeInactive: boolean) =>
    scope.db.staffProfile.findMany({
      where: { organizationId: scope.organizationId, ...(includeInactive ? {} : { isActive: true }) },
      include: staffInclude,
      orderBy: { membership: { user: { fullName: 'asc' } } },
    }),
  findStaff: (scope: TenantScope, id: string) =>
    scope.db.staffProfile.findFirst({ where: { id, organizationId: scope.organizationId }, include: staffInclude }),
  createStaff: (scope: TenantScope, data: Omit<Prisma.StaffProfileUncheckedCreateInput, 'organizationId'>) =>
    scope.db.staffProfile.create({ data: { ...data, organizationId: scope.organizationId }, include: staffInclude }),
  updateStaff: (scope: TenantScope, id: string, data: Prisma.StaffProfileUncheckedUpdateInput) =>
    scope.db.staffProfile.update({ where: { id, organizationId: scope.organizationId }, data, include: staffInclude }),

  membershipFor: (scope: TenantScope, userId: string) =>
    scope.db.organizationMembership.findFirst({
      where: { organizationId: scope.organizationId, userId },
      select: { id: true, status: true, lawyerProfile: { select: { id: true } }, staffProfile: { select: { id: true } } },
    }),
};
