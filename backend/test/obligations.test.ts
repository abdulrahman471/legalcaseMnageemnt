import { beforeAll, describe, expect, it } from 'vitest';
import { withTenant } from '../src/shared/db/prisma';
import { addMember, as, createCase, createClient, ownerAsLawyer, registerFirm, tinyPdf, type Session } from './helpers';

/** Obligations register (roadmap 53/54/55/57/60): court directions, registry objections and similar duties. */
describe('obligations register', () => {
  let owner: Session; // ORG_OWNER (all matters)
  let lawyer: Session; // LAWYER: assigned matters only
  let outsider: Session; // LAWYER not on the matter
  let other: Session; // another firm
  let caseId: string;
  let otherCaseId: string; // same firm, lawyer not assigned

  const past = '2024-01-10';
  const future = '2099-01-10';

  beforeAll(async () => {
    owner = await ownerAsLawyer(await registerFirm('Obligations'));
    [lawyer, outsider] = await Promise.all([addMember(owner, 'LAWYER', { lawyer: true }), addMember(owner, 'LAWYER', { lawyer: true })]);
    other = await registerFirm('ObligationsOther');
    const client = await createClient(owner, 'Synthetic Compliance Client');
    caseId = (await createCase(owner, client, { leadLawyerId: lawyer.lawyerProfileId })).id;
    otherCaseId = (await createCase(owner, client)).id;
  });

  it('records a court direction with an owner, lists it on the matter and in the register, and notifies the owner', async () => {
    const res = await as(owner).post(`/cases/${caseId}/obligations`, {
      kind: 'COURT_DIRECTION',
      title: 'File written statement within 30 days',
      reference: 'IA 12/2025',
      directedOn: '2025-01-05',
      dueDate: future,
      ownerId: lawyer.userId,
    });
    expect(res.status).toBe(201);
    const o = res.body.data;
    expect(o).toMatchObject({ kind: 'COURT_DIRECTION', status: 'OPEN', dueDate: future, directedOn: '2025-01-05', isOverdue: false, owner: { id: lawyer.userId } });

    expect((await as(lawyer).get(`/cases/${caseId}/obligations`)).body.data.map((x: { id: string }) => x.id)).toContain(o.id);
    const mine = await as(lawyer).get('/obligations?mine=true&open=true');
    expect(mine.status).toBe(200);
    expect(mine.body.data.map((x: { id: string }) => x.id)).toContain(o.id);
    const notes = await as(lawyer).get('/notifications');
    expect(JSON.stringify(notes.body.data)).toContain('Court direction assigned to you');
    const events = (await as(owner).get(`/cases/${caseId}/events`)).body.data as { eventType: string }[];
    expect(events.map((e) => e.eventType)).toContain('OBLIGATION_ADDED');
  });

  it('keeps obligations inside the firm and the matter team', async () => {
    const o = (await as(owner).post(`/cases/${otherCaseId}/obligations`, { kind: 'REGISTRY_OBJECTION', title: 'Index not paginated' })).body.data;
    // Another firm and a member without the matter: indistinguishable from "does not exist".
    expect((await as(other).get(`/cases/${otherCaseId}/obligations`)).status).toBe(404);
    expect((await as(other).patch(`/obligations/${o.id}`, { title: 'hijack' })).status).toBe(404);
    expect((await as(lawyer).get(`/cases/${otherCaseId}/obligations`)).status).toBe(404);
    expect((await as(lawyer).patch(`/obligations/${o.id}`, { status: 'IN_PROGRESS' })).status).toBe(404);
    const register = (await as(lawyer).get('/obligations?limit=100')).body.data.map((x: { id: string }) => x.id);
    expect(register).not.toContain(o.id);
    expect((await as(other).get('/obligations?limit=100')).body.data).toEqual([]);
    // The owner must be able to open the matter.
    const bad = await as(owner).post(`/cases/${caseId}/obligations`, { kind: 'FILING', title: 'Refile', ownerId: outsider.userId });
    expect(bad.status).toBe(422);
  });

  it('validates dates, hearings and evidence', async () => {
    expect((await as(owner).post(`/cases/${caseId}/obligations`, { kind: 'FILING', title: 'x', dueDate: '2025-02-30' })).status).toBe(400);
    expect((await as(owner).post(`/cases/${caseId}/obligations`, { kind: 'FILING', title: 'x', directedOn: '2025-03-01', dueDate: '2025-02-01' })).status).toBe(422);
    expect((await as(owner).post(`/cases/${caseId}/obligations`, { kind: 'FILING', title: 'x', organizationId: other.organizationId })).status).toBe(400);
    const o = (await as(owner).post(`/cases/${caseId}/obligations`, { kind: 'SERVICE_OF_PROCESS', title: 'Serve notice on respondent 2' })).body.data;
    // Evidence from another matter is refused.
    const foreignDoc = (await as(owner).upload('/documents', { caseId: otherCaseId, category: 'OTHER', title: 'Other matter' }, { name: 'a.pdf', content: tinyPdf(), type: 'application/pdf' })).body.data.id;
    const refused = await as(owner).patch(`/obligations/${o.id}`, { status: 'COMPLIED', evidenceDocumentId: foreignDoc });
    expect(refused.status).toBe(422);
  });

  it('complying needs a note or evidence; waiving needs a reason; the server stamps who and when; reopening clears it', async () => {
    const o = (await as(owner).post(`/cases/${caseId}/obligations`, { kind: 'REGISTRY_OBJECTION', title: 'Court fee deficit', ownerId: lawyer.userId })).body.data;
    expect((await as(lawyer).patch(`/obligations/${o.id}`, { status: 'COMPLIED' })).status).toBe(422);
    expect((await as(lawyer).patch(`/obligations/${o.id}`, { status: 'WAIVED' })).status).toBe(422);
    // Client-sent resolution fields are not accepted.
    expect((await as(lawyer).patch(`/obligations/${o.id}`, { status: 'COMPLIED', resolutionNote: 'Paid', resolvedById: owner.userId })).status).toBe(400);

    const proof = (await as(lawyer).upload('/documents', { caseId, category: 'OTHER', title: 'Fee receipt' }, { name: 'r.pdf', content: tinyPdf(), type: 'application/pdf' })).body.data.id;
    const done = await as(lawyer).patch(`/obligations/${o.id}`, { status: 'COMPLIED', evidenceDocumentId: proof });
    expect(done.status).toBe(200);
    expect(done.body.data).toMatchObject({ status: 'COMPLIED', resolvedBy: { id: lawyer.userId }, evidenceDocument: { id: proof } });
    expect(done.body.data.resolvedAt).toBeTruthy();

    const reopened = await as(owner).patch(`/obligations/${o.id}`, { status: 'OPEN' });
    expect(reopened.body.data).toMatchObject({ status: 'OPEN', resolvedAt: null, resolvedBy: null });
    const waived = await as(owner).patch(`/obligations/${o.id}`, { status: 'WAIVED', resolutionNote: 'Registry withdrew the objection' });
    expect(waived.body.data.status).toBe('WAIVED');
    const types = ((await as(owner).get(`/cases/${caseId}/events`)).body.data as { eventType: string }[]).map((e) => e.eventType);
    expect(types).toEqual(expect.arrayContaining(['OBLIGATION_RESOLVED', 'OBLIGATION_REOPENED']));
  });

  it('a private proof document is not named to members who may not open it; owners must be able to act', async () => {
    const o = (await as(owner).post(`/cases/${caseId}/obligations`, { kind: 'FILING', title: 'File vakalatnama', ownerId: lawyer.userId })).body.data;
    const secret = (
      await as(owner).upload('/documents', { caseId, category: 'OTHER', title: 'Privileged settlement memo', visibility: 'PRIVATE' }, { name: 'p.pdf', content: tinyPdf(), type: 'application/pdf' })
    ).body.data.id as string;
    expect((await as(owner).patch(`/obligations/${o.id}`, { status: 'COMPLIED', evidenceDocumentId: secret })).status).toBe(200);
    // The uploader sees it; an assigned LAWYER without read_private does not, anywhere.
    const own = (await as(owner).get(`/cases/${caseId}/obligations`)).body.data.find((x: { id: string }) => x.id === o.id);
    expect(own.evidenceDocument?.title).toBe('Privileged settlement memo');
    expect((await as(lawyer).get(`/documents/${secret}`)).status).toBe(404);
    for (const body of [(await as(lawyer).get(`/cases/${caseId}/obligations`)).body, (await as(lawyer).get('/obligations?limit=100')).body]) {
      expect(JSON.stringify(body)).not.toContain('Privileged settlement memo');
    }
    const seen = (await as(lawyer).get(`/cases/${caseId}/obligations`)).body.data.find((x: { id: string }) => x.id === o.id);
    expect(seen).toMatchObject({ evidenceDocument: null, evidenceRestricted: true });

    // An ACCOUNTANT can read every matter but cannot update one, so cannot own a duty.
    const accountant = await addMember(owner, 'ACCOUNTANT');
    expect((await as(owner).post(`/cases/${caseId}/obligations`, { kind: 'OTHER', title: 'x', ownerId: accountant.userId })).status).toBe(422);
  });

  it('overdue duties show in the register, the summary and Needs attention', async () => {
    const o = (await as(owner).post(`/cases/${caseId}/obligations`, { kind: 'COURT_DIRECTION', title: 'Deposit costs of Rs 2,000', dueDate: past })).body.data;
    expect(o.isOverdue).toBe(true);
    expect((await as(owner).get('/obligations?overdue=true&limit=100')).body.data.map((x: { id: string }) => x.id)).toContain(o.id);
    const summary = (await as(owner).get('/obligations/summary')).body.data;
    expect(summary.overdue).toBeGreaterThanOrEqual(1);
    expect(summary.open).toBeGreaterThanOrEqual(summary.overdue);
    const items = (await as(owner).get('/insights')).body.data.items as { code: string; severity: string; links: { label: string }[] }[];
    const item = items.find((i) => i.code === 'OBLIGATION_OVERDUE');
    expect(item?.severity).toBe('high');
    expect(item?.links.map((l) => l.label)).toContain('Deposit costs of Rs 2,000');
  });

  it('an archived matter is read-only, and the database never deletes an obligation or accepts an inconsistent one', async () => {
    const client = await createClient(owner, 'Synthetic Archive Client');
    const c = (await createCase(owner, client)).id;
    const o = (await as(owner).post(`/cases/${c}/obligations`, { kind: 'CERTIFIED_COPY', title: 'Collect certified copy of decree' })).body.data;
    expect((await as(owner).post(`/cases/${c}/status`, { status: 'CLOSED', outcome: 'DISMISSED' })).status).toBe(200);
    expect((await as(owner).post(`/cases/${c}/archive`)).status).toBe(200);
    expect((await as(owner).patch(`/obligations/${o.id}`, { title: 'changed' })).status).toBe(422);
    expect((await as(owner).post(`/cases/${c}/obligations`, { kind: 'OTHER', title: 'new' })).status).toBe(422);
    expect((await as(owner).get(`/cases/${c}/obligations`)).status).toBe(200);

    await expect(withTenant(owner.organizationId, (scope) => scope.db.obligation.deleteMany({ where: { id: o.id } }))).rejects.toThrow(/permission denied/);
    await expect(
      withTenant(owner.organizationId, (scope) => scope.db.obligation.update({ where: { id: o.id }, data: { status: 'COMPLIED', resolutionNote: 'Filed' } })),
    ).rejects.toThrow(/obligations_resolution_consistent/);
    await expect(
      withTenant(owner.organizationId, (scope) =>
        scope.db.obligation.update({ where: { id: o.id }, data: { status: 'WAIVED', resolvedAt: new Date(), resolvedById: owner.userId } }),
      ),
    ).rejects.toThrow(/obligations_waiver_has_reason/);
    await expect(
      withTenant(owner.organizationId, (scope) =>
        scope.db.obligation.update({ where: { id: o.id }, data: { status: 'COMPLIED', resolvedAt: new Date(), resolvedById: owner.userId } }),
      ),
    ).rejects.toThrow(/obligations_compliance_recorded/);
    await expect(
      withTenant(owner.organizationId, (scope) =>
        scope.db.obligation.update({ where: { id: o.id }, data: { directedOn: new Date('2026-03-10'), dueDate: new Date('2026-03-01') } }),
      ),
    ).rejects.toThrow(/obligations_due_after_order/);
  });
});
