import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { as, createCase, createClient, globalCourtroom, ownerAsLawyer, registerFirm, tinyPdf, type Session } from './helpers';

/**
 * Firm A owns a complete matter (client, case, party, hearing, document, task, note). Firm B — a
 * fully privileged ORG_OWNER of a different firm — tries every way of reaching it by ID. All
 * attempts must be indistinguishable from "does not exist" (404) and listings must not leak.
 */
describe('tenant isolation (Firm B attacking Firm A)', () => {
  let A: Session;
  let B: Session;
  const a = {} as Record<'client' | 'case' | 'party' | 'hearing' | 'document' | 'task' | 'note' | 'contact', string>;

  beforeAll(async () => {
    A = await ownerAsLawyer(await registerFirm('Alpha'));
    B = await ownerAsLawyer(await registerFirm('Bravo'));
    a.client = await createClient(A, 'Alpha Secret Client');
    a.case = (await createCase(A, a.client, { title: 'Alpha confidential matter' })).id;
    const party = await as(A).post(`/cases/${a.case}/parties`, { partyRole: 'RESPONDENT', name: 'Alpha Respondent' });
    a.party = party.body.data.id;
    const room = await globalCourtroom(A);
    const hearing = await as(A).post('/hearings', {
      caseId: a.case, startAt: new Date(Date.now() + 3 * 86400000).toISOString(), hearingType: 'FIRST_HEARING',
      ...room, courtroom2Id: undefined, assignedLawyerId: A.lawyerProfileId,
    });
    expect(hearing.status).toBe(201);
    a.hearing = hearing.body.data.hearing.id;
    const doc = await as(A).upload('/documents', { caseId: a.case, category: 'PLEADING', title: 'Alpha plaint' }, { name: 'plaint.pdf', content: tinyPdf(), type: 'application/pdf' });
    expect(doc.status).toBe(201);
    a.document = doc.body.data.id;
    a.task = (await as(A).post('/tasks', { title: 'Alpha internal task', caseId: a.case })).body.data.id;
    a.note = (await as(A).post(`/cases/${a.case}/notes`, { body: 'Alpha privileged strategy note' })).body.data.id;
    a.contact = (await as(A).post(`/clients/${a.client}/contacts`, { name: 'Alpha Contact' })).body.data.id;
  });

  it('cannot read any Firm A record by ID (404, not 403)', async () => {
    const urls = [
      `/clients/${a.client}`,
      `/cases/${a.case}`,
      `/cases/${a.case}/parties`,
      `/cases/${a.case}/events`,
      `/cases/${a.case}/notes`,
      `/hearings/${a.hearing}`,
      `/documents/${a.document}`,
      `/documents/${a.document}/download`,
      `/tasks/${a.task}`,
    ];
    for (const url of urls) {
      const res = await as(B).get(url);
      expect(res.status, `GET ${url}`).toBe(404);
    }
  });

  it('cannot modify or delete Firm A records', async () => {
    const attempts: [string, () => Promise<{ status: number }>][] = [
      ['PATCH client', () => as(B).patch(`/clients/${a.client}`, { name: 'Hijacked' })],
      ['archive client', () => as(B).post(`/clients/${a.client}/archive`)],
      ['PII reveal', () => as(B).post(`/clients/${a.client}/pii-reveal`)],
      ['PATCH case', () => as(B).patch(`/cases/${a.case}`, { title: 'Hijacked' })],
      ['status case', () => as(B).post(`/cases/${a.case}/status`, { status: 'CLOSED', outcome: 'DISMISSED' })],
      ['add party', () => as(B).post(`/cases/${a.case}/parties`, { partyRole: 'WITNESS', name: 'Spy' })],
      ['delete party', () => as(B).delete(`/cases/${a.case}/parties/${a.party}`)],
      ['assign self', () => as(B).post(`/cases/${a.case}/lawyers`, { lawyerId: B.lawyerProfileId })],
      ['add note', () => as(B).post(`/cases/${a.case}/notes`, { body: 'Injected' })],
      ['edit note', () => as(B).patch(`/notes/${a.note}`, { body: 'Injected' })],
      ['delete note', () => as(B).delete(`/notes/${a.note}`)],
      ['PATCH hearing', () => as(B).patch(`/hearings/${a.hearing}`, { purpose: 'Hijacked' })],
      ['cancel hearing', () => as(B).post(`/hearings/${a.hearing}/cancel`, { reason: 'Hijacked' })],
      ['PATCH document', () => as(B).patch(`/documents/${a.document}`, { title: 'Hijacked' })],
      ['delete document', () => as(B).delete(`/documents/${a.document}`)],
      ['PATCH task', () => as(B).patch(`/tasks/${a.task}`, { title: 'Hijacked' })],
      ['move task', () => as(B).post(`/tasks/${a.task}/move`, { status: 'DONE' })],
      ['comment task', () => as(B).post(`/tasks/${a.task}/comments`, { body: 'Injected' })],
      ['delete contact', () => as(B).delete(`/clients/${a.client}/contacts/${a.contact}`)],
    ];
    for (const [label, attempt] of attempts) {
      const res = await attempt();
      expect(res.status, label).toBe(404);
    }
    // Firm A's data is untouched.
    expect((await as(A).get(`/cases/${a.case}`)).body.data.title).toBe('Alpha confidential matter');
    expect((await as(A).get(`/documents/${a.document}`)).status).toBe(200);
  });

  it('cannot attach its own records to Firm A objects (cross-tenant references are rejected)', async () => {
    const bCase = (await createCase(B, await createClient(B))).id;
    expect((await as(B).post('/cases', { title: 'Steal client', primaryClientId: a.client, category: 'CIVIL', caseType: 'Suit' })).status).toBe(404);
    expect((await as(B).post('/hearings', { caseId: a.case, startAt: new Date(Date.now() + 86400000).toISOString(), hearingType: 'MENTION' })).status).toBe(404);
    expect((await as(B).post('/tasks', { title: 'Cross-tenant task', caseId: a.case })).status).toBe(404);
    expect((await as(B).post(`/tasks/${(await as(B).post('/tasks', { title: 'Mine' })).body.data.id}/dependencies`, { dependsOnTaskId: a.task })).status).toBe(404);
    const up = await as(B).upload('/documents', { caseId: a.case, category: 'OTHER' }, { name: 'x.pdf', content: tinyPdf(), type: 'application/pdf' });
    expect(up.status).toBe(404);
    // Firm A's advocate cannot be put on Firm B's case or hearing.
    expect((await as(B).post(`/cases/${bCase}/lawyers`, { lawyerId: A.lawyerProfileId })).status).toBe(404);
    expect(
      (await as(B).post('/hearings', { caseId: bCase, startAt: new Date(Date.now() + 86400000).toISOString(), hearingType: 'MENTION', assignedLawyerId: A.lawyerProfileId })).status,
    ).toBe(404);
  });

  it('ignores organizationId / ownership fields supplied in request bodies', async () => {
    const res = await as(B).post('/clients', { clientType: 'INDIVIDUAL', name: 'Body tamper test', organizationId: A.organizationId, createdById: A.userId });
    expect(res.status).toBe(201);
    expect((await as(B).get(`/clients/${res.body.data.id}`)).status).toBe(200);
    expect((await as(A).get(`/clients/${res.body.data.id}`)).status).toBe(404);
  });

  it('rejects switching into Firm A via the X-Organization-Id header (403)', async () => {
    const res = await as(B, A.organizationId).get('/clients');
    expect(res.status).toBe(403);
    expect((await as(B, A.organizationId).get(`/cases/${a.case}`)).status).toBe(403);
    expect((await as(B).post('/auth/switch-organization', { organizationId: A.organizationId })).status).toBe(404);
  });

  it('never lists, searches or counts Firm A data', async () => {
    const ids = (r: { body: { data: { id: string }[] } }) => r.body.data.map((x) => x.id);
    expect(ids(await as(B).get('/clients?limit=100'))).not.toContain(a.client);
    expect(ids(await as(B).get('/cases?limit=100'))).not.toContain(a.case);
    expect(ids(await as(B).get('/documents?limit=100'))).not.toContain(a.document);
    expect(ids(await as(B).get('/tasks?limit=100'))).not.toContain(a.task);
    expect(ids(await as(B).get('/hearings?limit=100'))).not.toContain(a.hearing);
    const search = await as(B).get('/search?q=Alpha');
    expect(search.status).toBe(200);
    for (const group of Object.values(search.body.data as Record<string, unknown[]>)) expect(group).toHaveLength(0);
    // Firm B's log holds only B's OWN refused attempts on that id (SEC-GAP-02), never Firm A's events.
    const audit = await as(B).get(`/audit-logs?resourceId=${a.case}&pageSize=100`);
    for (const row of audit.body.data as { action: string; actor: { id: string } | null }[]) {
      expect(row.action).toMatch(/^access\./);
      expect(row.actor?.id).toBe(B.userId);
    }
    const dash = await as(B).get('/dashboard');
    expect(dash.body.data.kpis.activeCases).toBe(1); // only Firm B's own matter from the previous test
  });

  it('random and malformed IDs are handled safely', async () => {
    expect((await as(A).get(`/cases/${randomUUID()}`)).status).toBe(404);
    const bad = await as(A).get('/cases/not-a-uuid');
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');
    expect((await as(A).get("/cases/1' OR '1'='1")).status).toBe(400);
  });
});
