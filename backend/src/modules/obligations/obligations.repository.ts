import type { Prisma } from '@prisma/client';
import type { TenantScope } from '../../shared/db/prisma';
import { pageArgs } from '../../shared/validation';
import type { ListObligationsQuery } from './obligations.validation';

const person = { select: { id: true, fullName: true } } as const;
export const obligationInclude = {
  case: { select: { id: true, caseRef: true, title: true } },
  owner: person,
  resolvedBy: person,
  createdBy: person,
  evidenceDocument: { select: { id: true, title: true } },
} satisfies Prisma.ObligationInclude;

export type ObligationRow = Prisma.ObligationGetPayload<{ include: typeof obligationInclude }>;

const OPEN: Prisma.ObligationWhereInput = { status: { in: ['OPEN', 'IN_PROGRESS'] } };

export const obligationsRepository = {
  list: async (scope: TenantScope, caseWhere: Prisma.CaseWhereInput, q: ListObligationsQuery, userId: string, today: Date) => {
    const where: Prisma.ObligationWhereInput = {
      AND: [
        { organizationId: scope.organizationId, case: { is: caseWhere } },
        q.caseId ? { caseId: q.caseId } : {},
        q.status ? { status: q.status } : {},
        q.kind ? { kind: q.kind } : {},
        q.open ? OPEN : {},
        q.overdue ? { AND: [OPEN, { dueDate: { lt: today } }] } : {},
        q.mine ? { ownerId: userId } : {},
      ],
    };
    const orderBy: Prisma.ObligationOrderByWithRelationInput[] =
      q.sortBy === 'dueDate' ? [{ dueDate: { sort: q.sortOrder, nulls: 'last' } }, { createdAt: 'asc' }] : [{ [q.sortBy]: q.sortOrder }];
    const [rows, total] = await Promise.all([
      scope.db.obligation.findMany({ where, include: obligationInclude, orderBy, ...pageArgs(q) }),
      scope.db.obligation.count({ where }),
    ]);
    return { rows, total };
  },

  listForCase: (scope: TenantScope, caseId: string) =>
    scope.db.obligation.findMany({
      where: { organizationId: scope.organizationId, caseId },
      include: obligationInclude,
      orderBy: [{ dueDate: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
    }),

  summary: async (scope: TenantScope, caseWhere: Prisma.CaseWhereInput, today: Date, weekEnd: Date) => {
    const base: Prisma.ObligationWhereInput = { organizationId: scope.organizationId, case: { is: caseWhere }, ...OPEN };
    const [open, overdue, dueThisWeek] = await Promise.all([
      scope.db.obligation.count({ where: base }),
      scope.db.obligation.count({ where: { AND: [base, { dueDate: { lt: today } }] } }),
      scope.db.obligation.count({ where: { AND: [base, { dueDate: { gte: today, lte: weekEnd } }] } }),
    ]);
    return { open, overdue, dueThisWeek };
  },

  /** Row lock for the rest of the transaction, so two edits are applied one after the other. */
  lockForUpdate: (scope: TenantScope, id: string) => scope.db.$queryRaw`SELECT 1 FROM "obligations" WHERE "id" = ${id}::uuid FOR UPDATE`,
  findById: (scope: TenantScope, id: string) =>
    scope.db.obligation.findFirst({ where: { id, organizationId: scope.organizationId }, include: obligationInclude }),

  create: (scope: TenantScope, data: Omit<Prisma.ObligationUncheckedCreateInput, 'organizationId'>) =>
    scope.db.obligation.create({ data: { ...data, organizationId: scope.organizationId }, include: obligationInclude }),

  update: (scope: TenantScope, id: string, data: Prisma.ObligationUncheckedUpdateInput) =>
    scope.db.obligation.update({ where: { id, organizationId: scope.organizationId }, data, include: obligationInclude }),

  hearingOnCase: async (scope: TenantScope, hearingId: string, caseId: string) =>
    (await scope.db.hearing.count({ where: { id: hearingId, caseId, organizationId: scope.organizationId, deletedAt: null } })) > 0,

  /** Of these evidence documents, the ones the caller may open (not deleted, visibility respected). */
  visibleDocumentIds: async (scope: TenantScope, ids: string[], access: Prisma.DocumentWhereInput) =>
    ids.length === 0
      ? new Set<string>()
      : new Set(
          (
            await scope.db.document.findMany({
              where: { AND: [access, { id: { in: ids }, organizationId: scope.organizationId, deletedAt: null }] },
              select: { id: true },
            })
          ).map((d) => d.id),
        ),

  /** Can this member act on an obligation: an active member whose role holds cases:write. */
  memberCanWriteCases: async (scope: TenantScope, userId: string) =>
    (await scope.db.organizationMembership.count({
      where: { userId, organizationId: scope.organizationId, status: 'ACTIVE', role: { permissions: { some: { permission: { key: 'cases:write' } } } } },
    })) > 0,

  documentOnCase: async (scope: TenantScope, documentId: string, caseId: string, access: Prisma.DocumentWhereInput) =>
    (await scope.db.document.count({ where: { AND: [access, { id: documentId, caseId, organizationId: scope.organizationId, deletedAt: null }] } })) > 0,
};
