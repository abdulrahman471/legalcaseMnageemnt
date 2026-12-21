import type { Prisma } from '@prisma/client';
import type { TenantScope } from '../../shared/db/prisma';

/**
 * Read-only aggregation queries for the dashboard and global search. Every query is bound to
 * the tenant and combined with the caller-supplied access filter of the owning module.
 */
export const dashboardRepository = {
  countCases: (scope: TenantScope, where: Prisma.CaseWhereInput) =>
    scope.db.case.count({ where: { AND: [where, { organizationId: scope.organizationId }] } }),

  casesGroupedByStatus: (scope: TenantScope, where: Prisma.CaseWhereInput) =>
    scope.db.case.groupBy({
      by: ['status'],
      where: { AND: [where, { organizationId: scope.organizationId, archivedAt: null }] },
      _count: { _all: true },
    }),

  casesGroupedByCategory: (scope: TenantScope, where: Prisma.CaseWhereInput) =>
    scope.db.case.groupBy({
      by: ['category'],
      where: { AND: [where, { organizationId: scope.organizationId, archivedAt: null, status: { not: 'CLOSED' } }] },
      _count: { _all: true },
    }),

  countActiveClients: (scope: TenantScope) =>
    scope.db.client.count({ where: { organizationId: scope.organizationId, archivedAt: null, status: 'ACTIVE' } }),

  hearingsBetween: (scope: TenantScope, where: Prisma.HearingWhereInput, from: Date, to: Date, take: number) =>
    scope.db.hearing.findMany({
      where: { AND: [where, { organizationId: scope.organizationId, deletedAt: null, status: 'SCHEDULED', startAt: { gte: from, lt: to } }] },
      include: {
        case: { select: { id: true, caseRef: true, title: true } },
        court: { select: { id: true, name: true } },
        assignedLawyer: { select: { membership: { select: { user: { select: { fullName: true } } } } } },
      },
      orderBy: { startAt: 'asc' },
      take,
    }),

  countHearingsBetween: (scope: TenantScope, where: Prisma.HearingWhereInput, from: Date, to: Date) =>
    scope.db.hearing.count({
      where: { AND: [where, { organizationId: scope.organizationId, deletedAt: null, status: 'SCHEDULED', startAt: { gte: from, lt: to } }] },
    }),

  hearingStartsBetween: (scope: TenantScope, where: Prisma.HearingWhereInput, from: Date, to: Date) =>
    scope.db.hearing.findMany({
      where: { AND: [where, { organizationId: scope.organizationId, deletedAt: null, status: 'SCHEDULED', startAt: { gte: from, lt: to } }] },
      select: { startAt: true },
      take: 5000,
    }),

  tasksGroupedByStatus: (scope: TenantScope, where: Prisma.TaskWhereInput) =>
    scope.db.task.groupBy({
      by: ['status'],
      where: { AND: [where, { organizationId: scope.organizationId, deletedAt: null }] },
      _count: { _all: true },
    }),

  countTasks: (scope: TenantScope, where: Prisma.TaskWhereInput) =>
    scope.db.task.count({ where: { AND: [where, { organizationId: scope.organizationId, deletedAt: null }] } }),

  myOpenTasks: (scope: TenantScope, userId: string, take: number) =>
    scope.db.task.findMany({
      where: { organizationId: scope.organizationId, deletedAt: null, assigneeId: userId, status: { not: 'DONE' } },
      include: { case: { select: { id: true, caseRef: true } } },
      orderBy: [{ dueDate: { sort: 'asc', nulls: 'last' } }, { priority: 'desc' }],
      take,
    }),

  recentCaseEvents: (scope: TenantScope, caseWhere: Prisma.CaseWhereInput, take: number) =>
    scope.db.caseEvent.findMany({
      where: { organizationId: scope.organizationId, case: caseWhere },
      include: {
        case: { select: { id: true, caseRef: true, title: true } },
        actor: { select: { id: true, fullName: true } },
      },
      orderBy: { occurredAt: 'desc' },
      take,
    }),

  // ---- global search
  searchCases: (scope: TenantScope, access: Prisma.CaseWhereInput, q: string, take: number) =>
    scope.db.case.findMany({
      where: {
        AND: [
          access,
          { organizationId: scope.organizationId },
          {
            OR: [
              { caseRef: { contains: q, mode: 'insensitive' } },
              { title: { contains: q, mode: 'insensitive' } },
              { cnrNumber: { contains: q, mode: 'insensitive' } },
              { courtCaseNumber: { contains: q, mode: 'insensitive' } },
              { courtReferences: { some: { referenceNumber: { contains: q, mode: 'insensitive' } } } },
            ],
          },
        ],
      },
      select: {
        id: true,
        caseRef: true,
        title: true,
        status: true,
        cnrNumber: true,
        courtCaseNumber: true,
        courtReferences: { where: { referenceNumber: { contains: q, mode: 'insensitive' } }, select: { referenceNumber: true }, take: 1 },
      },
      orderBy: { updatedAt: 'desc' },
      take,
    }),

  searchClients: (scope: TenantScope, q: string, take: number) =>
    scope.db.client.findMany({
      where: {
        organizationId: scope.organizationId,
        OR: [
          { name: { contains: q, mode: 'insensitive' } },
          { email: { contains: q, mode: 'insensitive' } },
          { phone: { contains: q } },
        ],
      },
      select: { id: true, name: true, clientType: true },
      orderBy: { name: 'asc' },
      take,
    }),

  searchDocuments: (scope: TenantScope, access: Prisma.DocumentWhereInput, q: string, take: number) =>
    scope.db.document.findMany({
      where: { AND: [access, { organizationId: scope.organizationId, deletedAt: null, title: { contains: q, mode: 'insensitive' } }] },
      select: { id: true, title: true, case: { select: { caseRef: true } } },
      orderBy: { createdAt: 'desc' },
      take,
    }),

  searchTasks: (scope: TenantScope, access: Prisma.TaskWhereInput, q: string, take: number) =>
    scope.db.task.findMany({
      where: { AND: [access, { organizationId: scope.organizationId, deletedAt: null, title: { contains: q, mode: 'insensitive' } }] },
      select: { id: true, title: true, status: true },
      orderBy: { updatedAt: 'desc' },
      take,
    }),
};
