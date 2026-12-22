import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { API, PASSWORD, addMember, app, as, createCase, createClient, ownerAsLawyer, registerFirm, tokenFromOutbox, uid, type Session } from './helpers';

/**
 * billing:read is a finance permission, not a licence to read every matter. A custom role with
 * billing:read but without cases:read_all sees invoices, time and expenses only on matters it is
 * assigned to (plus its own rows). Synthetic firms only.
 */

const istDay = (offsetDays = 0) => new Date(Date.now() + 330 * 60_000 + offsetDays * 86_400_000).toISOString().slice(0, 10);

async function customMember(owner: Session, permissions: string[], label: string): Promise<Session> {
  const role = await as(owner).post('/roles', { name: `${label} ${uid()}`, permissions });
  expect(role.status, JSON.stringify(role.body)).toBe(201);
  const email = `${label.toLowerCase().replace(/\s+/g, '.')}.${uid()}@member.test`;
  expect((await as(owner).post('/users/invite', { email, fullName: label, roleId: role.body.data.id })).status).toBe(201);
  const accepted = await request(app).post(`${API}/auth/accept-invite`).send({ token: tokenFromOutbox(email, '/invite/'), fullName: label, password: PASSWORD });
  expect(accepted.status).toBe(200);
  const session: Session = { token: accepted.body.data.accessToken, userId: accepted.body.data.user.id, email, organizationId: owner.organizationId, cookies: [], csrfToken: '' };
  const profile = await as(owner).post('/lawyers', { userId: session.userId });
  expect(profile.status).toBe(201);
  session.lawyerProfileId = profile.body.data.id;
  return session;
}

