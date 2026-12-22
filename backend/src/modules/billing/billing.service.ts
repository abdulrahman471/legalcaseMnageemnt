import type { Prisma } from '@prisma/client';
import {
  computeInvoiceTotals,
  financialYear,
  formatDocNumber,
  gstinStateCode,
  lineAmountPaise,
  timeAmountPaise,
  toPaise,
  MAX_AMOUNT_PAISE,
  type InvoiceTaxMode,
} from '@lexflow/shared';
import { withTenant, type TenantScope } from '../../shared/db/prisma';
import { notFound, unprocessable } from '../../shared/errors';
import type { Actor, MemberAuth } from '../../shared/http/context';
import { dayOf, decToPaise, istToday, paiseToWire } from '../../shared/money';
import { pageMeta } from '../../shared/validation';
import { auditService } from '../audit/audit.service';
import { caseAccessWhere, casesService } from '../cases/cases.service';
import { billingRepository, type InvoiceListRow, type InvoiceRow } from './billing.repository';
import type {
  BillingSettingsDto,
  BillingSummaryDto,
  ClientStatementDto,
  InvoiceDto,
  InvoiceLineDto,
  InvoiceSummaryDto,
  PaymentDto,
  SellerDto,
  StatementLineDto,
} from './billing.types';
import type {
  AddLineBody,
  AttachItemsBody,
  BillingSettingsBody,
  CreateInvoiceBody,
  ExportInvoicesQuery,
  IssueInvoiceBody,
  ListInvoicesQuery,
  ReasonBody,
  RecordPaymentBody,
  UpdateInvoiceBody,
  UpdateLineBody,
} from './billing.validation';

/**
 * GST invoicing for an Indian law firm.
 *
 * Lifecycle: DRAFT (editable) → ISSUED (numbered, frozen tax document) → PARTIALLY_PAID → PAID, or
 * CANCELLED (a draft is discarded; an issued invoice is cancelled with a reason and its time and
 * expenses become billable again). Money is integer paise in the service; the database enforces
 * the same rules with triggers (migration 20261224090000_billing), so a bug here cannot produce an
 * altered tax invoice.
 *
 * Every write locks the invoice row first: concurrent edits are applied one after the other, and
 * numbering locks the firm's billing settings row so numbers are consecutive without gaps.
 */

const DAY = 86_400_000;
const RECEIPT_PREFIX = 'RCPT';
const EXPORT_CAP = 5000;

/** Fallback when the firm has not set a default rate: GST on legal services is 18%. */
const DEFAULT_GST = 18;

const rate = (d: Prisma.Decimal) => Number(d.toFixed(2));
const p = (d: Prisma.Decimal) => decToPaise(d);
const w = paiseToWire;

/** Hours in hundredths for a TIME line: 90 minutes → 150 (1.50 h). */
const hoursHundredths = (minutes: number) => Math.round((minutes * 100) / 60);

function durationLabel(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h && m ? `${h}h ${m}m` : h ? `${h}h` : `${m}m`;
}

/**
 * The tax treatment the app proposes. Business clients: reverse charge (the recipient pays the GST
 * on an advocate's services). Individuals: no GST charged. The firm can choose any mode; forward
 * charge (CGST+SGST or IGST) needs a GSTIN on the firm. This is a default, not tax advice.
 */
function suggestTaxMode(clientType: string): InvoiceTaxMode {
  return clientType === 'CORPORATE' ? 'REVERSE_CHARGE' : 'NONE';
}

const taxFlags = (mode: InvoiceTaxMode) => ({ interState: mode === 'INTER_STATE', reverseCharge: mode === 'REVERSE_CHARGE' });

function isOverdue(status: string, dueDate: Date | null, today: Date) {
  return (status === 'ISSUED' || status === 'PARTIALLY_PAID') && !!dueDate && dueDate.getTime() < today.getTime();
}

function summaryDto(i: InvoiceListRow, today: Date): InvoiceSummaryDto {
  const total = p(i.total);
  const paid = p(i.amountPaid);
  const overdue = isOverdue(i.status, i.dueDate, today);
  return {
    id: i.id,
    number: i.number,
    status: i.status,
    client: i.client,
    case: i.case,
    issueDate: dayOf(i.issueDate),
    dueDate: dayOf(i.dueDate),
    taxMode: i.taxMode,
    subtotal: w(p(i.subtotal)),
    taxTotal: w(p(i.cgst) + p(i.sgst) + p(i.igst)),
    total: w(total),
    amountPaid: w(paid),
    balance: w(i.status === 'CANCELLED' || i.status === 'DRAFT' ? 0 : total - paid),
    isOverdue: overdue,
    daysOverdue: overdue && i.dueDate ? Math.floor((today.getTime() - i.dueDate.getTime()) / DAY) : 0,
    createdAt: i.createdAt,
  };
}

const lineDto = (l: InvoiceRow['lines'][number]): InvoiceLineDto => ({
  id: l.id,
  position: l.position,
  kind: l.kind,
  description: l.description,
  sacCode: l.sacCode,
  quantity: w(p(l.quantity)),
  unitPrice: w(p(l.unitPrice)),
  amount: w(p(l.amount)),
  taxable: l.taxable,
  gstRate: rate(l.gstRate),
  timeEntryId: l.timeEntryId,
  expenseId: l.expenseId,
});

const paymentDto = (x: InvoiceRow['payments'][number]): PaymentDto => ({
  id: x.id,
  invoiceId: x.invoiceId,
  receiptNumber: x.receiptNumber,
  amount: w(p(x.amount)),
  method: x.method,
  reference: x.reference,
  receivedOn: dayOf(x.receivedOn)!,
  note: x.note,
  recordedBy: x.recordedBy,
  createdAt: x.createdAt,
  voidedAt: x.voidedAt,
  voidedBy: x.voidedBy,
  voidReason: x.voidReason,
});

