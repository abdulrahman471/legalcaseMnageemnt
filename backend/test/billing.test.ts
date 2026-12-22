import { PrismaClient } from '@prisma/client';
import { computeInvoiceTotals, financialYear } from '@lexflow/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addMember, as, createCase, createClient, ownerAsLawyer, registerFirm, uid, type Session } from './helpers';

/** Today's calendar day in India, YYYY-MM-DD (the API's "today"). */
const istDay = (offsetDays = 0) => new Date(Date.now() + 330 * 60_000 + offsetDays * 86_400_000).toISOString().slice(0, 10);
const FY = financialYear(new Date(`${istDay()}T00:00:00Z`));

const FIRM_GSTIN = '27AAAFL1234M1Z2'; // Maharashtra
const CLIENT_GSTIN_MH = '27AAACB1234C1Z5';
const CLIENT_GSTIN_KA = '29AAACX9876K1Z1'; // Karnataka

async function corporateClient(s: Session, gstin: string | null = CLIENT_GSTIN_MH) {
  const res = await as(s).post('/clients', { clientType: 'CORPORATE', name: `Synthetic Industries ${uid()} Pvt Ltd`, gstin, state: 'Maharashtra', consentRecorded: true });
  expect(res.status).toBe(201);
  return res.body.data.id as string;
}

async function logTime(s: Session, caseId: string, minutes: number, extra: Record<string, unknown> = {}) {
  const res = await as(s).post('/time-entries', { caseId, workDate: istDay(-1), minutes, description: 'Drafted written statement', ...extra });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.data;
}

async function logExpense(s: Session, caseId: string, amount: string) {
  const res = await as(s).post('/expenses', { caseId, incurredOn: istDay(-2), category: 'COURT_FEE', description: 'Court fee on vakalatnama', amount });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.data;
}

describe('GST arithmetic (shared, used by the API)', () => {
  it('splits intra-state GST into CGST and SGST, rounds per rate, and excludes disbursements', () => {
    const t = computeInvoiceTotals(
      [
        { amountPaise: 1_000_00, taxable: true, gstRate: 18 },
        { amountPaise: 333_33, taxable: true, gstRate: 18 },
        { amountPaise: 500_00, taxable: false, gstRate: 0 },
      ],
      'INTRA_STATE',
    );
    expect(t).toMatchObject({ subtotal: 1833_33, taxableAmount: 1333_33, cgst: 120_00, sgst: 120_00, igst: 0, total: 2073_33 });
  });
  it('charges IGST inter-state; reverse charge is shown but not added; NONE adds nothing', () => {
    const lines = [{ amountPaise: 10_000_00, taxable: true, gstRate: 18 }];
    expect(computeInvoiceTotals(lines, 'INTER_STATE')).toMatchObject({ igst: 1800_00, total: 11_800_00 });
    expect(computeInvoiceTotals(lines, 'REVERSE_CHARGE')).toMatchObject({ reverseChargeTax: 1800_00, taxTotal: 0, total: 10_000_00 });
    expect(computeInvoiceTotals(lines, 'NONE')).toMatchObject({ taxableAmount: 0, total: 10_000_00 });
  });
});

