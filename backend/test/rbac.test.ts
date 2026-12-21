import { beforeAll, describe, expect, it } from 'vitest';
import { addMember, as, createCase, createClient, ownerAsLawyer, registerFirm, roleId, tinyPdf, type Session } from './helpers';

describe('role-based access control', () => {
  let owner: Session;
  let lawyer: Session; // LAWYER: assigned matters only
  let senior: Session; // SENIOR_ADVOCATE: firm-wide + private documents
  let staff: Session; // GENERAL_STAFF: tasks only
  let accountant: Session;
  let admin: Session; // ORG_ADMIN: cannot author legal notes
  let associate: Session;
  let portal: Session; // CLIENT_PORTAL_USER: no internal permissions
  let clientId: string;
  let caseId: string;

  beforeAll(async () => {
    owner = await ownerAsLawyer(await registerFirm('Rbac'));
    [lawyer, senior, staff, accountant, admin, associate, portal] = await Promise.all([
      addMember(owner, 'LAWYER', { lawyer: true }),
      addMember(owner, 'SENIOR_ADVOCATE', { lawyer: true }),
      addMember(owner, 'GENERAL_STAFF'),
      addMember(owner, 'ACCOUNTANT'),
      addMember(owner, 'ORG_ADMIN'),
      addMember(owner, 'ASSOCIATE', { lawyer: true }),
      addMember(owner, 'CLIENT_PORTAL_USER'),
    ]);
    clientId = await createClient(owner);
    caseId = (await createCase(owner, clientId)).id; // led by the owner; nobody else assigned
  });

  it('general staff: tasks yes, clients/cases/documents no (403)', async () => {
    expect((await as(staff).get('/tasks')).status).toBe(200);
    expect((await as(staff).get('/clients')).status).toBe(403);
    expect((await as(staff).get('/cases')).status).toBe(403);
    expect((await as(staff).get('/documents')).status).toBe(403);
    expect((await as(staff).post('/clients', { clientType: 'INDIVIDUAL', name: 'Nope' })).status).toBe(403);
  });

  it('accountant: can see matters but not legal notes or documents', async () => {
    expect((await as(accountant).get(`/cases/${caseId}`)).status).toBe(200);
    expect((await as(accountant).get(`/cases/${caseId}/notes`)).status).toBe(403);
    expect((await as(accountant).get('/documents')).status).toBe(403);
  });

  it('client-portal users have no access to internal notes, cases or documents', async () => {
    await as(owner).post(`/cases/${caseId}/notes`, { body: 'Privileged internal strategy' });
    for (const url of [`/cases/${caseId}/notes`, `/cases/${caseId}`, '/cases', '/clients', '/documents', '/hearings', '/dashboard']) {
      expect((await as(portal).get(url)).status, url).toBe(403);
    }
  });

  it('assigned-only advocates see a matter only once assigned to it', async () => {
    expect((await as(lawyer).get(`/cases/${caseId}`)).status).toBe(404);
    const list = await as(lawyer).get('/cases');
    expect(list.body.data.map((c: { id: string }) => c.id)).not.toContain(caseId);
    expect((await as(lawyer).get(`/cases/${caseId}/notes`)).status).toBe(404);

    const assign = await as(owner).post(`/cases/${caseId}/lawyers`, { lawyerId: lawyer.lawyerProfileId, assignmentRole: 'ASSISTING' });
    expect(assign.status).toBe(201);
    expect((await as(lawyer).get(`/cases/${caseId}`)).status).toBe(200);

    await as(owner).delete(`/cases/${caseId}/lawyers/${assign.body.data.id}`);
    expect((await as(lawyer).get(`/cases/${caseId}`)).status).toBe(404);
  });

  it('associates cannot create clients or assign advocates', async () => {
    expect((await as(associate).post('/clients', { clientType: 'INDIVIDUAL', name: 'Nope' })).status).toBe(403);
    expect((await as(associate).post(`/cases/${caseId}/lawyers`, { lawyerId: associate.lawyerProfileId })).status).toBe(403);
  });

  it('org admins cannot author legal notes or edit role permissions', async () => {
    expect((await as(admin).post(`/cases/${caseId}/notes`, { body: 'Admin note' })).status).toBe(403);
    const lawyerRole = await roleId(owner, 'LAWYER');
    expect((await as(admin).put(`/roles/${lawyerRole}/permissions`, { permissions: ['cases:read'] })).status).toBe(403);
  });

  it('only owners can grant the owner role; the last owner cannot be demoted', async () => {
    const ownerRole = await roleId(owner, 'ORG_OWNER');
    const members = await as(owner).get('/users');
    const row = (userId: string) => members.body.data.find((m: { userId: string }) => m.userId === userId).membershipId as string;
    // An admin may manage members but may never mint a new owner.
    expect((await as(admin).patch(`/users/${row(lawyer.userId)}/role`, { roleId: ownerRole })).status).toBe(403);
    expect((await as(admin).patch(`/users/${row(owner.userId)}/role`, { roleId: await roleId(owner, 'LAWYER') })).status).toBe(403);
    // Nobody can change their own role (prevents self-escalation and self-lockout).
    const demote = await as(owner).patch(`/users/${row(owner.userId)}/role`, { roleId: await roleId(owner, 'LAWYER') });
    expect(demote.status).toBe(422);
  });

  it('private documents are visible only to the uploader and holders of documents:read_private', async () => {
    await as(owner).post(`/cases/${caseId}/lawyers`, { lawyerId: lawyer.lawyerProfileId, assignmentRole: 'ASSISTING' });
    const up = await as(owner).upload('/documents', { caseId, category: 'OTHER', title: 'Fee strategy', visibility: 'PRIVATE' }, { name: 'memo.pdf', content: tinyPdf(), type: 'application/pdf' });
    expect(up.status).toBe(201);
    const id = up.body.data.id;
    expect((await as(lawyer).get(`/documents/${id}`)).status).toBe(404);
    expect((await as(lawyer).get(`/documents/${id}/download`)).status).toBe(404);
    expect((await as(senior).get(`/documents/${id}`)).status).toBe(200);
    // Timeline does not reveal the private document's title.
    const events = await as(lawyer).get(`/cases/${caseId}/events`);
    expect(JSON.stringify(events.body)).not.toContain('Fee strategy');
  });

  it('publishing to the client requires documents:publish_client', async () => {
    const up = await as(associate).upload('/documents', { caseId, category: 'OTHER', visibility: 'CLIENT_VISIBLE' }, { name: 'x.pdf', content: tinyPdf(), type: 'application/pdf' });
    expect([403, 404]).toContain(up.status); // associate is not on the case (404) and lacks the permission (403)
    await as(owner).post(`/cases/${caseId}/lawyers`, { lawyerId: associate.lawyerProfileId, assignmentRole: 'ASSISTING' });
    const again = await as(associate).upload('/documents', { caseId, category: 'OTHER', visibility: 'CLIENT_VISIBLE' }, { name: 'x.pdf', content: tinyPdf(), type: 'application/pdf' });
    expect(again.status).toBe(403);
  });

  it('audit log is restricted to audit:read and records sensitive actions', async () => {
    expect((await as(lawyer).get('/audit-logs')).status).toBe(403);
    await as(owner).post(`/clients/${clientId}/pii-reveal`);
    const audit = await as(owner).get(`/audit-logs?resourceId=${clientId}`);
    expect(audit.status).toBe(200);
    expect(audit.body.data.map((e: { action: string }) => e.action)).toEqual(expect.arrayContaining(['client.create', 'client.pii_reveal']));
  });
});
