import type { Prisma } from '@prisma/client';
import type { TenantScope } from '../../shared/db/prisma';
import { pageArgs } from '../../shared/validation';
import type { ListExpensesQuery, ListTimeQuery } from './time.validation';

const caseBrief = { select: { id: true, caseRef: true, title: true } } as const;
const person = { select: { id: true, fullName: true } } as const;
const billedOn = { select: { id: true, number: true, status: true } } as const;

export const timeEntryInclude = { case: caseBrief, user: person, invoice: billedOn } satisfies Prisma.TimeEntryInclude;
export const expenseInclude = { case: caseBrief, incurredBy: person, invoice: billedOn } satisfies Prisma.ExpenseInclude;

export type TimeEntryRow = Prisma.TimeEntryGetPayload<{ include: typeof timeEntryInclude }>;
export type ExpenseRow = Prisma.ExpenseGetPayload<{ include: typeof expenseInclude }>;

/** Filters shared by time and expenses. `ownerId` restricts to one member's rows (set by the service). */
interface RowFilter {
  caseId?: string | null;
  from?: Date;
  to?: Date;
  billable?: boolean;
  unbilled?: boolean;
}

/** Matter-level visibility of other members' rows: {} for cases:read_all holders. */
export type RowAccess = { case?: Prisma.CaseWhereInput; selfId: string };

function timeWhere(scope: TenantScope, q: RowFilter, ownerId: string | null, access: RowAccess): Prisma.TimeEntryWhereInput {
  return {
    AND: [
      { organizationId: scope.organizationId },
      access.case ? { OR: [{ userId: access.selfId }, { case: access.case }] } : {},
      ownerId ? { userId: ownerId } : {},
      q.caseId ? { caseId: q.caseId } : {},
      q.from ? { workDate: { gte: q.from } } : {},
      q.to ? { workDate: { lte: q.to } } : {},
      q.billable !== undefined ? { billable: q.billable } : {},
      q.unbilled ? { invoiceId: null } : {},
    ],
  };
}

function expenseWhere(
  scope: TenantScope,
  q: RowFilter & { category?: ListExpensesQuery['category'] },
  ownerId: string | null,
  access: RowAccess,
): Prisma.ExpenseWhereInput {
  return {
    AND: [
      { organizationId: scope.organizationId },
      access.case ? { OR: [{ incurredById: access.selfId }, { case: access.case }] } : {},
      ownerId ? { incurredById: ownerId } : {},
      q.caseId ? { caseId: q.caseId } : {},
      q.from ? { incurredOn: { gte: q.from } } : {},
      q.to ? { incurredOn: { lte: q.to } } : {},
      q.billable !== undefined ? { billable: q.billable } : {},
      q.unbilled ? { invoiceId: null } : {},
      q.category ? { category: q.category } : {},
    ],
  };
}