describe('time and expenses', () => {
  let owner: Session;
  let lawyer: Session;
  let other: Session;
  let accountant: Session;
  let caseId: string;
  let otherCaseId: string;

  beforeAll(async () => {
    owner = await ownerAsLawyer(await registerFirm('TimeFirm'));
    lawyer = await addMember(owner, 'LAWYER', { lawyer: true });
    other = await addMember(owner, 'LAWYER', { lawyer: true, label: 'other' });
    accountant = await addMember(owner, 'ACCOUNTANT');
    const clientId = await createClient(owner);
    caseId = (await createCase(owner, clientId, { leadLawyerId: lawyer.lawyerProfileId })).id;
    otherCaseId = (await createCase(owner, clientId)).id; // lawyer not assigned
  });

  it('a lawyer logs time on an assigned matter, not on one they cannot open, and cannot set the rate', async () => {
    const t = await logTime(lawyer, caseId, 90);
    expect(t).toMatchObject({ minutes: 90, billable: true, hourlyRate: null, effectiveRate: null, amount: null, canEdit: true, invoice: null });
    expect((await as(lawyer).post('/time-entries', { caseId: otherCaseId, workDate: istDay(), minutes: 30, description: 'x' })).status).toBe(404);
    expect((await as(lawyer).post('/time-entries', { caseId, workDate: istDay(), minutes: 30, description: 'x', hourlyRate: '9000' })).status).toBe(403);
    const future = await as(lawyer).post('/time-entries', { caseId, workDate: istDay(5), minutes: 30, description: 'x' });
    expect(future.status).toBe(422);
    expect((await as(lawyer).post('/time-entries', { caseId, workDate: istDay(), minutes: 0, description: 'x' })).status).toBe(400);
    expect((await as(lawyer).post('/time-entries', { caseId, workDate: '2026-02-30', minutes: 10, description: 'x' })).status).toBe(400);
  });

  it('members see only their own time; billing readers see the firm\'s, valued at the default rate', async () => {
    await logTime(other, (await createCase(owner, await createClient(owner), { leadLawyerId: other.lawyerProfileId })).id, 60);
    const mine = await as(lawyer).get('/time-entries');
    expect(mine.status).toBe(200);
    expect(mine.body.data.every((t: { user: { id: string } }) => t.user.id === lawyer.userId)).toBe(true);
    expect((await as(lawyer).get(`/time-entries?userId=${other.userId}`)).status).toBe(403);

    expect((await as(owner).put('/billing/settings', { defaultHourlyRate: '3000' })).status).toBe(200);
    const all = await as(owner).get('/time-entries?limit=100');
    expect(all.body.data.some((t: { user: { id: string } }) => t.user.id === other.userId)).toBe(true);
    const lawyers = await as(owner).get(`/time-entries?userId=${lawyer.userId}`);
    expect(lawyers.body.data[0]).toMatchObject({ effectiveRate: '3000.00', amount: '4500.00' });
    expect(lawyers.body.meta.totals).toMatchObject({ minutes: 90, billableMinutes: 90, billableAmount: '4500.00', unbilledAmount: '4500.00' });
  });

  it('only the author (or a billing manager) edits; others get 404 or 403', async () => {
    const t = await logTime(lawyer, caseId, 45);
    expect((await as(other).patch(`/time-entries/${t.id}`, { minutes: 50 })).status).toBe(404);
    expect((await as(accountant).patch(`/time-entries/${t.id}`, { minutes: 50 })).status).toBe(200); // billing manager
    const edited = await as(lawyer).patch(`/time-entries/${t.id}`, { minutes: 60, description: 'Revised' });
    expect(edited.status).toBe(200);
    expect(edited.body.data).toMatchObject({ minutes: 60, description: 'Revised' });
    expect((await as(lawyer).delete(`/time-entries/${t.id}`)).status).toBe(200);
    expect((await as(lawyer).get(`/time-entries/${t.id}`)).status).toBe(404);
  });

  it('expenses are recorded with totals; the accountant cannot log time', async () => {
    await logExpense(lawyer, caseId, '1250.50');
    const list = await as(lawyer).get(`/expenses?caseId=${caseId}`);
    expect(list.status).toBe(200);
    expect(list.body.meta.totals.amount).toBe('1250.50');
    expect((await as(lawyer).post('/expenses', { caseId, incurredOn: istDay(), category: 'TRAVEL', description: 'x', amount: '-5' })).status).toBe(400);
    expect((await as(lawyer).post('/expenses', { caseId, incurredOn: istDay(), category: 'TRAVEL', description: 'x', amount: '10.555' })).status).toBe(400);
    expect((await as(accountant).post('/time-entries', { caseId, workDate: istDay(), minutes: 10, description: 'x' })).status).toBe(403);
  });
});

