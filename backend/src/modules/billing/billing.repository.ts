import type { Prisma } from '@prisma/client';
import type { TenantScope } from '../../shared/db/prisma';
import { pageArgs } from '../../shared/validation';
import type { ListInvoicesQuery } from './billing.validation';

const person = { select: { id: true, fullName: true } } as const;

export const invoiceListInclude = {
  client: { select: { id: true, name: true } },
  case: { select: { id: true, caseRef: true, title: true } },
} satisfies Prisma.InvoiceInclude;

export const invoiceInclude = {
  client: { select: { id: true, name: true, clientType: true, gstin: true, email: true, address: true, city: true, state: true, pincode: true } },
  case: { select: { id: true, caseRef: true, title: true } },
  lines: { orderBy: { position: 'asc' } },
  payments: { orderBy: { createdAt: 'asc' }, include: { recordedBy: person, voidedBy: person } },
  createdBy: person,
  issuedBy: person,
  cancelledBy: person,
} satisfies Prisma.InvoiceInclude;

export type InvoiceListRow = Prisma.InvoiceGetPayload<{ include: typeof invoiceListInclude }>;
export type InvoiceRow = Prisma.InvoiceGetPayload<{ include: typeof invoiceInclude }>;

const OPEN: Prisma.InvoiceWhereInput = { status: { in: ['ISSUED', 'PARTIALLY_PAID'] } };

function listWhere(scope: TenantScope, q: Omit<ListInvoicesQuery, 'page' | 'limit'>, today: Date, access: Prisma.InvoiceWhereInput): Prisma.InvoiceWhereInput {
  return {
    AND: [
      { organizationId: scope.organizationId },
      access,
      q.status ? { status: q.status } : {},
      q.clientId ? { clientId: q.clientId } : {},
      q.caseId ? { caseId: q.caseId } : {},
      q.open ? OPEN : {},
      q.overdue ? { AND: [OPEN, { dueDate: { lt: today } }] } : {},
      q.q ? { OR: [{ number: { contains: q.q, mode: 'insensitive' } }, { client: { name: { contains: q.q, mode: 'insensitive' } } }] } : {},
    ],
  };
}

