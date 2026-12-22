import { beforeAll, describe, expect, it } from 'vitest';
import { addMember, as, createCase, createClient, ownerAsLawyer, registerFirm, tinyPdf, type Session } from './helpers';

/**
 * Matter-level confidentiality for data that hangs off a matter indirectly (security review P1):
 * client-only documents (KYC, identity proofs) and work handed to someone through a task.
 */
describe('matter-level access for client documents and task assignment', () => {
  let owner: Session;
  let lawyer: Session; // LAWYER: assigned matters only
  let senior: Session; // SENIOR_ADVOCATE: cases:read_all
  let ownClient: string; // a client of a matter the lawyer is on
  let otherClient: string; // a client the lawyer has no matter for
  let ownCase: string;
  let otherCase: string;

  const uploadClientDoc = async (clientId: string, title: string) => {
    const res = await as(owner).upload('/documents', { clientId, category: 'OTHER', title }, { name: 'kyc.pdf', content: tinyPdf(), type: 'application/pdf' });
    expect(res.status).toBe(201);
    return res.body.data.id as string;
  };

  beforeAll(async () => {
    owner = await ownerAsLawyer(await registerFirm('MatterAccess'));
    [lawyer, senior] = await Promise.all([addMember(owner, 'LAWYER', { lawyer: true }), addMember(owner, 'SENIOR_ADVOCATE', { lawyer: true })]);
    ownClient = await createClient(owner, 'Assigned Client');
    otherClient = await createClient(owner, 'Unrelated Client');
    ownCase = (await createCase(owner, ownClient, { leadLawyerId: lawyer.lawyerProfileId })).id;
    otherCase = (await createCase(owner, otherClient)).id;
  });

  it("an assigned-only advocate sees client documents only for clients of their own matters", async () => {
    const mine = await uploadClientDoc(ownClient, 'Aadhaar copy (synthetic)');
    const theirs = await uploadClientDoc(otherClient, 'Passport copy (synthetic)');

    expect((await as(lawyer).get(`/documents/${mine}`)).status).toBe(200);
    expect((await as(lawyer).get(`/documents/${theirs}`)).status).toBe(404);
    expect((await as(lawyer).get(`/documents/${theirs}/download`)).status).toBe(404);
    const list = await as(lawyer).get(`/documents?clientId=${otherClient}`);
    expect(list.status).toBe(200);
    expect(list.body.data.map((d: { id: string }) => d.id)).not.toContain(theirs);
    const search = await as(lawyer).get('/search?q=Passport');
    expect(JSON.stringify(search.body)).not.toContain(theirs);

    // Firm-wide readers keep full access.
    expect((await as(senior).get(`/documents/${theirs}`)).status).toBe(200);
  });

  it('a case-linked task cannot be assigned to someone who cannot open the case', async () => {
    const refused = await as(owner).post('/tasks', { title: 'Collect vakalatnama', caseId: otherCase, assigneeId: lawyer.userId });
    expect(refused.status).toBe(422);
    const allowed = await as(owner).post('/tasks', { title: 'Collect vakalatnama', caseId: ownCase, assigneeId: lawyer.userId });
    expect(allowed.status).toBe(201);
    // Re-pointing an existing task at a restricted matter is refused too.
    const moved = await as(owner).patch(`/tasks/${allowed.body.data.id}`, { caseId: otherCase });
    expect(moved.status).toBe(422);
    // A firm-wide reader can take it.
    expect((await as(owner).post('/tasks', { title: 'Brief', caseId: otherCase, assigneeId: senior.userId })).status).toBe(201);
  });

  it('a closed matter gets no new hearing dates from an outcome (re-open first)', async () => {
    const c = (await createCase(owner, ownClient)).id;
    const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
    const h = await as(owner).post('/hearings', { caseId: c, startAt: day(-1), hearingType: 'MENTION' });
    expect(h.status).toBe(201);
    const hearingId = h.body.data.hearing.id;
    // Close without cancelling the (past, still SCHEDULED) hearing.
    expect((await as(owner).post(`/cases/${c}/status`, { status: 'CLOSED', outcome: 'SETTLED' })).status).toBe(200);
    const withDate = await as(owner).post(`/hearings/${hearingId}/outcome`, {
      status: 'ADJOURNED',
      adjournmentReason: 'Counsel unwell',
      nextHearingAt: day(14),
    });
    expect(withDate.status).toBe(422);
    const hearings = await as(owner).get(`/hearings?caseId=${c}`);
    expect(hearings.body.data).toHaveLength(1); // no follow-up was created
    // Recording what happened, without a new date, is still allowed.
    const plain = await as(owner).post(`/hearings/${hearingId}/outcome`, { status: 'COMPLETED', outcomeSummary: 'Matter settled in court' });
    expect(plain.status).toBe(200);
  });

  it('an assigned-only advocate cannot file a client document for a client of someone else\'s matter', async () => {
    const upload = (clientId: string) =>
      as(lawyer).upload('/documents', { clientId, category: 'OTHER', title: 'KYC (synthetic)' }, { name: 'kyc.pdf', content: tinyPdf(), type: 'application/pdf' });
    expect((await upload(otherClient)).status).toBe(404);
    expect((await upload(ownClient)).status).toBe(201);
  });

  it('editing a task without changing its case is not blocked by the access check', async () => {
    const c = (await createCase(owner, ownClient)).id;
    const assign = await as(owner).post(`/cases/${c}/lawyers`, { lawyerId: lawyer.lawyerProfileId, assignmentRole: 'ASSISTING' });
    expect(assign.status).toBe(201);
    const task = await as(owner).post('/tasks', { title: 'Draft rejoinder', caseId: c, assigneeId: lawyer.userId });
    expect(task.status).toBe(201);
    expect((await as(owner).delete(`/cases/${c}/lawyers/${assign.body.data.id}`)).status).toBe(200);
    // The edit form always resends caseId; a same-case edit must still save.
    const edit = await as(owner).patch(`/tasks/${task.body.data.id}`, { title: 'Draft rejoinder (revised)', caseId: c });
    expect(edit.status, JSON.stringify(edit.body)).toBe(200);
  });

  it('a follow-up hearing neither keeps nor notifies an advocate who has left the matter', async () => {
    const leaver = await addMember(owner, 'LAWYER', { lawyer: true });
    const c = (await createCase(owner, ownClient)).id;
    const assign = await as(owner).post(`/cases/${c}/lawyers`, { lawyerId: leaver.lawyerProfileId, assignmentRole: 'ASSISTING' });
    expect(assign.status).toBe(201);
    const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
    const h = await as(owner).post('/hearings', { caseId: c, startAt: day(-1), hearingType: 'MENTION', assignedLawyerId: leaver.lawyerProfileId });
    expect(h.status, JSON.stringify(h.body)).toBe(201);
    expect((await as(owner).delete(`/cases/${c}/lawyers/${assign.body.data.id}`)).status).toBe(200);

    const out = await as(owner).post(`/hearings/${h.body.data.hearing.id}/outcome`, {
      status: 'ADJOURNED',
      adjournmentReason: 'Bench not sitting',
      nextHearingAt: day(21),
    });
    expect(out.status, JSON.stringify(out.body)).toBe(200);
    expect(out.body.data.followUp).toMatchObject({ assignedLawyer: null });
    const inbox = await as(leaver).get('/notifications');
    expect(JSON.stringify(inbox.body)).not.toContain(out.body.data.followUp.id);
  });
});