describe('invoices, GST and payments', () => {
  let owner: Session;
  let lawyer: Session;
  let foreign: Session;
  let clientId: string;
  let caseId: string;

  beforeAll(async () => {
    owner = await ownerAsLawyer(await registerFirm('BillFirm'));
    lawyer = await addMember(owner, 'LAWYER', { lawyer: true });
    foreign = await registerFirm('ForeignFirm');
    clientId = await corporateClient(owner);
    caseId = (await createCase(owner, clientId, { leadLawyerId: lawyer.lawyerProfileId })).id;
    const s = await as(owner).put('/billing/settings', { defaultHourlyRate: '4000', defaultGstRate: 18, invoicePrefix: 'lf', paymentTermsDays: 30, sacCode: '998212' });
    expect(s.status, JSON.stringify(s.body)).toBe(200);
    expect(s.body.data).toMatchObject({ invoicePrefix: 'LF', defaultHourlyRate: '4000.00', defaultGstRate: 18 });
  });

  it('settings: a GST-registered firm needs a valid GSTIN; members without billing:manage cannot change them', async () => {
    expect((await as(owner).put('/billing/settings', { gstRegistered: true })).status).toBe(422);
    expect((await as(owner).put('/billing/settings', { gstin: 'NOT-A-GSTIN' })).status).toBe(400);
    expect((await as(owner).put('/billing/settings', { invoicePrefix: 'TOOLONG' })).status).toBe(400);
    expect((await as(lawyer).put('/billing/settings', { paymentTermsDays: 5 })).status).toBe(403);
    expect((await as(lawyer).get('/invoices')).status).toBe(403);
  });

  it('drafts from unbilled work, freezes the billed time, and issues consecutive numbers in the financial year', async () => {
    const t = await logTime(lawyer, caseId, 90); // 1.5 h × ₹4,000 = ₹6,000
    await logExpense(lawyer, caseId, '500.00');
    const draft = await as(owner).post('/invoices', { clientId, caseId, includeUnbilled: true });
    expect(draft.status, JSON.stringify(draft.body)).toBe(201);
    const inv = draft.body.data;
    expect(inv).toMatchObject({ status: 'DRAFT', number: null, taxMode: 'REVERSE_CHARGE', suggestedTaxMode: 'REVERSE_CHARGE', clientGstin: CLIENT_GSTIN_MH });
    expect(inv.lines.map((l: { kind: string; amount: string; taxable: boolean }) => [l.kind, l.amount, l.taxable])).toEqual([
      ['TIME', '6000.00', true],
      ['EXPENSE', '500.00', false],
    ]);
    // Reverse charge: tax shown, not added. Disbursements are not taxed.
    expect(inv).toMatchObject({ subtotal: '6500.00', reverseChargeTax: '1080.00', total: '6500.00' });

    // The time is now on a draft: its author cannot edit it.
    const frozen = await as(lawyer).patch(`/time-entries/${t.id}`, { minutes: 100 });
    expect(frozen.status).toBe(422);
    expect((await as(lawyer).get(`/time-entries/${t.id}`)).body.data).toMatchObject({ canEdit: false, invoice: { id: inv.id, status: 'DRAFT' } });

    // Forward-charge GST needs the firm's GSTIN.
    expect((await as(owner).patch(`/invoices/${inv.id}`, { taxMode: 'INTRA_STATE' })).status).toBe(200);
    expect((await as(owner).post(`/invoices/${inv.id}/issue`, {})).status).toBe(422);
    expect((await as(owner).put('/billing/settings', { gstRegistered: true, gstin: FIRM_GSTIN.toLowerCase() })).status).toBe(200);
    // Both GSTINs are from Maharashtra: IGST is refused.
    expect((await as(owner).patch(`/invoices/${inv.id}`, { taxMode: 'INTER_STATE' })).status).toBe(200);
    const wrong = await as(owner).post(`/invoices/${inv.id}/issue`, {});
    expect(wrong.status).toBe(422);
    expect(wrong.body.error.message).toMatch(/intra-state/);
    const intra = await as(owner).patch(`/invoices/${inv.id}`, { taxMode: 'INTRA_STATE' });
    expect(intra.body.data).toMatchObject({ cgst: '540.00', sgst: '540.00', igst: '0.00', total: '7580.00' });

    const issued = await as(owner).post(`/invoices/${inv.id}/issue`, { issueDate: istDay() });
    expect(issued.status, JSON.stringify(issued.body)).toBe(200);
    expect(issued.body.data).toMatchObject({ status: 'ISSUED', number: `LF/${FY}/0001`, issueDate: istDay(), dueDate: istDay(30), balance: '7580.00' });
    expect(issued.body.data.seller).toMatchObject({ gstin: FIRM_GSTIN, gstRegistered: true, sacCode: '998212' });

    // Issued = frozen: no edits, no lines, no new items, no re-issue.
    expect((await as(owner).patch(`/invoices/${inv.id}`, { notes: 'changed' })).status).toBe(422);
    expect((await as(owner).post(`/invoices/${inv.id}/lines`, { kind: 'FEE', description: 'Extra', unitPrice: '1' })).status).toBe(422);
    expect((await as(owner).post(`/invoices/${inv.id}/issue`, {})).status).toBe(422);
    expect((await as(owner).delete(`/time-entries/${t.id}`)).status).toBe(422);

    // A second invoice takes the next number.
    const second = await as(owner).post('/invoices', { clientId, caseId });
    await as(owner).post(`/invoices/${second.body.data.id}/lines`, { kind: 'FEE', description: 'Appearance fee', quantity: '2', unitPrice: '15000' });
    const n2 = await as(owner).post(`/invoices/${second.body.data.id}/issue`, {});
    expect(n2.body.data.number).toBe(`LF/${FY}/0002`);
  });

  it('payments: part, full, over-payment refused, void restores the balance, a paid invoice cannot be cancelled', async () => {
    const d = await as(owner).post('/invoices', { clientId, caseId, taxMode: 'NONE' });
    const id = d.body.data.id;
    await as(owner).post(`/invoices/${id}/lines`, { kind: 'FEE', description: 'Drafting of plaint', unitPrice: '10000' });
    expect((await as(owner).post(`/invoices/${id}/payments`, { amount: '1', method: 'UPI', receivedOn: istDay() })).status).toBe(422); // still a draft
    await as(owner).post(`/invoices/${id}/issue`, {});

    const p1 = await as(owner).post(`/invoices/${id}/payments`, { amount: '4000', method: 'UPI', reference: 'UTR123', receivedOn: istDay() });
    expect(p1.status, JSON.stringify(p1.body)).toBe(201);
    expect(p1.body.data).toMatchObject({ status: 'PARTIALLY_PAID', amountPaid: '4000.00', balance: '6000.00' });
    expect(p1.body.data.payments[0].receiptNumber).toMatch(new RegExp(`^RCPT/${FY}/\\d{4}$`));
    expect((await as(owner).post(`/invoices/${id}/payments`, { amount: '6000.01', method: 'CASH', receivedOn: istDay() })).status).toBe(422);
    const p2 = await as(owner).post(`/invoices/${id}/payments`, { amount: '6000', method: 'BANK_TRANSFER', receivedOn: istDay() });
    expect(p2.body.data).toMatchObject({ status: 'PAID', balance: '0.00' });
    expect((await as(owner).post(`/invoices/${id}/payments`, { amount: '1', method: 'CASH', receivedOn: istDay() })).status).toBe(422);
    expect((await as(owner).post(`/invoices/${id}/cancel`, { reason: 'Wrong client' })).status).toBe(422);

    const payId = p2.body.data.payments[1].id;
    const voided = await as(owner).post(`/payments/${payId}/void`, { reason: 'Cheque bounced' });
    expect(voided.body.data).toMatchObject({ status: 'PARTIALLY_PAID', amountPaid: '4000.00' });
    expect((await as(owner).post(`/payments/${payId}/void`, { reason: 'again' })).status).toBe(422);
    expect((await as(lawyer).post(`/payments/${payId}/void`, { reason: 'x' })).status).toBe(403);
  });

  it('cancelling an issued invoice releases its time for a new invoice; removing a draft line releases it too', async () => {
    const t = await logTime(lawyer, caseId, 30);
    const d = await as(owner).post('/invoices', { clientId, caseId, timeEntryIds: [t.id] });
    const id = d.body.data.id;
    // The same entry cannot go on a second draft.
    expect((await as(owner).post('/invoices', { clientId, caseId, timeEntryIds: [t.id] })).status).toBe(422);
    await as(owner).post(`/invoices/${id}/issue`, {});
    const cancelled = await as(owner).post(`/invoices/${id}/cancel`, { reason: 'Rate agreed was different' });
    expect(cancelled.body.data).toMatchObject({ status: 'CANCELLED', cancelReason: 'Rate agreed was different' });
    expect((await as(lawyer).get(`/time-entries/${t.id}`)).body.data.invoice).toBeNull();

    const again = await as(owner).post('/invoices', { clientId, caseId, timeEntryIds: [t.id] });
    expect(again.status).toBe(201);
    const line = again.body.data.lines[0];
    const removed = await as(owner).delete(`/invoices/${again.body.data.id}/lines/${line.id}`);
    expect(removed.body.data.lines).toHaveLength(0);
    expect((await as(lawyer).get(`/time-entries/${t.id}`)).body.data).toMatchObject({ invoice: null, canEdit: true });
    // Kept for the record: it appeared on a cancelled invoice.
    expect((await as(lawyer).delete(`/time-entries/${t.id}`)).status).toBe(422);
    // Discarding a draft releases its items.
    const d3 = await as(owner).post('/invoices', { clientId, caseId, timeEntryIds: [t.id] });
    const discarded = await as(owner).post(`/invoices/${d3.body.data.id}/cancel`, { reason: 'Not needed' });
    expect(discarded.body.data).toMatchObject({ status: 'CANCELLED', number: null, lines: [] });
    expect((await as(lawyer).get(`/time-entries/${t.id}`)).body.data.invoice).toBeNull();
  });

  it('is invisible to other firms, and a foreign client, matter or time entry cannot be billed', async () => {
    const list = await as(owner).get('/invoices');
    const id = list.body.data[0].id;
    expect((await as(foreign).get(`/invoices/${id}`)).status).toBe(404);
    expect((await as(foreign).post(`/invoices/${id}/payments`, { amount: '1', method: 'UPI', receivedOn: istDay() })).status).toBe(404);
    expect((await as(foreign).post('/invoices', { clientId })).status).toBe(404);
    const fClient = await createClient(foreign);
    const t = await logTime(lawyer, caseId, 15);
    expect((await as(foreign).post('/invoices', { clientId: fClient, timeEntryIds: [t.id] })).status).toBe(422);
    expect((await as(owner).post('/invoices', { clientId, caseId: (await createCase(owner, await createClient(owner))).id })).status).toBe(422);
    expect((await as(foreign).get(`/billing/clients/${clientId}/statement`)).status).toBe(404);
  });

  it('picks IGST for a client in another state and refuses CGST+SGST there', async () => {
    const ka = await corporateClient(owner, CLIENT_GSTIN_KA);
    const d = await as(owner).post('/invoices', { clientId: ka, taxMode: 'INTRA_STATE' });
    await as(owner).post(`/invoices/${d.body.data.id}/lines`, { kind: 'FEE', description: 'Opinion', unitPrice: '20000' });
    expect((await as(owner).post(`/invoices/${d.body.data.id}/issue`, {})).status).toBe(422);
    await as(owner).patch(`/invoices/${d.body.data.id}`, { taxMode: 'INTER_STATE' });
    const ok = await as(owner).post(`/invoices/${d.body.data.id}/issue`, {});
    expect(ok.body.data).toMatchObject({ status: 'ISSUED', igst: '3600.00', total: '23600.00' });
  });

  it('two invoices issued at the same moment get different consecutive numbers; racing payments never overpay', async () => {
    const ids: string[] = [];
    for (let k = 0; k < 2; k++) {
      const d = await as(owner).post('/invoices', { clientId, taxMode: 'NONE' });
      await as(owner).post(`/invoices/${d.body.data.id}/lines`, { kind: 'FEE', description: `Fee ${k}`, unitPrice: '1000' });
      ids.push(d.body.data.id);
    }
    const res = await Promise.all(ids.map((id) => as(owner).post(`/invoices/${id}/issue`, {})));
    expect(res.map((r) => r.status)).toEqual([200, 200]);
    const nums = res.map((r) => Number(String(r.body.data.number).split('/')[2])).sort((a, b) => a - b);
    expect(nums[1]! - nums[0]!).toBe(1);

    const pays = await Promise.all([700, 700].map((a) => as(owner).post(`/invoices/${ids[0]}/payments`, { amount: String(a), method: 'UPI', receivedOn: istDay() })));
    expect(pays.map((r) => r.status).sort()).toEqual([201, 422]);
  });

  it('summary, client statement and CSV export (formula cells neutralised)', async () => {
    const sum = await as(owner).get('/billing/summary');
    expect(sum.status).toBe(200);
    expect(sum.body.data.financialYear).toBe(FY);
    expect(Number(sum.body.data.outstanding)).toBeGreaterThan(0);
    expect(sum.body.data.monthlyCollections).toHaveLength(12);
    expect(Number(sum.body.data.collectedThisYear)).toBeGreaterThan(0);

    const st = await as(owner).get(`/billing/clients/${clientId}/statement`);
    expect(st.status).toBe(200);
    const last = st.body.data.lines.at(-1);
    expect(last.balance).toBe(st.body.data.balance);
    expect(Number(st.body.data.invoiced) - Number(st.body.data.received)).toBeCloseTo(Number(st.body.data.balance), 2);

    const evil = await as(owner).post('/clients', { clientType: 'INDIVIDUAL', name: `=HYPERLINK("http://evil.test") ${uid()}`, consentRecorded: true });
    const d = await as(owner).post('/invoices', { clientId: evil.body.data.id, taxMode: 'NONE' });
    expect(d.status).toBe(201);
    const csv = await as(owner).get('/invoices/export');
    expect(csv.status).toBe(200);
    expect(csv.headers['content-type']).toMatch(/text\/csv/);
    expect(csv.text).toContain('Invoice number,Status');
    expect(csv.text).toContain(`"'=HYPERLINK(""http://evil.test"")`);
    expect((await as(lawyer).get('/invoices/export')).status).toBe(403);
  });
});

