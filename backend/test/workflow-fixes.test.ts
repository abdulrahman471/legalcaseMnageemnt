import { beforeAll, describe, expect, it } from 'vitest';
import { addMember, as, createCase, createClient, ownerAsLawyer, registerFirm, tinyPdf, type Session } from './helpers';

/** Regression tests for the workflow defects in the completion report: TASK-ARCH, UNASSIGN-01, CASE-CLIENT. */
describe('workflow fixes', () => {
  let owner: Session; // ORG_OWNER with an advocate profile (cases:read_all)
  let lawyer: Session; // LAWYER: assigned matters only
  let associate: Session;
  let clientA: string;
  let clientB: string;

  beforeAll(async () => {
    owner = await ownerAsLawyer(await registerFirm('WorkflowFixes'));
    [lawyer, associate] = await Promise.all([addMember(owner, 'LAWYER', { lawyer: true }), addMember(owner, 'LAWYER', { lawyer: true })]);
    clientA = await createClient(owner, 'Synthetic Client A');
    clientB = await createClient(owner, 'Synthetic Client B');
  });

  it('TASK-ARCH: tasks on an archived matter are read-only; on a closed matter they stay editable', async () => {
    const c = await createCase(owner, clientA);
    const task = (await as(owner).post('/tasks', { title: 'Apply for certified copy', caseId: c.id })).body.data.id as string;
    const done = (await as(owner).post('/tasks', { title: 'Collect fee receipt', caseId: c.id })).body.data.id as string;

    expect((await as(owner).post(`/cases/${c.id}/status`, { status: 'CLOSED', outcome: 'DISMISSED' })).status).toBe(200);
    // Closed, not archived: post-closure work is allowed.
    expect((await as(owner).patch(`/tasks/${task}`, { title: 'Apply for certified copy of the order' })).status).toBe(200);

    expect((await as(owner).post(`/cases/${c.id}/archive`)).status).toBe(200);
    const edit = await as(owner).patch(`/tasks/${task}`, { title: 'Changed after archive' });
    expect(edit.status).toBe(422);
    expect(edit.body.error.message).toMatch(/archived case/);
    expect((await as(owner).post(`/tasks/${done}/move`, { status: 'DONE' })).status).toBe(422);
    expect((await as(owner).delete(`/tasks/${task}`)).status).toBe(422);
    expect((await as(owner).post(`/tasks/${task}/comments`, { body: 'note' })).status).toBe(422);
    expect((await as(owner).post('/tasks', { title: 'New work', caseId: c.id })).status).toBe(422);
    // Reading still works, and nothing changed.
    const read = await as(owner).get(`/tasks/${task}`);
    expect(read.status).toBe(200);
    expect(read.body.data.title).toBe('Apply for certified copy of the order');
  });

  it('UNASSIGN-01: the lead stays while others remain, and an assigned-only advocate cannot remove themselves', async () => {
    const c = await createCase(owner, clientA, { leadLawyerId: lawyer.lawyerProfileId });
    expect((await as(owner).post(`/cases/${c.id}/lawyers`, { lawyerId: associate.lawyerProfileId, assignmentRole: 'ASSISTING' })).status).toBe(201);
    const team = (await as(owner).get(`/cases/${c.id}/lawyers`)).body.data as { id: string; assignmentRole: string; lawyer: { id: string } }[];
    const lead = team.find((a) => a.assignmentRole === 'LEAD')!;
    const assisting = team.find((a) => a.lawyer.id === associate.lawyerProfileId)!;
    expect(lead.lawyer.id).toBe(lawyer.lawyerProfileId);

    const refused = await as(owner).delete(`/cases/${c.id}/lawyers/${lead.id}`);
    expect(refused.status).toBe(422);
    expect(refused.body.error.message).toMatch(/lead first/);

    // Removing an assisting advocate is fine; then the lead is the only one and may be removed by a firm-wide reader.
    expect((await as(owner).delete(`/cases/${c.id}/lawyers/${assisting.id}`)).status).toBe(200);

    // A LAWYER has no cases:assign. (No system role has cases:assign without cases:read_all; the
    // self-removal guard in unassignLawyer protects custom roles that do.)
    expect((await as(lawyer).delete(`/cases/${c.id}/lawyers/${lead.id}`)).status).toBe(403);
    expect((await as(lawyer).get(`/cases/${c.id}`)).status).toBe(200);

    expect((await as(owner).delete(`/cases/${c.id}/lawyers/${lead.id}`)).status).toBe(200);
  });

  it("CASE-CLIENT: a matter's documents follow a change of primary client; client-only documents stay", async () => {
    const c = await createCase(owner, clientA);
    const up = (data: Record<string, string>) =>
      as(owner).upload('/documents', { category: 'OTHER', ...data }, { name: 'synthetic.pdf', content: tinyPdf(), type: 'application/pdf' });
    const caseDoc = (await up({ caseId: c.id, title: 'Synthetic plaint' })).body.data.id as string;
    const kycDoc = (await up({ clientId: clientA, title: 'Synthetic KYC' })).body.data.id as string;

    expect((await as(owner).patch(`/cases/${c.id}`, { primaryClientId: clientB })).status).toBe(200);

    expect((await as(owner).get(`/documents/${caseDoc}`)).body.data.client?.id ?? (await as(owner).get(`/documents/${caseDoc}`)).body.data.clientId).toBe(clientB);
    const kyc = (await as(owner).get(`/documents/${kycDoc}`)).body.data;
    expect(kyc.client?.id ?? kyc.clientId).toBe(clientA);
    const forB = (await as(owner).get(`/documents?clientId=${clientB}`)).body.data.map((d: { id: string }) => d.id);
    expect(forB).toContain(caseDoc);

    // A new upload on the matter now matches the new client.
    expect((await up({ caseId: c.id, clientId: clientB, title: 'Synthetic reply' })).status).toBe(201);

    const events = (await as(owner).get(`/cases/${c.id}/events`)).body.data as { eventType: string; metadata?: { documentsMoved?: number } }[];
    const updated = events.find((e) => e.eventType === 'CASE_UPDATED');
    expect(updated).toBeTruthy();
  });
});
