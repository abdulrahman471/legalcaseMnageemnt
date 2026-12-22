import type { Prisma } from '@prisma/client';
import { timeAmountPaise } from '@lexflow/shared';
import { withTenant, type TenantScope } from '../../shared/db/prisma';
import { forbidden, notFound, unprocessable } from '../../shared/errors';
import { can, type Actor, type MemberAuth } from '../../shared/http/context';
import { dayOf, decToPaise, istToday, paiseToWire } from '../../shared/money';
import { pageMeta } from '../../shared/validation';
import { auditService } from '../audit/audit.service';
import { caseAccessWhere, casesService } from '../cases/cases.service';
import { timeRepository, type ExpenseRow, type RowAccess, type TimeEntryRow } from './time.repository';
import type { ExpenseDto, ExpenseTotals, TimeEntryDto, TimeTotals } from './time.types';
import type { CreateExpenseBody, CreateTimeEntryBody, ListExpensesQuery, ListTimeQuery, UpdateExpenseBody, UpdateTimeEntryBody } from './time.validation';

/**
 * Time and expenses on matters.
 *
 * Who sees what: members with billing:read see the firm's time and expenses; everyone else sees only
 * their own. Who changes what: the author (with time:write) or a billing manager, only while the row
 * is not on an invoice (remove it from the draft first; an issued invoice freezes it for good).
 * Logging needs write access to the matter, so archived matters take no new time.
 */

const DAY = 86_400_000;
/** Work can be logged up to a day ahead (IST evening vs UTC) but not further into the future. */
const latestWorkDate = () => new Date(istToday().getTime() + DAY);

/** Rows another member owns are invisible without billing:read: a 404, like any unknown id. */
const ownerFilter = (auth: MemberAuth, q: { mine?: boolean; userId?: string | null }): string | null => {
  if (!can(auth, 'time:write') && !can(auth, 'billing:read')) throw forbidden();
  if (!can(auth, 'billing:read')) {
    if (q.userId && q.userId !== auth.userId) throw forbidden('Viewing another member\'s time needs billing access');
    return auth.userId;
  }
  return q.mine ? auth.userId : (q.userId ?? null);
};

/**
 * billing:read shows colleagues' rows only on matters the member may open, unless they also hold
 * cases:read_all (every built-in billing role does). Their own rows are always visible.
 */
const rowAccess = (auth: MemberAuth): RowAccess =>
  can(auth, 'cases:read_all') ? { selfId: auth.userId } : { selfId: auth.userId, case: caseAccessWhere(auth) };

/** May this member see a row of `authorId` on `caseId`? (Reads; writes re-check matter access.) */
async function canSee(scope: TenantScope, auth: MemberAuth, authorId: string, caseId: string): Promise<boolean> {
  if (authorId === auth.userId) return can(auth, 'time:write') || can(auth, 'billing:read');
  if (!can(auth, 'billing:read')) return false;
  if (can(auth, 'cases:read_all')) return true;
  return casesService.assertCaseAccess(scope, auth, caseId).then(
    () => true,
    () => false,
  );
}

const canChange = (auth: MemberAuth, authorId: string) =>
  can(auth, 'billing:manage') || (authorId === auth.userId && can(auth, 'time:write'));