describe('billing database guards (below the API)', () => {
  const app = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL }); // runtime role lexflow_app
  let owner: Session;
  let issuedId: string;
  let draftId: string;
  afterAll(() => app.$disconnect());

  beforeAll(async () => {
    owner = await registerFirm('GuardFirm');
    const clientId = await createClient(owner);
    const mk = async () => {
      const d = await as(owner).post('/invoices', { clientId, taxMode: 'NONE' });
      await as(owner).post(`/invoices/${d.body.data.id}/lines`, { kind: 'FEE', description: 'Fee', unitPrice: '5000' });
      return d.body.data.id as string;
    };
    issuedId = await mk();
    expect((await as(owner).post(`/invoices/${issuedId}/issue`, {})).status).toBe(200);
    draftId = await mk();
  });

  const asTenant = <T>(fn: (tx: Parameters<Parameters<typeof app.$transaction>[0]>[0]) => Promise<T>) =>
    app.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.tenant_id', ${owner.organizationId}, true)`;
      return fn(tx);
    });

  it('an issued invoice cannot be rewritten, marked paid without payments, or deleted', async () => {
    await expect(asTenant((tx) => tx.$executeRaw`UPDATE invoices SET total = 1, subtotal = 1 WHERE id = ${issuedId}::uuid`)).rejects.toThrow(/issued/);
    await expect(asTenant((tx) => tx.$executeRaw`UPDATE invoices SET status = 'PAID', "amountPaid" = total WHERE id = ${issuedId}::uuid`)).rejects.toThrow(/recorded payments/);
    await expect(asTenant((tx) => tx.$executeRaw`DELETE FROM invoices WHERE id = ${issuedId}::uuid`)).rejects.toThrow(/permission denied/i);
    await expect(asTenant((tx) => tx.$executeRaw`DELETE FROM invoice_lines WHERE "invoiceId" = ${issuedId}::uuid`)).rejects.toThrow(/draft/);
  });

  it('an invoice cannot be created already issued, and a draft cannot skip to paid', async () => {
    await expect(
      asTenant(
        (tx) => tx.$executeRaw`INSERT INTO invoices (id, "organizationId", "clientId", status, number, "issueDate", "issuedAt", "issuedById", total, subtotal, "createdById", "updatedAt")
          SELECT gen_random_uuid(), "organizationId", "clientId", 'ISSUED', 'X/1', current_date, now(), "createdById", 1, 1, "createdById", now() FROM invoices WHERE id = ${draftId}::uuid`,
      ),
    ).rejects.toThrow(/starts as an unnumbered, unpaid draft/);
    await expect(asTenant((tx) => tx.$executeRaw`UPDATE invoices SET status = 'PAID', "amountPaid" = total WHERE id = ${draftId}::uuid`)).rejects.toThrow();
  });

  it('a payment cannot be edited after it is recorded', async () => {
    const pay = await as(owner).post(`/invoices/${issuedId}/payments`, { amount: '100', method: 'CASH', receivedOn: istDay() });
    const payId = pay.body.data.payments[0].id;
    await expect(asTenant((tx) => tx.$executeRaw`UPDATE payments SET amount = 1 WHERE id = ${payId}::uuid`)).rejects.toThrow(/cannot change/);
    await expect(asTenant((tx) => tx.$executeRaw`DELETE FROM payments WHERE id = ${payId}::uuid`)).rejects.toThrow(/permission denied/i);
  });

  it('without a tenant context the runtime role sees no billing rows', async () => {
    expect(await app.invoice.count()).toBe(0);
    expect(await app.payment.count()).toBe(0);
    expect(await app.timeEntry.count()).toBe(0);
  });
});
