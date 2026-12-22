import type { Prisma } from '@prisma/client';
import type { TenantScope } from '../../shared/db/prisma';
import { pageArgs } from '../../shared/validation';
import type { EventsQuery, ListCasesQuery } from './cases.validation';

const activeLawyers = {
  where: { unassignedAt: null },
  orderBy: [{ assignmentRole: 'asc' }, { assignedAt: 'asc' }],
  include: {
    lawyer: {
      select: { id: true, userId: true, designation: true, membership: { select: { user: { select: { fullName: true } } } } },
    },
  },
} satisfies Prisma.Case$lawyersArgs;

export const caseListInclude = {
  primaryClient: { select: { id: true, name: true } },
  court: { select: { id: true, name: true, shortName: true } },
  lawyers: activeLawyers,
} satisfies Prisma.CaseInclude;

export const caseDetailInclude = {
  ...caseListInclude,
  primaryClient: { select: { id: true, name: true, clientType: true, phone: true, email: true } },
  court: { select: { id: true, name: true, shortName: true, courtType: { select: { code: true, name: true } } } },
  courtLocation: { select: { id: true, benchName: true, city: true } },
  parties: { orderBy: [{ isOurClient: 'desc' }, { createdAt: 'asc' }] },
  courtReferences: { orderBy: { createdAt: 'asc' }, include: { court: { select: { id: true, name: true } } } },
  createdBy: { select: { id: true, fullName: true } },
  _count: {
    select: {
      hearings: { where: { deletedAt: null } },
      documents: { where: { deletedAt: null } },
      tasks: { where: { deletedAt: null, status: { not: 'DONE' } } },
      notes: { where: { deletedAt: null } },
    },
  },
} satisfies Prisma.CaseInclude;

