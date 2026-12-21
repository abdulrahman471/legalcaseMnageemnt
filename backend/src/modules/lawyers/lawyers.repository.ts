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

  activeAssignments: (scope: TenantScope, lawyerId: string) =>
    scope.db.caseLawyer.findMany({
      where: { organizationId: scope.organizationId, lawyerId, unassignedAt: null, case: { archivedAt: null } },
      include: { case: { select: { id: true, caseRef: true, title: true, status: true, nextHearingDate: true, priority: true } } },
      orderBy: { assignedAt: 'desc' },
      take: 50,
    }),

  upcomingHearings: (scope: TenantScope, lawyerId: string) =>
    scope.db.hearing.findMany({
      where: { organizationId: scope.organizationId, assignedLawyerId: lawyerId, status: 'SCHEDULED', deletedAt: null, startAt: { gte: new Date() } },
      include: { case: { select: { id: true, caseRef: true, title: true } }, court: { select: { name: true } } },
      orderBy: { startAt: 'asc' },
      take: 10,
    }),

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