export const timeRepository = {
  /** The firm's default hourly rate (billing settings), or null when none is set. */
  defaultHourlyRate: async (scope: TenantScope): Promise<Prisma.Decimal | null> =>
    (await scope.db.billingSettings.findUnique({ where: { organizationId: scope.organizationId }, select: { defaultHourlyRate: true } }))
      ?.defaultHourlyRate ?? null,

  listTime: async (scope: TenantScope, q: ListTimeQuery, ownerId: string | null, access: RowAccess) => {
    const where = timeWhere(scope, q, ownerId, access);
    const orderBy: Prisma.TimeEntryOrderByWithRelationInput[] = [{ [q.sortBy]: q.sortOrder }, { createdAt: 'desc' }];
    const [rows, total, byRate, unbilledByRate, allMinutes] = await Promise.all([
      scope.db.timeEntry.findMany({ where, include: timeEntryInclude, orderBy, ...pageArgs(q) }),
      scope.db.timeEntry.count({ where }),
      scope.db.timeEntry.groupBy({ by: ['hourlyRate'], where: { AND: [where, { billable: true }] }, _sum: { minutes: true } }),
      scope.db.timeEntry.groupBy({ by: ['hourlyRate'], where: { AND: [where, { billable: true, invoiceId: null }] }, _sum: { minutes: true } }),
      scope.db.timeEntry.aggregate({ where, _sum: { minutes: true } }),
    ]);
    return { rows, total, byRate, unbilledByRate, allMinutes: allMinutes._sum.minutes ?? 0 };
  },

  findTime: (scope: TenantScope, id: string) =>
    scope.db.timeEntry.findFirst({ where: { id, organizationId: scope.organizationId }, include: timeEntryInclude }),

  createTime: (scope: TenantScope, data: Omit<Prisma.TimeEntryUncheckedCreateInput, 'organizationId'>) =>
    scope.db.timeEntry.create({ data: { ...data, organizationId: scope.organizationId }, include: timeEntryInclude }),

  updateTime: (scope: TenantScope, id: string, data: Prisma.TimeEntryUncheckedUpdateInput) =>
    scope.db.timeEntry.update({ where: { id, organizationId: scope.organizationId }, data, include: timeEntryInclude }),

  deleteTime: (scope: TenantScope, id: string) => scope.db.timeEntry.delete({ where: { id, organizationId: scope.organizationId } }),

  /** Row lock for the rest of the transaction (edit vs invoicing races). */
  lockTime: (scope: TenantScope, id: string) => scope.db.$queryRaw`SELECT 1 FROM "time_entries" WHERE "id" = ${id}::uuid FOR UPDATE`,

  listExpenses: async (scope: TenantScope, q: ListExpensesQuery, ownerId: string | null, access: RowAccess) => {
    const where = expenseWhere(scope, q, ownerId, access);
    const orderBy: Prisma.ExpenseOrderByWithRelationInput[] = [{ [q.sortBy]: q.sortOrder }, { createdAt: 'desc' }];
    const [rows, total, all, billable, unbilled] = await Promise.all([
      scope.db.expense.findMany({ where, include: expenseInclude, orderBy, ...pageArgs(q) }),
      scope.db.expense.count({ where }),
      scope.db.expense.aggregate({ where, _sum: { amount: true } }),
      scope.db.expense.aggregate({ where: { AND: [where, { billable: true }] }, _sum: { amount: true } }),
      scope.db.expense.aggregate({ where: { AND: [where, { billable: true, invoiceId: null }] }, _sum: { amount: true } }),
    ]);
    return { rows, total, sums: { all: all._sum.amount, billable: billable._sum.amount, unbilled: unbilled._sum.amount } };
  },

  findExpense: (scope: TenantScope, id: string) =>
    scope.db.expense.findFirst({ where: { id, organizationId: scope.organizationId }, include: expenseInclude }),

  createExpense: (scope: TenantScope, data: Omit<Prisma.ExpenseUncheckedCreateInput, 'organizationId'>) =>
    scope.db.expense.create({ data: { ...data, organizationId: scope.organizationId }, include: expenseInclude }),

  updateExpense: (scope: TenantScope, id: string, data: Prisma.ExpenseUncheckedUpdateInput) =>
    scope.db.expense.update({ where: { id, organizationId: scope.organizationId }, data, include: expenseInclude }),

  deleteExpense: (scope: TenantScope, id: string) => scope.db.expense.delete({ where: { id, organizationId: scope.organizationId } }),

  /** Lines of any invoice (a cancelled one included) that name this time entry or expense. */
  invoiceLineRefs: (scope: TenantScope, ref: { timeEntryId: string } | { expenseId: string }) =>
    scope.db.invoiceLine.count({ where: { organizationId: scope.organizationId, ...ref } }),

  lockExpense: (scope: TenantScope, id: string) => scope.db.$queryRaw`SELECT 1 FROM "expenses" WHERE "id" = ${id}::uuid FOR UPDATE`,
};