describe('billing access follows matter access', () => {
  let owner: Session;
  let lawyer: Session;
  let clerk: Session;
  let clientId: string;
  let mine: { id: string; caseRef: string };
  let restricted: { id: string; caseRef: string };
  let mineInvoice: string;
  let restrictedInvoice: string;
  let restrictedEntry: string;
  let restrictedExpense: string;

  beforeAll(async () => {
    owner = await ownerAsLawyer(await registerFirm('AccessBillFirm'));
    lawyer = await addMember(owner, 'LAWYER', { lawyer: true });
    clerk = await customMember(owner, ['org:read', 'clients:read', 'cases:read', 'time:write', 'billing:read', 'billing:manage'], 'Billing clerk');
    clientId = await createClient(owner, `Synthetic Access Client ${uid()}`);
    mine = await createCase(owner, clientId, { leadLawyerId: lawyer.lawyerProfileId });
    restricted = await createCase(owner, clientId, { leadLawyerId: lawyer.lawyerProfileId });
    expect((await as(owner).post(`/cases/${mine.id}/lawyers`, { lawyerId: clerk.lawyerProfileId, assignmentRole: 'ASSISTING' })).status).toBe(201);
    expect((await as(owner).put('/billing/settings', { defaultHourlyRate: '3000' })).status).toBe(200);

    const t1 = await as(lawyer).post('/time-entries', { caseId: mine.id, workDate: istDay(-1), minutes: 60, description: 'Drafted rejoinder' });
    const t2 = await as(lawyer).post('/time-entries', { caseId: restricted.id, workDate: istDay(-1), minutes: 90, description: 'Privileged strategy note' });
    const t3 = await as(lawyer).post('/time-entries', { caseId: restricted.id, workDate: istDay(-1), minutes: 30, description: 'Second privileged note' });
    const e1 = await as(lawyer).post('/expenses', { caseId: restricted.id, incurredOn: istDay(-1), category: 'COURT_FEE', description: 'Court fee', amount: '250' });
    for (const r of [t1, t2, t3, e1]) expect(r.status, JSON.stringify(r.body)).toBe(201);
    restrictedEntry = t3.body.data.id;
    restrictedExpense = e1.body.data.id;

    const a = await as(owner).post('/invoices', { clientId, caseId: mine.id, includeUnbilled: true });
    const b = await as(owner).post('/invoices', { clientId, caseId: restricted.id, timeEntryIds: [t2.body.data.id] });
    expect(a.status, JSON.stringify(a.body)).toBe(201);
    expect(b.status, JSON.stringify(b.body)).toBe(201);
    mineInvoice = a.body.data.id;
    restrictedInvoice = b.body.data.id;
  });

  it('lists and opens only invoices on matters the member is assigned to', async () => {
    const list = await as(clerk).get('/invoices');
    expect(list.status).toBe(200);
    const ids = list.body.data.map((i: { id: string }) => i.id);
    expect(ids).toContain(mineInvoice);
    expect(ids).not.toContain(restrictedInvoice);
    expect((await as(clerk).get(`/invoices/${restrictedInvoice}`)).status).toBe(404);
    expect((await as(clerk).get(`/invoices/${restrictedInvoice}/unbilled`)).status).toBe(404);
    expect((await as(clerk).patch(`/invoices/${restrictedInvoice}`, { notes: 'x' })).status).toBe(404);
    expect((await as(clerk).post(`/invoices/${restrictedInvoice}/cancel`, { reason: 'Testing access' })).status).toBe(404);
    // The owner (cases:read_all) sees both.
    const all = (await as(owner).get('/invoices')).body.data.map((i: { id: string }) => i.id);
    expect(all).toEqual(expect.arrayContaining([mineInvoice, restrictedInvoice]));
  });

  it('cannot bill work on a matter it cannot open, even onto a client-level draft', async () => {
    const draft = await as(clerk).post('/invoices', { clientId });
    expect(draft.status, JSON.stringify(draft.body)).toBe(201);
    expect((await as(clerk).get(`/invoices/${draft.body.data.id}/unbilled`)).body.data.time.map((t: { caseId: string }) => t.caseId)).not.toContain(restricted.id);
    const attach = await as(clerk).post(`/invoices/${draft.body.data.id}/items`, { timeEntryIds: [restrictedEntry], expenseIds: [restrictedExpense] });
    expect(attach.status).toBe(422);
  });

  it('sees colleagues’ time and expenses only on its matters', async () => {
    const time = await as(clerk).get('/time-entries');
    expect(time.status).toBe(200);
    expect(time.body.data.map((t: { case: { id: string } }) => t.case.id)).not.toContain(restricted.id);
    expect(JSON.stringify(time.body)).not.toContain('privileged');
    expect((await as(clerk).get(`/time-entries/${restrictedEntry}`)).status).toBe(404);
    expect((await as(clerk).patch(`/time-entries/${restrictedEntry}`, { billable: false })).status).toBe(404);
    const expenses = await as(clerk).get('/expenses');
    expect(expenses.body.data.map((e: { id: string }) => e.id)).not.toContain(restrictedExpense);
    // The owner still sees the firm's.
    expect((await as(owner).get(`/time-entries/${restrictedEntry}`)).status).toBe(200);
  });

  it('marks the client statement as partial and leaves restricted matters out of the CSV register', async () => {
    const st = await as(clerk).get(`/billing/clients/${clientId}/statement`);
    expect(st.status).toBe(200);
    expect(st.body.data.partial).toBe(true);
    expect((await as(owner).get(`/billing/clients/${clientId}/statement`)).body.data.partial).toBe(false);
    const csv = await as(clerk).get('/invoices/export');
    expect(csv.status).toBe(200);
    expect(csv.text).toContain(mine.caseRef);
    expect(csv.text).not.toContain(restricted.caseRef);
  });

  it('keeps bank account details out of the audit trail', async () => {
    const account = `A/c 000111${uid().replace(/\D/g, '')} IFSC SYNB0000001`;
    expect((await as(owner).put('/billing/settings', { bankDetails: account })).status).toBe(200);
    const audit = await as(owner).get('/audit-logs?action=billing.settings_update');
    expect(audit.status).toBe(200);
    expect(JSON.stringify(audit.body)).not.toContain(account);
    expect(audit.body.data[0].metadataJson).toMatchObject({ bankDetailsChanged: true });
    expect(audit.body.data[0].afterJson).toMatchObject({ bankDetails: '(set)' });
  });

  it('refuses a line bigger than an invoice can carry with a 422, not a server error', async () => {
    const tooMany = await as(owner).post(`/invoices/${mineInvoice}/lines`, { kind: 'FEE', description: 'Appearances', quantity: '100000', unitPrice: '10' });
    expect(tooMany.status).toBe(400);
    const huge = await as(owner).post(`/invoices/${mineInvoice}/lines`, { kind: 'FEE', description: 'Retainer', quantity: '99999.99', unitPrice: '999999999' });
    expect(huge.status, JSON.stringify(huge.body)).toBe(422);
  });
});