async function liveSeller(scope: TenantScope): Promise<SellerDto> {
  const [s, firm] = await Promise.all([billingRepository.findSettings(scope), billingRepository.firm(scope)]);
  return {
    name: firm.name,
    legalName: s?.legalName ?? null,
    gstRegistered: s?.gstRegistered ?? false,
    gstin: s?.gstin ?? null,
    sacCode: s?.sacCode ?? null,
    address: firm.address,
    city: firm.city,
    state: firm.state,
    bankDetails: s?.bankDetails ?? null,
    footer: s?.invoiceFooter ?? null,
  };
}

async function invoiceDto(scope: TenantScope, i: InvoiceRow): Promise<InvoiceDto> {
  const today = istToday();
  const seller = i.sellerSnapshot ? (i.sellerSnapshot as unknown as SellerDto) : await liveSeller(scope);
  return {
    ...summaryDto(i, today),
    client: i.client,
    clientGstin: i.clientGstin,
    placeOfSupply: i.placeOfSupply,
    notes: i.notes,
    taxableAmount: w(p(i.taxableAmount)),
    cgst: w(p(i.cgst)),
    sgst: w(p(i.sgst)),
    igst: w(p(i.igst)),
    reverseChargeTax: w(p(i.reverseChargeTax)),
    lines: i.lines.map(lineDto),
    payments: i.payments.map(paymentDto),
    seller,
    suggestedTaxMode: suggestTaxMode(i.client.clientType),
    createdBy: i.createdBy,
    issuedBy: i.issuedBy,
    issuedAt: i.issuedAt,
    cancelledBy: i.cancelledBy,
    cancelledAt: i.cancelledAt,
    cancelReason: i.cancelReason,
  };
}

/**
 * Invoices on matters the caller may open. `billing:read` is a finance permission, not a licence to
 * read every matter: without cases:read_all the caller sees invoices of their own matters and
 * client-level invoices (no matter) only. Built-in roles that bill all hold cases:read_all.
 */
export function invoiceAccess(auth: MemberAuth): Prisma.InvoiceWhereInput {
  return auth.permissions.has('cases:read_all') ? {} : { OR: [{ caseId: null }, { case: caseAccessWhere(auth) }] };
}
/** The same rule for time entries and expenses (always on a matter). */
export function itemAccess(auth: MemberAuth): { case?: Prisma.CaseWhereInput } {
  return auth.permissions.has('cases:read_all') ? {} : { case: caseAccessWhere(auth) };
}

async function reload(scope: TenantScope, auth: MemberAuth, id: string) {
  const i = await billingRepository.find(scope, id, invoiceAccess(auth));
  if (!i) throw notFound('Invoice');
  return invoiceDto(scope, i);
}

/** Locks and loads an invoice for a write. */
async function lockLoad(scope: TenantScope, auth: MemberAuth, id: string) {
  await billingRepository.lockInvoice(scope, id);
  const i = await billingRepository.find(scope, id, invoiceAccess(auth));
  if (!i) throw notFound('Invoice');
  return i;
}

function assertDraft(i: { status: string; number: string | null }) {
  if (i.status !== 'DRAFT') {
    throw unprocessable(`Invoice ${i.number ?? ''} is ${i.status.toLowerCase().replace('_', ' ')}: only a draft can be edited. Cancel it and raise a new one.`.replace('  ', ' '));
  }
}

/** Quantity × price, refused (422) when it is more than one invoice can carry. */
function lineAmount(quantity: number, unitPrice: number): number {
  const amount = lineAmountPaise(quantity, unitPrice);
  if (amount > MAX_AMOUNT_PAISE) throw unprocessable('The line amount is too large', [{ path: 'unitPrice', message: 'Quantity × price is too large' }]);
  return amount;
}

/** Recomputes a draft's totals from its lines (after every line change). */
async function recomputeTotals(scope: TenantScope, invoiceId: string, mode: InvoiceTaxMode, extra: Prisma.InvoiceUncheckedUpdateInput = {}) {
  const lines = await billingRepository.lines(scope, invoiceId);
  const t = computeInvoiceTotals(
    lines.map((l) => ({ amountPaise: p(l.amount), taxable: l.taxable, gstRate: rate(l.gstRate) })),
    mode,
  );
  if (t.total > MAX_AMOUNT_PAISE) throw unprocessable('The invoice total is too large. Split the work across invoices.');
  // One UPDATE: a tax-mode change and its amounts must land together, or the
  // invoices_tax_mode_consistent CHECK sees the new mode with the old taxes.
  await billingRepository.update(scope, invoiceId, {
    ...extra,
    subtotal: w(t.subtotal),
    taxableAmount: w(t.taxableAmount),
    cgst: w(t.cgst),
    sgst: w(t.sgst),
    igst: w(t.igst),
    reverseChargeTax: w(t.reverseChargeTax),
    total: w(t.total),
  });
  return t;
}

/** Billable items of this client: on the invoice's matter, or on any matter of the client. */
const itemScope = (inv: { clientId: string; caseId: string | null }) =>
  inv.caseId ? { caseId: inv.caseId } : { case: { is: { primaryClientId: inv.clientId } } };

/**
 * Attaches time and expenses to a draft and adds one line for each. Items must be billable, not yet
 * on an invoice, and belong to the invoice's matter (or the client's matters). Attach first, then
 * add the line: the database refuses a line for an item attached elsewhere.
 */