function timeDto(t: TimeEntryRow, auth: MemberAuth, defaultRate: number | null): TimeEntryDto {
  const own = decToPaise(t.hourlyRate);
  const rate = own ?? defaultRate;
  return {
    id: t.id,
    caseId: t.caseId,
    case: t.case,
    user: t.user,
    workDate: dayOf(t.workDate)!,
    minutes: t.minutes,
    description: t.description,
    billable: t.billable,
    hourlyRate: own === null ? null : paiseToWire(own),
    effectiveRate: rate === null ? null : paiseToWire(rate),
    amount: rate === null ? null : paiseToWire(timeAmountPaise(t.minutes, rate)),
    invoice: t.invoice,
    canEdit: !t.invoiceId && canChange(auth, t.userId),
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
}

function expenseDto(e: ExpenseRow, auth: MemberAuth): ExpenseDto {
  return {
    id: e.id,
    caseId: e.caseId,
    case: e.case,
    incurredBy: e.incurredBy,
    incurredOn: dayOf(e.incurredOn)!,
    category: e.category,
    description: e.description,
    amount: paiseToWire(decToPaise(e.amount)),
    billable: e.billable,
    invoice: e.invoice,
    canEdit: !e.invoiceId && canChange(auth, e.incurredById),
    createdAt: e.createdAt,
    updatedAt: e.updatedAt,
  };
}

/** Σ minutes × rate per rate group (entries without their own rate use the firm default). */
function valueOf(groups: { hourlyRate: Prisma.Decimal | null; _sum: { minutes: number | null } }[], defaultRate: number | null) {
  let paise = 0;
  let minutes = 0;
  for (const g of groups) {
    const m = g._sum.minutes ?? 0;
    minutes += m;
    const rate = decToPaise(g.hourlyRate) ?? defaultRate;
    if (rate !== null) paise += timeAmountPaise(m, rate);
  }
  return { paise, minutes };
}

function assertWorkDate(d: Date | undefined, path: string) {
  if (d && d.getTime() > latestWorkDate().getTime()) throw unprocessable('The date cannot be in the future', [{ path, message: 'In the future' }]);
}

async function loadTime(scope: TenantScope, auth: MemberAuth, id: string) {
  await timeRepository.lockTime(scope, id);
  const t = await timeRepository.findTime(scope, id);
  if (!t || !(await canSee(scope, auth, t.userId, t.caseId))) throw notFound('Time entry');
  if (!canChange(auth, t.userId)) throw forbidden('Only its author or a billing manager can change this entry');
  if (t.invoiceId) {
    throw unprocessable(`This time is on invoice ${t.invoice?.number ?? '(draft)'}. Remove it from the draft invoice first; issued invoices cannot change.`);
  }
  await casesService.assertCaseAccess(scope, auth, t.caseId, { write: true });
  return t;
}

async function loadExpense(scope: TenantScope, auth: MemberAuth, id: string) {
  await timeRepository.lockExpense(scope, id);
  const e = await timeRepository.findExpense(scope, id);
  if (!e || !(await canSee(scope, auth, e.incurredById, e.caseId))) throw notFound('Expense');
  if (!canChange(auth, e.incurredById)) throw forbidden('Only the member who incurred it or a billing manager can change this expense');
  if (e.invoiceId) {
    throw unprocessable(`This expense is on invoice ${e.invoice?.number ?? '(draft)'}. Remove it from the draft invoice first; issued invoices cannot change.`);
  }
  await casesService.assertCaseAccess(scope, auth, e.caseId, { write: true });
  return e;
}

export const timeService = {
  listTime: (actor: Actor, q: ListTimeQuery) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const ownerId = ownerFilter(actor.auth, q);
      const [res, def] = await Promise.all([timeRepository.listTime(scope, q, ownerId, rowAccess(actor.auth)), timeRepository.defaultHourlyRate(scope)]);
      const defaultRate = decToPaise(def);
      const billable = valueOf(res.byRate, defaultRate);
      const unbilled = valueOf(res.unbilledByRate, defaultRate);
      const totals: TimeTotals = {
        minutes: res.allMinutes,
        billableMinutes: billable.minutes,
        billableAmount: paiseToWire(billable.paise),
        unbilledAmount: paiseToWire(unbilled.paise),
      };
      return { data: res.rows.map((t) => timeDto(t, actor.auth, defaultRate)), meta: { ...pageMeta(q, res.total), totals } };
    }),

  getTime: (actor: Actor, id: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const t = await timeRepository.findTime(scope, id);
      if (!t || !(await canSee(scope, actor.auth, t.userId, t.caseId))) throw notFound('Time entry');
      return timeDto(t, actor.auth, decToPaise(await timeRepository.defaultHourlyRate(scope)));
    }),

  createTime: (actor: Actor, body: CreateTimeEntryBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      await casesService.assertCaseAccess(scope, actor.auth, body.caseId, { write: true });
      assertWorkDate(body.workDate, 'workDate');
      if (body.hourlyRate !== undefined && !can(actor.auth, 'billing:manage')) throw forbidden('Setting a rate needs billing management');
      const t = await timeRepository.createTime(scope, {
        caseId: body.caseId,
        userId: actor.auth.userId,
        workDate: body.workDate,
        minutes: body.minutes,
        description: body.description,
        billable: body.billable,
        hourlyRate: body.hourlyRate == null ? null : paiseToWire(body.hourlyRate),
      });
      await auditService.record(scope, actor, { action: 'time.create', resourceType: 'TimeEntry', resourceId: t.id, after: t });
      return timeDto(t, actor.auth, decToPaise(await timeRepository.defaultHourlyRate(scope)));
    }),

  updateTime: (actor: Actor, id: string, body: UpdateTimeEntryBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const before = await loadTime(scope, actor.auth, id);
      if (body.caseId && body.caseId !== before.caseId) await casesService.assertCaseAccess(scope, actor.auth, body.caseId, { write: true });
      assertWorkDate(body.workDate, 'workDate');
      if (body.hourlyRate !== undefined && !can(actor.auth, 'billing:manage')) throw forbidden('Setting a rate needs billing management');
      const t = await timeRepository.updateTime(scope, id, {
        ...(body.caseId ? { caseId: body.caseId } : {}),
        ...(body.workDate ? { workDate: body.workDate } : {}),
        ...(body.minutes ? { minutes: body.minutes } : {}),
        ...(body.description ? { description: body.description } : {}),
        ...(body.billable !== undefined ? { billable: body.billable } : {}),
        ...(body.hourlyRate !== undefined ? { hourlyRate: body.hourlyRate === null ? null : paiseToWire(body.hourlyRate) } : {}),
      });
      await auditService.record(scope, actor, { action: 'time.update', resourceType: 'TimeEntry', resourceId: id, before, after: t });
      return timeDto(t, actor.auth, decToPaise(await timeRepository.defaultHourlyRate(scope)));
    }),

  deleteTime: (actor: Actor, id: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const before = await loadTime(scope, actor.auth, id);
      if (await timeRepository.invoiceLineRefs(scope, { timeEntryId: id })) {
        throw unprocessable('This time appeared on a cancelled invoice and is kept for the record. Mark it non-billable instead.');
      }
      await timeRepository.deleteTime(scope, id);
      await auditService.record(scope, actor, { action: 'time.delete', resourceType: 'TimeEntry', resourceId: id, before });
      return { id, deleted: true };
    }),

  listExpenses: (actor: Actor, q: ListExpensesQuery) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const ownerId = ownerFilter(actor.auth, q);
      const res = await timeRepository.listExpenses(scope, q, ownerId, rowAccess(actor.auth));
      const totals: ExpenseTotals = {
        amount: paiseToWire(decToPaise(res.sums.all) ?? 0),
        billableAmount: paiseToWire(decToPaise(res.sums.billable) ?? 0),
        unbilledAmount: paiseToWire(decToPaise(res.sums.unbilled) ?? 0),
      };
      return { data: res.rows.map((e) => expenseDto(e, actor.auth)), meta: { ...pageMeta(q, res.total), totals } };
    }),

  createExpense: (actor: Actor, body: CreateExpenseBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      await casesService.assertCaseAccess(scope, actor.auth, body.caseId, { write: true });
      assertWorkDate(body.incurredOn, 'incurredOn');
      const e = await timeRepository.createExpense(scope, {
        caseId: body.caseId,
        incurredById: actor.auth.userId,
        incurredOn: body.incurredOn,
        category: body.category,
        description: body.description,
        amount: paiseToWire(body.amount),
        billable: body.billable,
      });
      await auditService.record(scope, actor, { action: 'expense.create', resourceType: 'Expense', resourceId: e.id, after: e });
      return expenseDto(e, actor.auth);
    }),

  updateExpense: (actor: Actor, id: string, body: UpdateExpenseBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const before = await loadExpense(scope, actor.auth, id);
      if (body.caseId && body.caseId !== before.caseId) await casesService.assertCaseAccess(scope, actor.auth, body.caseId, { write: true });
      assertWorkDate(body.incurredOn, 'incurredOn');
      const e = await timeRepository.updateExpense(scope, id, {
        ...(body.caseId ? { caseId: body.caseId } : {}),
        ...(body.incurredOn ? { incurredOn: body.incurredOn } : {}),
        ...(body.category ? { category: body.category } : {}),
        ...(body.description ? { description: body.description } : {}),
        ...(body.amount ? { amount: paiseToWire(body.amount) } : {}),
        ...(body.billable !== undefined ? { billable: body.billable } : {}),
      });
      await auditService.record(scope, actor, { action: 'expense.update', resourceType: 'Expense', resourceId: id, before, after: e });
      return expenseDto(e, actor.auth);
    }),

  deleteExpense: (actor: Actor, id: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const before = await loadExpense(scope, actor.auth, id);
      if (await timeRepository.invoiceLineRefs(scope, { expenseId: id })) {
        throw unprocessable('This expense appeared on a cancelled invoice and is kept for the record. Mark it non-billable instead.');
      }
      await timeRepository.deleteExpense(scope, id);
      await auditService.record(scope, actor, { action: 'expense.delete', resourceType: 'Expense', resourceId: id, before });
      return { id, deleted: true };
    }),
};