export const billingRepository = {
  // ------------------------------------------------------------------ settings
  findSettings: (scope: TenantScope) => scope.db.billingSettings.findUnique({ where: { organizationId: scope.organizationId } }),

  /** Creates the firm's settings row with defaults if it is missing, so it can be locked. */
  ensureSettings: (scope: TenantScope) =>
    scope.db.billingSettings.upsert({ where: { organizationId: scope.organizationId }, create: { organizationId: scope.organizationId }, update: {} }),

  /** Serialises numbering: whoever holds this lock takes the next invoice or receipt number. */
  lockSettings: (scope: TenantScope) =>
    scope.db.$queryRaw`SELECT 1 FROM "billing_settings" WHERE "organizationId" = ${scope.organizationId}::uuid FOR UPDATE`,

  updateSettings: (scope: TenantScope, data: Prisma.BillingSettingsUncheckedUpdateInput) =>
    scope.db.billingSettings.update({ where: { organizationId: scope.organizationId }, data }),

  firm: (scope: TenantScope) =>
    scope.db.organization.findUniqueOrThrow({ where: { id: scope.organizationId }, select: { name: true, address: true, city: true, state: true } }),

  // ------------------------------------------------------------------ invoices
  list: async (scope: TenantScope, q: ListInvoicesQuery, today: Date, access: Prisma.InvoiceWhereInput) => {
    const where = listWhere(scope, q, today, access);
    const orderBy: Prisma.InvoiceOrderByWithRelationInput[] =
      q.sortBy === 'createdAt' || q.sortBy === 'total' ? [{ [q.sortBy]: q.sortOrder }] : [{ [q.sortBy]: { sort: q.sortOrder, nulls: 'last' } }, { createdAt: 'desc' }];
    const [rows, total] = await Promise.all([
      scope.db.invoice.findMany({ where, include: invoiceListInclude, orderBy, ...pageArgs(q) }),
      scope.db.invoice.count({ where }),
    ]);
    return { rows, total };
  },

  /** Every matching invoice (for exports), newest first, capped. */
  listAll: (scope: TenantScope, q: Omit<ListInvoicesQuery, 'page' | 'limit'>, today: Date, cap: number, access: Prisma.InvoiceWhereInput) =>
    scope.db.invoice.findMany({ where: listWhere(scope, q, today, access), include: invoiceListInclude, orderBy: [{ createdAt: 'desc' }], take: cap }),

  /** `access` narrows to invoices on matters the caller may open (callers without cases:read_all). */
  find: (scope: TenantScope, id: string, access: Prisma.InvoiceWhereInput) =>
    scope.db.invoice.findFirst({ where: { AND: [{ id, organizationId: scope.organizationId }, access] }, include: invoiceInclude }),

  /** Locks the invoice row for the rest of the transaction; every billing write starts here. */
  lockInvoice: (scope: TenantScope, id: string) => scope.db.$queryRaw`SELECT 1 FROM "invoices" WHERE "id" = ${id}::uuid FOR UPDATE`,

  create: (scope: TenantScope, data: Omit<Prisma.InvoiceUncheckedCreateInput, 'organizationId'>) =>
    scope.db.invoice.create({ data: { ...data, organizationId: scope.organizationId }, select: { id: true } }),

  update: (scope: TenantScope, id: string, data: Prisma.InvoiceUncheckedUpdateInput) =>
    scope.db.invoice.update({ where: { id, organizationId: scope.organizationId }, data, select: { id: true } }),

  // ------------------------------------------------------------------ lines
  lines: (scope: TenantScope, invoiceId: string) =>
    scope.db.invoiceLine.findMany({ where: { invoiceId, organizationId: scope.organizationId }, orderBy: { position: 'asc' } }),

  nextPosition: async (scope: TenantScope, invoiceId: string) =>
    ((await scope.db.invoiceLine.aggregate({ where: { invoiceId, organizationId: scope.organizationId }, _max: { position: true } }))._max.position ?? -1) + 1,

  findLine: (scope: TenantScope, invoiceId: string, lineId: string) =>
    scope.db.invoiceLine.findFirst({ where: { id: lineId, invoiceId, organizationId: scope.organizationId } }),

  addLines: (scope: TenantScope, data: Omit<Prisma.InvoiceLineUncheckedCreateInput, 'organizationId'>[]) =>
    scope.db.invoiceLine.createMany({ data: data.map((d) => ({ ...d, organizationId: scope.organizationId })) }),

  updateLine: (scope: TenantScope, lineId: string, data: Prisma.InvoiceLineUncheckedUpdateInput) =>
    scope.db.invoiceLine.update({ where: { id: lineId, organizationId: scope.organizationId }, data }),

  deleteLine: (scope: TenantScope, lineId: string) => scope.db.invoiceLine.delete({ where: { id: lineId, organizationId: scope.organizationId } }),

  deleteLinesOf: (scope: TenantScope, invoiceId: string) => scope.db.invoiceLine.deleteMany({ where: { invoiceId, organizationId: scope.organizationId } }),

  // ------------------------------------------------------------------ billable items
  /** Unbilled billable time on the given matters (or on one matter). */
  unbilledTime: (scope: TenantScope, where: Prisma.TimeEntryWhereInput) =>
    scope.db.timeEntry.findMany({
      where: { AND: [{ organizationId: scope.organizationId, invoiceId: null, billable: true }, where] },
      include: { user: { select: { fullName: true } } },
      orderBy: [{ workDate: 'asc' }, { createdAt: 'asc' }],
    }),

  unbilledExpenses: (scope: TenantScope, where: Prisma.ExpenseWhereInput) =>
    scope.db.expense.findMany({
      where: { AND: [{ organizationId: scope.organizationId, invoiceId: null, billable: true }, where] },
      orderBy: [{ incurredOn: 'asc' }, { createdAt: 'asc' }],
    }),

  /** Locks the items about to be billed, so an edit cannot slip in between reading and billing them. */
  lockTimeEntries: (scope: TenantScope, ids: string[]) =>
    scope.db.$queryRaw`SELECT 1 FROM "time_entries" WHERE "id" = ANY(${ids}::uuid[]) AND "organizationId" = ${scope.organizationId}::uuid ORDER BY "id" FOR UPDATE`,
  lockExpenses: (scope: TenantScope, ids: string[]) =>
    scope.db.$queryRaw`SELECT 1 FROM "expenses" WHERE "id" = ANY(${ids}::uuid[]) AND "organizationId" = ${scope.organizationId}::uuid ORDER BY "id" FOR UPDATE`,

  /** Attaches only rows still unbilled; returns how many. */
  attachTime: async (scope: TenantScope, ids: string[], invoiceId: string) =>
    (await scope.db.timeEntry.updateMany({ where: { id: { in: ids }, organizationId: scope.organizationId, invoiceId: null, billable: true }, data: { invoiceId } }))
      .count,
  attachExpenses: async (scope: TenantScope, ids: string[], invoiceId: string) =>
    (await scope.db.expense.updateMany({ where: { id: { in: ids }, organizationId: scope.organizationId, invoiceId: null, billable: true }, data: { invoiceId } }))
      .count,

  releaseTime: (scope: TenantScope, where: Prisma.TimeEntryWhereInput) =>
    scope.db.timeEntry.updateMany({ where: { AND: [{ organizationId: scope.organizationId }, where] }, data: { invoiceId: null } }),
  releaseExpenses: (scope: TenantScope, where: Prisma.ExpenseWhereInput) =>
    scope.db.expense.updateMany({ where: { AND: [{ organizationId: scope.organizationId }, where] }, data: { invoiceId: null } }),

  // ------------------------------------------------------------------ payments
  findPayment: (scope: TenantScope, id: string) =>
    scope.db.payment.findFirst({ where: { id, organizationId: scope.organizationId }, select: { id: true, invoiceId: true, amount: true, voidedAt: true, receiptNumber: true } }),

  createPayment: (scope: TenantScope, data: Omit<Prisma.PaymentUncheckedCreateInput, 'organizationId'>) =>
    scope.db.payment.create({ data: { ...data, organizationId: scope.organizationId } }),

  voidPayment: (scope: TenantScope, id: string, data: { voidedAt: Date; voidedById: string; voidReason: string }) =>
    scope.db.payment.update({ where: { id, organizationId: scope.organizationId }, data }),

  livePaymentsTotal: async (scope: TenantScope, invoiceId: string) =>
    (await scope.db.payment.aggregate({ where: { invoiceId, organizationId: scope.organizationId, voidedAt: null }, _sum: { amount: true } }))._sum.amount,

  // ------------------------------------------------------------------ references
  client: (scope: TenantScope, id: string) =>
    scope.db.client.findFirst({ where: { id, organizationId: scope.organizationId }, select: { id: true, name: true, clientType: true, gstin: true, state: true } }),

  caseOfClient: (scope: TenantScope, caseId: string, clientId: string) =>
    scope.db.case.findFirst({ where: { id: caseId, organizationId: scope.organizationId, primaryClientId: clientId }, select: { id: true, caseRef: true } }),

  // ------------------------------------------------------------------ reporting
  openInvoices: (scope: TenantScope) =>
    scope.db.invoice.findMany({
      where: { organizationId: scope.organizationId, ...OPEN },
      select: { total: true, amountPaid: true, dueDate: true, clientId: true, client: { select: { name: true } } },
    }),

  invoicedBetween: async (scope: TenantScope, from: Date, to: Date) =>
    (
      await scope.db.invoice.aggregate({
        where: { organizationId: scope.organizationId, status: { notIn: ['DRAFT', 'CANCELLED'] }, issueDate: { gte: from, lt: to } },
        _sum: { total: true },
      })
    )._sum.total,

  paymentsBetween: (scope: TenantScope, from: Date, to: Date) =>
    scope.db.payment.findMany({
      where: { organizationId: scope.organizationId, voidedAt: null, receivedOn: { gte: from, lt: to } },
      select: { amount: true, receivedOn: true },
    }),

  unbilledTimeByRate: (scope: TenantScope) =>
    scope.db.timeEntry.groupBy({
      by: ['hourlyRate'],
      where: { organizationId: scope.organizationId, billable: true, invoiceId: null },
      _sum: { minutes: true },
    }),

  unbilledExpensesTotal: async (scope: TenantScope) =>
    (await scope.db.expense.aggregate({ where: { organizationId: scope.organizationId, billable: true, invoiceId: null }, _sum: { amount: true } }))._sum.amount,

  draftCount: (scope: TenantScope) => scope.db.invoice.count({ where: { organizationId: scope.organizationId, status: 'DRAFT' } }),

  statement: (scope: TenantScope, clientId: string, access: Prisma.InvoiceWhereInput) =>
    scope.db.invoice.findMany({
      where: { AND: [{ organizationId: scope.organizationId, clientId, status: { notIn: ['DRAFT', 'CANCELLED'] } }, access] },
      select: {
        id: true,
        number: true,
        issueDate: true,
        total: true,
        case: { select: { caseRef: true } },
        payments: { where: { voidedAt: null }, select: { receiptNumber: true, amount: true, receivedOn: true, method: true } },
      },
      orderBy: [{ issueDate: 'asc' }, { createdAt: 'asc' }],
    }),
};