async function attachItems(
  scope: TenantScope,
  auth: MemberAuth,
  inv: { id: string; clientId: string; caseId: string | null },
  timeIds: string[],
  expenseIds: string[],
) {
  const settings = await billingRepository.findSettings(scope);
  const defaultRate = decToPaise(settings?.defaultHourlyRate ?? null);
  const gst = settings ? rate(settings.defaultGstRate) : DEFAULT_GST;
  const sac = settings?.sacCode ?? null;

  // Lock first, then read: an edit to an item (its matter, minutes or rate) cannot land between
  // reading it and billing it, so the line always shows what is attached.
  if (timeIds.length) await billingRepository.lockTimeEntries(scope, [...new Set(timeIds)]);
  if (expenseIds.length) await billingRepository.lockExpenses(scope, [...new Set(expenseIds)]);
  const [entries, expenses] = await Promise.all([
    timeIds.length ? billingRepository.unbilledTime(scope, { AND: [{ id: { in: timeIds } }, itemScope(inv), itemAccess(auth)] }) : Promise.resolve([]),
    expenseIds.length ? billingRepository.unbilledExpenses(scope, { AND: [{ id: { in: expenseIds } }, itemScope(inv), itemAccess(auth)] }) : Promise.resolve([]),
  ]);
  if (entries.length !== new Set(timeIds).size || expenses.length !== new Set(expenseIds).size) {
    throw unprocessable(
      'Some items cannot be billed here: each must be billable, not already on an invoice, and on this matter (or on a matter of this client).',
    );
  }
  const unpriced = entries.filter((e) => e.hourlyRate === null && defaultRate === null);
  if (unpriced.length) {
    throw unprocessable(`${unpriced.length} time ${unpriced.length === 1 ? 'entry has' : 'entries have'} no rate. Set a default hourly rate in billing settings, or a rate on the entry.`);
  }

  // Attach (if another invoice took an item before our lock, the count is short and we roll back).
  const [t, e] = await Promise.all([
    entries.length ? billingRepository.attachTime(scope, entries.map((x) => x.id), inv.id) : Promise.resolve(0),
    expenses.length ? billingRepository.attachExpenses(scope, expenses.map((x) => x.id), inv.id) : Promise.resolve(0),
  ]);
  if (t !== entries.length || e !== expenses.length) throw unprocessable('Some items were billed by someone else just now. Reload and try again.');

  let position = await billingRepository.nextPosition(scope, inv.id);
  const lines: Omit<Prisma.InvoiceLineUncheckedCreateInput, 'organizationId'>[] = [];
  for (const x of entries) {
    const r = decToPaise(x.hourlyRate) ?? defaultRate!;
    lines.push({
      invoiceId: inv.id,
      position: position++,
      kind: 'TIME',
      description: `${x.description} — ${x.user.fullName}, ${dayOf(x.workDate)} (${durationLabel(x.minutes)})`.slice(0, 500),
      sacCode: sac,
      quantity: w(hoursHundredths(x.minutes)),
      unitPrice: w(r),
      amount: w(timeAmountPaise(x.minutes, r)),
      taxable: true,
      gstRate: String(gst),
      timeEntryId: x.id,
    });
  }
  for (const x of expenses) {
    const amount = p(x.amount);
    lines.push({
      invoiceId: inv.id,
      position: position++,
      kind: 'EXPENSE',
      description: `${x.description} (${dayOf(x.incurredOn)})`.slice(0, 500),
      quantity: '1.00',
      unitPrice: w(amount),
      amount: w(amount),
      // Disbursements recovered at cost (court fees, stamp paper) are not part of the taxable fee.
      taxable: false,
      gstRate: '0',
      expenseId: x.id,
    });
  }
  if (lines.length) await billingRepository.addLines(scope, lines);
  return lines.length;
}

/** Next document number for this financial year; restarts at 1 each April. Caller holds the lock. */
async function takeNumber(scope: TenantScope, kind: 'invoice' | 'receipt', fy: string) {
  const s = await billingRepository.findSettings(scope);
  if (!s) throw new Error('billing settings missing after ensureSettings');
  if (s.numberingYear && fy < s.numberingYear) {
    throw unprocessable(`Financial year ${fy} is closed for numbering (the firm is numbering ${s.numberingYear}). Use a date in the current financial year.`, [
      { path: kind === 'invoice' ? 'issueDate' : 'receivedOn', message: 'Closed financial year' },
    ]);
  }
  const newYear = s.numberingYear !== fy;
  const nextInvoice = newYear ? 1 : s.nextInvoiceNumber;
  const nextReceipt = newYear ? 1 : s.nextReceiptNumber;
  const n = kind === 'invoice' ? nextInvoice : nextReceipt;
  await billingRepository.updateSettings(scope, {
    numberingYear: fy,
    nextInvoiceNumber: kind === 'invoice' ? nextInvoice + 1 : nextInvoice,
    nextReceiptNumber: kind === 'receipt' ? nextReceipt + 1 : nextReceipt,
  });
  return formatDocNumber(kind === 'invoice' ? s.invoicePrefix : RECEIPT_PREFIX, fy, n);
}

/** Paid amount from live payments → status. */
function paidStatus(paid: number, total: number) {
  return paid === 0 ? ('ISSUED' as const) : paid >= total ? ('PAID' as const) : ('PARTIALLY_PAID' as const);
}

async function event(scope: TenantScope, actor: Actor, caseId: string | null, type: string, title: string, metadata: Record<string, unknown>) {
  if (caseId) await casesService.recordEvent(scope, actor.auth.userId, caseId, type, title.slice(0, 300), metadata);
}