export const casesRepository = {
  /** The permission keys and advocate profile of an ACTIVE member, for checks on someone other than the caller. */
  memberAccessProfile: (scope: TenantScope, userId: string) =>
    scope.db.organizationMembership.findFirst({
      where: { userId, organizationId: scope.organizationId, status: 'ACTIVE' },
      select: {
        role: { select: { permissions: { select: { permission: { select: { key: true } } } } } },
        lawyerProfile: { select: { id: true, isActive: true } },
      },
    }),

  /** Matters an advocate is currently assigned to. */
  activeCaseIds: async (scope: TenantScope, lawyerId: string) =>
    (await scope.db.caseLawyer.findMany({ where: { lawyerId, unassignedAt: null, organizationId: scope.organizationId }, select: { caseId: true } })).map(
      (r) => r.caseId,
    ),

  isActiveOnCase: async (scope: TenantScope, caseId: string, lawyerId: string) =>
    (await scope.db.caseLawyer.count({ where: { caseId, lawyerId, unassignedAt: null, organizationId: scope.organizationId } })) > 0,

  async list(scope: TenantScope, q: ListCasesQuery, access: Prisma.CaseWhereInput, lawyerProfileId: string | null) {
    const where: Prisma.CaseWhereInput = {
      AND: [
        { organizationId: scope.organizationId, archivedAt: q.archived ? { not: null } : null },
        access,
        q.status ? { status: q.status } : {},
        q.category ? { category: q.category } : {},
        q.priority ? { priority: q.priority } : {},
        q.clientId ? { primaryClientId: q.clientId } : {},
        q.courtId ? { courtId: q.courtId } : {},
        q.lawyerId ? { lawyers: { some: { lawyerId: q.lawyerId, unassignedAt: null } } } : {},
        q.mine ? { lawyers: { some: { lawyerId: lawyerProfileId ?? '00000000-0000-0000-0000-000000000000', unassignedAt: null } } } : {},
        q.search
          ? {
              OR: [
                { title: { contains: q.search, mode: 'insensitive' } },
                { caseRef: { contains: q.search, mode: 'insensitive' } },
                { courtCaseNumber: { contains: q.search, mode: 'insensitive' } },
                { cnrNumber: { contains: q.search, mode: 'insensitive' } },
                { filingNumber: { contains: q.search, mode: 'insensitive' } },
                { primaryClient: { name: { contains: q.search, mode: 'insensitive' } } },
                { parties: { some: { name: { contains: q.search, mode: 'insensitive' } } } },
              ],
            }
          : {},
      ],
    };
    const orderBy: Prisma.CaseOrderByWithRelationInput[] =
      q.sortBy === 'nextHearingDate'
        ? [{ nextHearingDate: { sort: q.sortOrder, nulls: 'last' } }, { updatedAt: 'desc' }]
        : [{ [q.sortBy]: q.sortOrder }];
    const [items, total] = await Promise.all([
      scope.db.case.findMany({ where, include: caseListInclude, orderBy, ...pageArgs(q) }),
      scope.db.case.count({ where }),
    ]);
    return { items, total };
  },

  findDetail: (scope: TenantScope, id: string, access: Prisma.CaseWhereInput) =>
    scope.db.case.findFirst({ where: { AND: [{ id, organizationId: scope.organizationId }, access] }, include: caseDetailInclude }),

  findRef: (scope: TenantScope, id: string, access: Prisma.CaseWhereInput) =>
    scope.db.case.findFirst({
      where: { AND: [{ id, organizationId: scope.organizationId }, access] },
      select: {
        id: true,
        caseRef: true,
        title: true,
        status: true,
        archivedAt: true,
        primaryClientId: true,
        courtId: true,
        courtLocationId: true,
      },
    }),

  /** BL-R1-01: cases in this firm sharing a CNR (on the case or as a recorded reference) or a court case number. */
  findDuplicates: (scope: TenantScope, q: { cnrNumber?: string; courtCaseNumber?: string; courtId?: string; excludeId?: string }) => {
    const or: Prisma.CaseWhereInput[] = [];
    if (q.cnrNumber) {
      or.push({ cnrNumber: q.cnrNumber });
      or.push({ courtReferences: { some: { referenceType: 'CNR', referenceNumber: q.cnrNumber } } });
    }
    if (q.courtCaseNumber) or.push({ courtCaseNumber: { equals: q.courtCaseNumber, mode: 'insensitive' }, ...(q.courtId ? { courtId: q.courtId } : {}) });
    return scope.db.case.findMany({
      where: { organizationId: scope.organizationId, ...(q.excludeId ? { id: { not: q.excludeId } } : {}), OR: or },
      select: {
        id: true,
        caseRef: true,
        title: true,
        status: true,
        archivedAt: true,
        cnrNumber: true,
        courtCaseNumber: true,
        courtId: true,
        courtReferences: { where: { referenceType: 'CNR' }, select: { referenceNumber: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 25,
    });
  },

  findAccessibleIds: async (scope: TenantScope, ids: string[], access: Prisma.CaseWhereInput) =>
    (await scope.db.case.findMany({ where: { organizationId: scope.organizationId, id: { in: ids }, ...access }, select: { id: true } })).map((r) => r.id),

  findRaw: (scope: TenantScope, id: string) => scope.db.case.findFirst({ where: { id, organizationId: scope.organizationId } }),

  caseRefExists: async (scope: TenantScope, caseRef: string) =>
    (await scope.db.case.count({ where: { organizationId: scope.organizationId, caseRef } })) > 0,

  create: (scope: TenantScope, data: Omit<Prisma.CaseUncheckedCreateInput, 'organizationId'>) =>
    scope.db.case.create({ data: { ...data, organizationId: scope.organizationId } }),

  update: (scope: TenantScope, id: string, data: Prisma.CaseUncheckedUpdateInput) =>
    scope.db.case.update({ where: { id, organizationId: scope.organizationId }, data }),

  // ---- parties
  createParty: (scope: TenantScope, caseId: string, data: Omit<Prisma.CasePartyUncheckedCreateInput, 'organizationId' | 'caseId'>) =>
    scope.db.caseParty.create({ data: { ...data, caseId, organizationId: scope.organizationId } }),
  findParty: (scope: TenantScope, caseId: string, partyId: string) =>
    scope.db.caseParty.findFirst({ where: { id: partyId, caseId, organizationId: scope.organizationId } }),
  updateParty: (scope: TenantScope, partyId: string, data: Prisma.CasePartyUncheckedUpdateInput) =>
    scope.db.caseParty.update({ where: { id: partyId, organizationId: scope.organizationId }, data }),
  deleteParty: (scope: TenantScope, partyId: string) =>
    scope.db.caseParty.delete({ where: { id: partyId, organizationId: scope.organizationId } }),
  listParties: (scope: TenantScope, caseId: string) =>
    scope.db.caseParty.findMany({
      where: { caseId, organizationId: scope.organizationId },
      orderBy: [{ isOurClient: 'desc' }, { createdAt: 'asc' }],
    }),

  // ---- advocate assignments
  activeAssignments: (scope: TenantScope, caseId: string) =>
    scope.db.caseLawyer.findMany({ where: { caseId, organizationId: scope.organizationId, ...activeLawyers.where }, include: activeLawyers.include, orderBy: activeLawyers.orderBy }),
  findAssignment: (scope: TenantScope, caseId: string, assignmentId: string) =>
    scope.db.caseLawyer.findFirst({
      where: { id: assignmentId, caseId, organizationId: scope.organizationId, unassignedAt: null },
      include: activeLawyers.include,
    }),
  createAssignment: (scope: TenantScope, data: Omit<Prisma.CaseLawyerUncheckedCreateInput, 'organizationId'>) =>
    scope.db.caseLawyer.create({ data: { ...data, organizationId: scope.organizationId }, include: activeLawyers.include }),
  updateAssignment: (scope: TenantScope, id: string, data: Prisma.CaseLawyerUncheckedUpdateInput) =>
    scope.db.caseLawyer.update({ where: { id, organizationId: scope.organizationId }, data }),

  // ---- court references
  listReferences: (scope: TenantScope, caseId: string) =>
    scope.db.courtCaseReference.findMany({
      where: { caseId, organizationId: scope.organizationId },
      include: { court: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'asc' },
    }),
  createReference: (scope: TenantScope, caseId: string, data: Omit<Prisma.CourtCaseReferenceUncheckedCreateInput, 'organizationId' | 'caseId'>) =>
    scope.db.courtCaseReference.create({
      data: { ...data, caseId, organizationId: scope.organizationId },
      include: { court: { select: { id: true, name: true } } },
    }),
  findReference: (scope: TenantScope, caseId: string, id: string) =>
    scope.db.courtCaseReference.findFirst({ where: { id, caseId, organizationId: scope.organizationId } }),
  deleteReference: (scope: TenantScope, id: string) =>
    scope.db.courtCaseReference.delete({ where: { id, organizationId: scope.organizationId } }),

  nextHearing: (scope: TenantScope, caseId: string) =>
    scope.db.hearing.findFirst({
      where: { organizationId: scope.organizationId, caseId, status: 'SCHEDULED', deletedAt: null, startAt: { gte: new Date() } },
      orderBy: { startAt: 'asc' },
      select: { id: true, startAt: true, hearingType: true, purpose: true },
    }),

  // ---- closure checklist (BL-R1-06)
  /** Future = still SCHEDULED and starting now or later. */
  futureHearingsWhere: (scope: TenantScope, caseId: string, now: Date): Prisma.HearingWhereInput => ({
    organizationId: scope.organizationId,
    caseId,
    status: 'SCHEDULED',
    deletedAt: null,
    startAt: { gte: now },
  }),

  async futureHearings(scope: TenantScope, caseId: string, now: Date, take: number) {
    const where = casesRepository.futureHearingsWhere(scope, caseId, now);
    const [items, total] = await Promise.all([
      scope.db.hearing.findMany({
        where,
        select: { id: true, startAt: true, status: true, hearingType: true },
        orderBy: { startAt: 'asc' },
        take,
      }),
      scope.db.hearing.count({ where }),
    ]);
    return { items, total };
  },

  futureHearingIds: async (scope: TenantScope, caseId: string, now: Date) =>
    (await scope.db.hearing.findMany({ where: casesRepository.futureHearingsWhere(scope, caseId, now), select: { id: true } })).map((h) => h.id),

  cancelHearings: (scope: TenantScope, caseId: string, ids: string[], reason: string) =>
    scope.db.hearing.updateMany({
      where: { organizationId: scope.organizationId, caseId, id: { in: ids }, status: 'SCHEDULED', deletedAt: null },
      data: { status: 'CANCELLED', adjournmentReason: reason },
    }),

  countOpenTasks: (scope: TenantScope, caseId: string) =>
    scope.db.task.count({ where: { organizationId: scope.organizationId, caseId, deletedAt: null, status: { not: 'DONE' } } }),

  openTasks: (scope: TenantScope, caseId: string, access: Prisma.TaskWhereInput, take: number) =>
    scope.db.task.findMany({
      where: { AND: [{ organizationId: scope.organizationId, caseId, deletedAt: null, status: { not: 'DONE' } }, access] },
      select: { id: true, title: true, dueDate: true, status: true },
      orderBy: [{ dueDate: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
      take,
    }),

  // ---- timeline (append-only)
  createEvent: (scope: TenantScope, data: Omit<Prisma.CaseEventUncheckedCreateInput, 'organizationId'>) =>
    scope.db.caseEvent.create({ data: { ...data, organizationId: scope.organizationId } }),
  async listEvents(scope: TenantScope, caseId: string, q: EventsQuery) {
    const where = { caseId, organizationId: scope.organizationId };
    const [items, total] = await Promise.all([
      scope.db.caseEvent.findMany({
        where,
        include: { actor: { select: { id: true, fullName: true } } },
        orderBy: { occurredAt: 'desc' },
        ...pageArgs(q),
      }),
      scope.db.caseEvent.count({ where }),
    ]);
    return { items, total };
  },
};