function settingsDto(s: Awaited<ReturnType<typeof billingRepository.findSettings>>, firm: BillingSettingsDto['firm']): BillingSettingsDto {
  return {
    gstRegistered: s?.gstRegistered ?? false,
    gstin: s?.gstin ?? null,
    legalName: s?.legalName ?? null,
    sacCode: s?.sacCode ?? null,
    defaultGstRate: s ? rate(s.defaultGstRate) : DEFAULT_GST,
    defaultHourlyRate: s?.defaultHourlyRate ? w(p(s.defaultHourlyRate)) : null,
    invoicePrefix: s?.invoicePrefix ?? 'INV',
    paymentTermsDays: s?.paymentTermsDays ?? 15,
    bankDetails: s?.bankDetails ?? null,
    invoiceFooter: s?.invoiceFooter ?? null,
    firm,
  };
}

/** Start of the Indian financial year (1 April) containing this day. */
function fyStart(d: Date) {
  const y = d.getUTCMonth() >= 3 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
  return new Date(Date.UTC(y, 3, 1));
}

/** Neutralises spreadsheet formulas (=, +, -, @) and quotes a CSV cell. */
function csvCell(v: string | number | null | undefined) {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const billingService = {
  // ======================================================================== settings
  getSettings: (actor: Actor) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const [s, firm] = await Promise.all([billingRepository.findSettings(scope), billingRepository.firm(scope)]);
      return settingsDto(s, firm);
    }),

  updateSettings: (actor: Actor, body: BillingSettingsBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const before = await billingRepository.ensureSettings(scope);
      await billingRepository.lockSettings(scope);
      const gstRegistered = body.gstRegistered ?? before.gstRegistered;
      const gstin = body.gstin !== undefined ? body.gstin : before.gstin;
      if (gstRegistered && !gstin) throw unprocessable('A GST-registered firm needs its GSTIN', [{ path: 'gstin', message: 'Required when registered' }]);
      await billingRepository.updateSettings(scope, {
        ...(body.gstRegistered !== undefined ? { gstRegistered: body.gstRegistered } : {}),
        ...(body.gstin !== undefined ? { gstin: body.gstin } : {}),
        ...(body.legalName !== undefined ? { legalName: body.legalName } : {}),
        ...(body.sacCode !== undefined ? { sacCode: body.sacCode } : {}),
        ...(body.defaultGstRate !== undefined ? { defaultGstRate: String(body.defaultGstRate) } : {}),
        ...(body.defaultHourlyRate !== undefined ? { defaultHourlyRate: body.defaultHourlyRate === null ? null : w(body.defaultHourlyRate) } : {}),
        ...(body.invoicePrefix !== undefined ? { invoicePrefix: body.invoicePrefix } : {}),
        ...(body.paymentTermsDays !== undefined ? { paymentTermsDays: body.paymentTermsDays } : {}),
        ...(body.bankDetails !== undefined ? { bankDetails: body.bankDetails } : {}),
        ...(body.invoiceFooter !== undefined ? { invoiceFooter: body.invoiceFooter } : {}),
      });
      const after = await billingRepository.findSettings(scope);
      // Bank account details are kept out of the audit trail: only whether they changed.
      const auditable = (s: typeof before | null) => (s ? { ...s, bankDetails: s.bankDetails ? '(set)' : null } : null);
      await auditService.record(scope, actor, {
        action: 'billing.settings_update',
        resourceType: 'BillingSettings',
        resourceId: scope.organizationId,
        before: auditable(before),
        after: auditable(after),
        metadata: { bankDetailsChanged: body.bankDetails !== undefined && body.bankDetails !== before.bankDetails },
      });
      return settingsDto(after, await billingRepository.firm(scope));
    }),

  // ======================================================================== invoices
  list: (actor: Actor, q: ListInvoicesQuery) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const today = istToday();
      const { rows, total } = await billingRepository.list(scope, q, today, invoiceAccess(actor.auth));
      return { data: rows.map((i) => summaryDto(i, today)), meta: pageMeta(q, total) };
    }),

  get: (actor: Actor, id: string) => withTenant(actor.auth.organizationId, (scope) => reload(scope, actor.auth, id)),

  create: (actor: Actor, body: CreateInvoiceBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const client = await billingRepository.client(scope, body.clientId);
      if (!client) throw notFound('Client');
      if (body.caseId && !(await billingRepository.caseOfClient(scope, body.caseId, body.clientId))) {
        throw unprocessable('The matter must be one of this client\'s matters', [{ path: 'caseId', message: 'Not a matter of this client' }]);
      }
      const settings = await billingRepository.findSettings(scope);
      const mode = body.taxMode ?? suggestTaxMode(client.clientType);
      const created = await billingRepository.create(scope, {
        clientId: client.id,
        caseId: body.caseId ?? null,
        taxMode: mode,
        ...taxFlags(mode),
        clientGstin: client.gstin,
        placeOfSupply: client.state,
        notes: body.notes ?? null,
        createdById: actor.auth.userId,
      });
      const inv = { id: created.id, clientId: client.id, caseId: body.caseId ?? null };
      let timeIds = body.timeEntryIds;
      let expenseIds = body.expenseIds;
      if (body.includeUnbilled) {
        const items = { AND: [itemScope(inv), itemAccess(actor.auth)] };
        const [t, e] = await Promise.all([billingRepository.unbilledTime(scope, items), billingRepository.unbilledExpenses(scope, items)]);
        timeIds = [...new Set([...timeIds, ...t.map((x) => x.id)])];
        expenseIds = [...new Set([...expenseIds, ...e.map((x) => x.id)])];
      }
      if (timeIds.length || expenseIds.length) await attachItems(scope, actor.auth, inv, timeIds, expenseIds);
      await recomputeTotals(scope, created.id, mode);
      void settings;
      await auditService.record(scope, actor, {
        action: 'invoice.create',
        resourceType: 'Invoice',
        resourceId: created.id,
        metadata: { clientId: client.id, caseId: inv.caseId, timeEntries: timeIds.length, expenses: expenseIds.length, taxMode: mode },
      });
      return reload(scope, actor.auth, created.id);
    }),

  update: (actor: Actor, id: string, body: UpdateInvoiceBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const before = await lockLoad(scope, actor.auth, id);
      assertDraft(before);
      const mode = body.taxMode ?? before.taxMode;
      const data: Prisma.InvoiceUncheckedUpdateInput = {
        ...(body.clientGstin !== undefined ? { clientGstin: body.clientGstin } : {}),
        ...(body.placeOfSupply !== undefined ? { placeOfSupply: body.placeOfSupply } : {}),
        ...(body.notes !== undefined ? { notes: body.notes } : {}),
      };
      if (body.taxMode) await recomputeTotals(scope, id, mode, { ...data, taxMode: body.taxMode, ...taxFlags(body.taxMode) });
      else if (Object.keys(data).length) await billingRepository.update(scope, id, data);
      await auditService.record(scope, actor, { action: 'invoice.update', resourceType: 'Invoice', resourceId: id, metadata: { changed: Object.keys(body) } });
      return reload(scope, actor.auth, id);
    }),

  addLine: (actor: Actor, id: string, body: AddLineBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const inv = await lockLoad(scope, actor.auth, id);
      assertDraft(inv);
      const settings = await billingRepository.findSettings(scope);
      const isFee = body.kind === 'FEE';
      await billingRepository.addLines(scope, [
        {
          invoiceId: id,
          position: await billingRepository.nextPosition(scope, id),
          kind: body.kind,
          description: body.description,
          sacCode: body.sacCode ?? (isFee ? (settings?.sacCode ?? null) : null),
          quantity: w(body.quantity),
          unitPrice: w(body.unitPrice),
          amount: w(lineAmount(body.quantity, body.unitPrice)),
          taxable: body.taxable ?? isFee,
          gstRate: String(body.gstRate ?? (isFee ? (settings ? rate(settings.defaultGstRate) : DEFAULT_GST) : 0)),
        },
      ]);
      await recomputeTotals(scope, id, inv.taxMode);
      await auditService.record(scope, actor, { action: 'invoice.line_add', resourceType: 'Invoice', resourceId: id, metadata: { kind: body.kind, unitPrice: w(body.unitPrice) } });
      return reload(scope, actor.auth, id);
    }),

  updateLine: (actor: Actor, id: string, lineId: string, body: UpdateLineBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const inv = await lockLoad(scope, actor.auth, id);
      assertDraft(inv);
      const line = await billingRepository.findLine(scope, id, lineId);
      if (!line) throw notFound('Invoice line');
      const quantity = body.quantity ?? p(line.quantity);
      const unitPrice = body.unitPrice ?? p(line.unitPrice);
      // A time line keeps its exact minutes-based amount unless the quantity or rate is edited.
      const amount = body.quantity !== undefined || body.unitPrice !== undefined ? lineAmount(quantity, unitPrice) : p(line.amount);
      await billingRepository.updateLine(scope, lineId, {
        ...(body.description ? { description: body.description } : {}),
        ...(body.sacCode !== undefined ? { sacCode: body.sacCode } : {}),
        ...(body.taxable !== undefined ? { taxable: body.taxable } : {}),
        ...(body.gstRate !== undefined ? { gstRate: String(body.gstRate) } : {}),
        quantity: w(quantity),
        unitPrice: w(unitPrice),
        amount: w(amount),
      });
      await recomputeTotals(scope, id, inv.taxMode);
      await auditService.record(scope, actor, { action: 'invoice.line_update', resourceType: 'Invoice', resourceId: id, metadata: { lineId, changed: Object.keys(body) } });
      return reload(scope, actor.auth, id);
    }),

  /** Removes a line; a time entry or expense it billed becomes unbilled again (line first, then item). */
  removeLine: (actor: Actor, id: string, lineId: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const inv = await lockLoad(scope, actor.auth, id);
      assertDraft(inv);
      const line = await billingRepository.findLine(scope, id, lineId);
      if (!line) throw notFound('Invoice line');
      await billingRepository.deleteLine(scope, lineId);
      if (line.timeEntryId) await billingRepository.releaseTime(scope, { id: line.timeEntryId, invoiceId: id });
      if (line.expenseId) await billingRepository.releaseExpenses(scope, { id: line.expenseId, invoiceId: id });
      await recomputeTotals(scope, id, inv.taxMode);
      await auditService.record(scope, actor, { action: 'invoice.line_remove', resourceType: 'Invoice', resourceId: id, metadata: { lineId, kind: line.kind } });
      return reload(scope, actor.auth, id);
    }),

  attach: (actor: Actor, id: string, body: AttachItemsBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const inv = await lockLoad(scope, actor.auth, id);
      assertDraft(inv);
      await attachItems(scope, actor.auth, inv, body.timeEntryIds, body.expenseIds);
      await recomputeTotals(scope, id, inv.taxMode);
      await auditService.record(scope, actor, {
        action: 'invoice.items_attach',
        resourceType: 'Invoice',
        resourceId: id,
        metadata: { timeEntries: body.timeEntryIds.length, expenses: body.expenseIds.length },
      });
      return reload(scope, actor.auth, id);
    }),

  /** Billable work of this client not yet invoiced (to add to a draft). */
  unbilled: (actor: Actor, id: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const inv = await billingRepository.find(scope, id, invoiceAccess(actor.auth));
      if (!inv) throw notFound('Invoice');
      const items = { AND: [itemScope(inv), itemAccess(actor.auth)] };
      const [settings, time, expenses] = await Promise.all([
        billingRepository.findSettings(scope),
        billingRepository.unbilledTime(scope, items),
        billingRepository.unbilledExpenses(scope, items),
      ]);
      const def = decToPaise(settings?.defaultHourlyRate ?? null);
      return {
        time: time.map((t) => {
          const r = decToPaise(t.hourlyRate) ?? def;
          return {
            id: t.id,
            caseId: t.caseId,
            workDate: dayOf(t.workDate),
            minutes: t.minutes,
            description: t.description,
            user: t.user.fullName,
            amount: r === null ? null : w(timeAmountPaise(t.minutes, r)),
          };
        }),
        expenses: expenses.map((e) => ({ id: e.id, caseId: e.caseId, incurredOn: dayOf(e.incurredOn), category: e.category, description: e.description, amount: w(p(e.amount)) })),
      };
    }),

  issue: (actor: Actor, id: string, body: IssueInvoiceBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const inv = await lockLoad(scope, actor.auth, id);
      assertDraft(inv);
      if (!inv.lines.length) throw unprocessable('Add at least one line before issuing');
      const settings = await billingRepository.ensureSettings(scope);
      await billingRepository.lockSettings(scope);
      const mode = inv.taxMode;
      if ((mode === 'INTRA_STATE' || mode === 'INTER_STATE') && !(settings.gstRegistered && settings.gstin)) {
        throw unprocessable('Charging GST needs the firm\'s GSTIN. Add it in billing settings, or choose no GST / reverse charge.', [
          { path: 'taxMode', message: 'Firm is not GST-registered' },
        ]);
      }
      // When both GSTINs are known, the state codes decide intra- vs inter-state.
      const firmState = gstinStateCode(settings.gstin);
      const clientState = gstinStateCode(inv.clientGstin);
      if (firmState && clientState && ((mode === 'INTRA_STATE' && firmState !== clientState) || (mode === 'INTER_STATE' && firmState === clientState))) {
        throw unprocessable(
          mode === 'INTRA_STATE'
            ? `The client's GSTIN is from state ${clientState} and the firm's from ${firmState}: that is an inter-state supply (IGST).`
            : `Both GSTINs are from state ${firmState}: that is an intra-state supply (CGST + SGST).`,
          [{ path: 'taxMode', message: 'Does not match the GSTIN states' }],
        );
      }
      const today = istToday();
      const issueDate = body.issueDate ?? today;
      if (issueDate.getTime() > today.getTime() + DAY) throw unprocessable('The issue date cannot be in the future', [{ path: 'issueDate', message: 'In the future' }]);
      const dueDate = body.dueDate ?? new Date(issueDate.getTime() + settings.paymentTermsDays * DAY);
      if (dueDate.getTime() < issueDate.getTime()) throw unprocessable('The due date is before the issue date', [{ path: 'dueDate', message: 'Before the issue date' }]);

      const totals = await recomputeTotals(scope, id, mode);
      if (totals.total <= 0) throw unprocessable('An invoice for nothing cannot be issued: the total is zero');
      const number = await takeNumber(scope, 'invoice', financialYear(issueDate));
      const seller = await liveSeller(scope);
      await billingRepository.update(scope, id, {
        status: 'ISSUED',
        number,
        issueDate,
        dueDate,
        issuedById: actor.auth.userId,
        issuedAt: new Date(),
        sellerSnapshot: seller as unknown as Prisma.InputJsonValue,
      });
      await auditService.record(scope, actor, { action: 'invoice.issue', resourceType: 'Invoice', resourceId: id, metadata: { number, total: w(totals.total), taxMode: mode } });
      await event(scope, actor, inv.caseId, 'INVOICE_ISSUED', `Invoice ${number} issued — ${w(totals.total)}`, { invoiceId: id, number });
      return reload(scope, actor.auth, id);
    }),

  /**
   * Draft: discarded (lines removed, items released). Issued: cancelled with a reason, kept for the
   * record, and its items become billable again. Payments must be voided first.
   */
  cancel: (actor: Actor, id: string, body: ReasonBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const inv = await lockLoad(scope, actor.auth, id);
      if (inv.status === 'CANCELLED') throw unprocessable('This invoice is already cancelled');
      if (p(inv.amountPaid) > 0) throw unprocessable('Void the payments recorded against this invoice before cancelling it');
      if (inv.status === 'DRAFT') {
        await billingRepository.deleteLinesOf(scope, id);
        await billingRepository.releaseTime(scope, { invoiceId: id });
        await billingRepository.releaseExpenses(scope, { invoiceId: id });
        await recomputeTotals(scope, id, inv.taxMode);
      }
      await billingRepository.update(scope, id, { status: 'CANCELLED', cancelledAt: new Date(), cancelledById: actor.auth.userId, cancelReason: body.reason });
      if (inv.status !== 'DRAFT') {
        await billingRepository.releaseTime(scope, { invoiceId: id });
        await billingRepository.releaseExpenses(scope, { invoiceId: id });
        await event(scope, actor, inv.caseId, 'INVOICE_CANCELLED', `Invoice ${inv.number} cancelled: ${body.reason}`, { invoiceId: id, number: inv.number });
      }
      await auditService.record(scope, actor, {
        action: inv.status === 'DRAFT' ? 'invoice.discard' : 'invoice.cancel',
        resourceType: 'Invoice',
        resourceId: id,
        metadata: { number: inv.number, reason: body.reason },
      });
      return reload(scope, actor.auth, id);
    }),

  // ======================================================================== payments
  recordPayment: (actor: Actor, id: string, body: RecordPaymentBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const inv = await lockLoad(scope, actor.auth, id);
      if (inv.status !== 'ISSUED' && inv.status !== 'PARTIALLY_PAID') {
        throw unprocessable(inv.status === 'PAID' ? 'This invoice is already paid in full' : 'Payments are recorded against an issued invoice');
      }
      const total = p(inv.total);
      const balance = total - p(inv.amountPaid);
      if (body.amount > balance) {
        throw unprocessable(`The balance due is ${w(balance)}; record at most that much`, [{ path: 'amount', message: 'More than the balance due' }]);
      }
      const today = istToday();
      if (body.receivedOn.getTime() > today.getTime() + DAY) throw unprocessable('The payment date cannot be in the future', [{ path: 'receivedOn', message: 'In the future' }]);
      await billingRepository.ensureSettings(scope);
      await billingRepository.lockSettings(scope);
      // Receipts are numbered in the order they are recorded, in the current financial year.
      const receiptNumber = await takeNumber(scope, 'receipt', financialYear(today));
      const pay = await billingRepository.createPayment(scope, {
        invoiceId: id,
        receiptNumber,
        amount: w(body.amount),
        method: body.method,
        reference: body.reference ?? null,
        receivedOn: body.receivedOn,
        note: body.note ?? null,
        recordedById: actor.auth.userId,
      });
      // Payment first, then the invoice: the database checks amount paid = live payments.
      const paid = decToPaise(await billingRepository.livePaymentsTotal(scope, id)) ?? 0;
      await billingRepository.update(scope, id, { amountPaid: w(paid), status: paidStatus(paid, total) });
      await auditService.record(scope, actor, {
        action: 'payment.record',
        resourceType: 'Payment',
        resourceId: pay.id,
        metadata: { invoiceId: id, number: inv.number, receiptNumber, amount: w(body.amount), method: body.method },
      });
      await event(scope, actor, inv.caseId, 'PAYMENT_RECEIVED', `Payment ${w(body.amount)} received on invoice ${inv.number} (${receiptNumber})`, { invoiceId: id, receiptNumber });
      return reload(scope, actor.auth, id);
    }),

  voidPayment: (actor: Actor, paymentId: string, body: ReasonBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const pay = await billingRepository.findPayment(scope, paymentId);
      if (!pay) throw notFound('Payment');
      const inv = await lockLoad(scope, actor.auth, pay.invoiceId);
      // Re-read under the invoice lock: a concurrent void of the same receipt has finished by now.
      const current = await billingRepository.findPayment(scope, paymentId);
      if (current?.voidedAt) throw unprocessable(`Receipt ${pay.receiptNumber} is already void`);
      await billingRepository.voidPayment(scope, paymentId, { voidedAt: new Date(), voidedById: actor.auth.userId, voidReason: body.reason });
      const paid = decToPaise(await billingRepository.livePaymentsTotal(scope, inv.id)) ?? 0;
      await billingRepository.update(scope, inv.id, { amountPaid: w(paid), status: paidStatus(paid, p(inv.total)) });
      await auditService.record(scope, actor, {
        action: 'payment.void',
        resourceType: 'Payment',
        resourceId: paymentId,
        metadata: { invoiceId: inv.id, receiptNumber: pay.receiptNumber, amount: w(p(pay.amount)), reason: body.reason },
      });
      return reload(scope, actor.auth, inv.id);
    }),

  // ======================================================================== reporting
  summary: (actor: Actor): Promise<BillingSummaryDto> =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const today = istToday();
      const fyFrom = fyStart(today);
      const fyTo = new Date(Date.UTC(fyFrom.getUTCFullYear() + 1, 3, 1));
      const monthFrom = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
      const [open, invoiced, payments, byRate, unbilledExp, drafts, settings] = await Promise.all([
        billingRepository.openInvoices(scope),
        billingRepository.invoicedBetween(scope, fyFrom, fyTo),
        billingRepository.paymentsBetween(scope, fyFrom, fyTo),
        billingRepository.unbilledTimeByRate(scope),
        billingRepository.unbilledExpensesTotal(scope),
        billingRepository.draftCount(scope),
        billingRepository.findSettings(scope),
      ]);
      const aging = { notYetDue: 0, days1to30: 0, days31to60: 0, days61to90: 0, over90: 0 };
      let outstanding = 0;
      let overdue = 0;
      let overdueCount = 0;
      const debtors = new Map<string, { name: string; outstanding: number; overdue: number }>();
      for (const i of open) {
        const bal = p(i.total) - p(i.amountPaid);
        outstanding += bal;
        const days = i.dueDate ? Math.floor((today.getTime() - i.dueDate.getTime()) / DAY) : 0;
        const d = debtors.get(i.clientId) ?? { name: i.client.name, outstanding: 0, overdue: 0 };
        d.outstanding += bal;
        if (days > 0) {
          overdue += bal;
          overdueCount += 1;
          d.overdue += bal;
        }
        debtors.set(i.clientId, d);
        if (days <= 0) aging.notYetDue += bal;
        else if (days <= 30) aging.days1to30 += bal;
        else if (days <= 60) aging.days31to60 += bal;
        else if (days <= 90) aging.days61to90 += bal;
        else aging.over90 += bal;
      }
      const months = new Map<string, number>();
      for (let k = 0; k < 12; k++) {
        const m = new Date(Date.UTC(fyFrom.getUTCFullYear(), 3 + k, 1));
        months.set(m.toISOString().slice(0, 7), 0);
      }
      let collectedYear = 0;
      let collectedMonth = 0;
      for (const x of payments) {
        const a = p(x.amount);
        collectedYear += a;
        if (x.receivedOn.getTime() >= monthFrom.getTime()) collectedMonth += a;
        const key = x.receivedOn.toISOString().slice(0, 7);
        if (months.has(key)) months.set(key, months.get(key)! + a);
      }
      const def = decToPaise(settings?.defaultHourlyRate ?? null);
      let unbilledTime = 0;
      let unbilledMinutes = 0;
      for (const g of byRate) {
        const m = g._sum.minutes ?? 0;
        unbilledMinutes += m;
        const r = decToPaise(g.hourlyRate) ?? def;
        if (r !== null) unbilledTime += timeAmountPaise(m, r);
      }
      const bucket = (n: number) => w(n);
      return {
        financialYear: financialYear(today),
        outstanding: w(outstanding),
        openInvoices: open.length,
        overdue: w(overdue),
        overdueInvoices: overdueCount,
        aging: {
          notYetDue: bucket(aging.notYetDue),
          days1to30: bucket(aging.days1to30),
          days31to60: bucket(aging.days31to60),
          days61to90: bucket(aging.days61to90),
          over90: bucket(aging.over90),
        },
        invoicedThisYear: w(decToPaise(invoiced) ?? 0),
        collectedThisYear: w(collectedYear),
        collectedThisMonth: w(collectedMonth),
        unbilledTime: w(unbilledTime),
        unbilledTimeMinutes: unbilledMinutes,
        unbilledExpenses: w(decToPaise(unbilledExp) ?? 0),
        draftInvoices: drafts,
        topDebtors: [...debtors.entries()]
          .sort((a, b) => b[1].outstanding - a[1].outstanding)
          .slice(0, 5)
          .map(([clientId, d]) => ({ clientId, name: d.name, outstanding: w(d.outstanding), overdue: w(d.overdue) })),
        monthlyCollections: [...months.entries()].map(([month, amount]) => ({ month, amount: w(amount) })),
      };
    }),

  statement: (actor: Actor, clientId: string): Promise<ClientStatementDto> =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const client = await billingRepository.client(scope, clientId);
      if (!client) throw notFound('Client');
      const invoices = await billingRepository.statement(scope, clientId, invoiceAccess(actor.auth));
      const rows: (Omit<StatementLineDto, 'balance' | 'debit' | 'credit'> & { debit: number; credit: number; sort: string })[] = [];
      for (const i of invoices) {
        const d = dayOf(i.issueDate)!;
        rows.push({ date: d, kind: 'INVOICE', reference: i.number ?? '', invoiceId: i.id, description: i.case ? `Matter ${i.case.caseRef}` : 'Professional fees', debit: p(i.total), credit: 0, sort: `${d}-0-${i.number}` });
        for (const x of i.payments) {
          const r = dayOf(x.receivedOn)!;
          rows.push({ date: r, kind: 'PAYMENT', reference: x.receiptNumber, invoiceId: i.id, description: `Payment (${x.method.replace('_', ' ').toLowerCase()}) against ${i.number}`, debit: 0, credit: p(x.amount), sort: `${r}-1-${x.receiptNumber}` });
        }
      }
      rows.sort((a, b) => a.sort.localeCompare(b.sort));
      let balance = 0;
      let invoiced = 0;
      let received = 0;
      const lines: StatementLineDto[] = rows.map(({ sort: _s, debit, credit, ...r }) => {
        balance += debit - credit;
        invoiced += debit;
        received += credit;
        return { ...r, debit: w(debit), credit: w(credit), balance: w(balance) };
      });
      return {
        client: { id: client.id, name: client.name, gstin: client.gstin },
        lines,
        invoiced: w(invoiced),
        received: w(received),
        balance: w(balance),
        // Without cases:read_all, invoices on matters the caller is not on are left out.
        partial: !actor.auth.permissions.has('cases:read_all'),
      };
    }),

  /** Invoice register as CSV (GST return preparation, accountant hand-off). */
  exportCsv: (actor: Actor, q: ExportInvoicesQuery) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const today = istToday();
      const rows = await billingRepository.listAll(scope, q, today, EXPORT_CAP, invoiceAccess(actor.auth));
      const header = ['Invoice number', 'Status', 'Issue date', 'Due date', 'Client', 'Client GSTIN', 'Place of supply', 'Matter', 'Tax mode', 'Taxable value', 'CGST', 'SGST', 'IGST', 'GST under reverse charge', 'Invoice total', 'Received', 'Balance'];
      const out = [header.map(csvCell).join(',')];
      rows.forEach((f) => {
        const s = summaryDto(f, today);
        out.push(
          [s.number ?? '(draft)', s.status, s.issueDate, s.dueDate, s.client.name, f.clientGstin, f.placeOfSupply, s.case?.caseRef, s.taxMode, w(p(f.taxableAmount)), w(p(f.cgst)), w(p(f.sgst)), w(p(f.igst)), w(p(f.reverseChargeTax)), s.total, s.amountPaid, s.balance]
            .map(csvCell)
            .join(','),
        );
      });
      await auditService.record(scope, actor, { action: 'invoice.export', resourceType: 'Invoice', metadata: { rows: rows.length } });
      return `${out.join('\r\n')}\r\n`;
    }),
};

export { toPaise };
