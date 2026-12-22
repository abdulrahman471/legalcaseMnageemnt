import { describe, expect, it } from 'vitest';
import { addMember, as, createCase, createClient, ownerAsLawyer, registerFirm, type Session } from './helpers';

/** BL-R1-07 advocate handover (synthetic firms only). */

const inDays = (d: number, hour = 11) => {
  const t = new Date(Date.now() + d * 86400000);
  t.setUTCHours(hour - 5, 30, 0, 0);
  return t.toISOString();
};

interface Scenario {
  owner: Session;
  leaving: Session;
  target: Session;
  /** Case led by the leaving advocate. */
  ledCase: string;
  /** Case where the leaving advocate assists (lead is the owner). */
  assistedCase: string;
  /** Case led by the leaving advocate where the target already assists. */
  sharedCase: string;
  futureHearing: string;
  pastHearing: string;
  openTask: string;
  doneTask: string;
}

async function scenario(label: string): Promise<Scenario> {
  const owner = await ownerAsLawyer(await registerFirm(label));
  const leaving = await addMember(owner, 'LAWYER', { lawyer: true, label: 'leaving' });
  const target = await addMember(owner, 'LAWYER', { lawyer: true, label: 'target' });
  const client = await createClient(owner);

  const ledCase = (await createCase(owner, client, { leadLawyerId: leaving.lawyerProfileId })).id;
  const assistedCase = (await createCase(owner, client, { leadLawyerId: owner.lawyerProfileId })).id;
  expect((await as(owner).post(`/cases/${assistedCase}/lawyers`, { lawyerId: leaving.lawyerProfileId, assignmentRole: 'ASSISTING' })).status).toBe(201);
  const sharedCase = (await createCase(owner, client, { leadLawyerId: leaving.lawyerProfileId })).id;
  expect((await as(owner).post(`/cases/${sharedCase}/lawyers`, { lawyerId: target.lawyerProfileId, assignmentRole: 'ASSISTING' })).status).toBe(201);

  const future = await as(owner).post('/hearings', { caseId: ledCase, startAt: inDays(7), hearingType: 'MENTION', assignedLawyerId: leaving.lawyerProfileId });
  expect(future.status).toBe(201);
  const past = await as(owner).post('/hearings', { caseId: ledCase, startAt: inDays(-3), hearingType: 'MENTION', assignedLawyerId: leaving.lawyerProfileId });
  expect(past.status).toBe(201);

  const open = await as(owner).post('/tasks', { title: 'Draft written statement', caseId: ledCase, assigneeId: leaving.userId });
  expect(open.status).toBe(201);
  const done = await as(owner).post('/tasks', { title: 'Collect certified copy', assigneeId: leaving.userId });
  expect(done.status).toBe(201);
  expect((await as(owner).post(`/tasks/${done.body.data.id}/move`, { status: 'DONE' })).status).toBe(200);

  return {
    owner,
    leaving,
    target,
    ledCase,
    assistedCase,
    sharedCase,
    futureHearing: future.body.data.hearing.id,
    pastHearing: past.body.data.hearing.id,
    openTask: open.body.data.id,
    doneTask: done.body.data.id,
  };
}

type Advocate = { lawyer: { id: string }; assignmentRole: string };
const advocates = async (s: Session, caseId: string): Promise<Advocate[]> => (await as(s).get(`/cases/${caseId}/lawyers`)).body.data;

describe('advocate handover (BL-R1-07)', () => {
  it('previews what would move: active matters, future scheduled hearings and open tasks only', async () => {
    const s = await scenario('HandoverPreview');
    const res = await as(s.owner).get(`/lawyers/${s.leaving.lawyerProfileId}/handover-preview`);
    expect(res.status).toBe(200);
    expect(res.body.data.counts).toEqual({ cases: 3, hearings: 1, tasks: 1 });
    expect(res.body.data.hearings.map((h: { id: string }) => h.id)).toEqual([s.futureHearing]);
    expect(res.body.data.tasks.map((t: { id: string }) => t.id)).toEqual([s.openTask]);
    expect(res.body.data.cases).toHaveLength(3);
  });

  it('moves matters, hearings and tasks in one go, preserving roles, with audit, timeline and a notification', async () => {
    const s = await scenario('HandoverAll');
    const res = await as(s.owner).post(`/lawyers/${s.leaving.lawyerProfileId}/handover`, {
      toLawyerId: s.target.lawyerProfileId,
      cases: true,
      hearings: true,
      tasks: true,
      note: 'Advocate on extended leave',
    });
    expect(res.status).toBe(200);
    expect(res.body.data.moved).toEqual({ cases: 3, hearings: 1, tasks: 1 });

    // LEAD carries over; ASSISTING carries over; an existing assisting assignment is promoted, not duplicated.
    const led = await advocates(s.owner, s.ledCase);
    expect(led).toHaveLength(1);
    expect(led[0]).toMatchObject({ lawyer: { id: s.target.lawyerProfileId }, assignmentRole: 'LEAD' });
    const assisted = await advocates(s.owner, s.assistedCase);
    expect(assisted.map((a) => a.lawyer.id).sort()).toEqual([s.owner.lawyerProfileId, s.target.lawyerProfileId].sort());
    expect(assisted.find((a) => a.lawyer.id === s.target.lawyerProfileId)?.assignmentRole).toBe('ASSISTING');
    expect(assisted.find((a) => a.lawyer.id === s.owner.lawyerProfileId)?.assignmentRole).toBe('LEAD');
    const shared = await advocates(s.owner, s.sharedCase);
    expect(shared).toHaveLength(1);
    expect(shared[0]).toMatchObject({ lawyer: { id: s.target.lawyerProfileId }, assignmentRole: 'LEAD' });

    // Future hearing moves (with its appearing-advocate participant); the past one stays.
    const fh = (await as(s.owner).get(`/hearings/${s.futureHearing}`)).body.data;
    expect(fh.assignedLawyer.id).toBe(s.target.lawyerProfileId);
    const fhUsers = (fh.participants as { user: { id: string } | null }[]).map((p) => p.user?.id);
    expect(fhUsers).toContain(s.target.userId);
    expect(fhUsers).not.toContain(s.leaving.userId);
    expect((await as(s.owner).get(`/hearings/${s.pastHearing}`)).body.data.assignedLawyer.id).toBe(s.leaving.lawyerProfileId);

    // Open task moves; the DONE one stays with the original assignee.
    expect((await as(s.owner).get(`/tasks/${s.openTask}`)).body.data.assignee.id).toBe(s.target.userId);
    expect((await as(s.owner).get(`/tasks/${s.doneTask}`)).body.data.assignee.id).toBe(s.leaving.userId);

    // The leaving advocate has nothing left to hand over.
    const after = await as(s.owner).get(`/lawyers/${s.leaving.lawyerProfileId}/handover-preview`);
    expect(after.body.data.counts).toEqual({ cases: 0, hearings: 0, tasks: 0 });

    // Audit: one entry per moved record plus the summary.
    const audit = async (action: string) => (await as(s.owner).get(`/audit-logs?action=${action}&limit=50`)).body.data as { action: string; resourceId: string }[];
    expect((await audit('case.lawyer_handover')).filter((a) => a.action === 'case.lawyer_handover')).toHaveLength(3);
    expect((await audit('hearing.handover')).map((a) => a.resourceId)).toEqual([s.futureHearing]);
    expect((await audit('task.handover')).map((a) => a.resourceId)).toEqual([s.openTask]);
    expect((await audit('lawyer.handover')).map((a) => a.resourceId)).toEqual([s.leaving.lawyerProfileId]);

    // Timeline event on each matter.
    const events = (await as(s.owner).get(`/cases/${s.ledCase}/events`)).body.data as { eventType: string }[];
    expect(events.map((e) => e.eventType)).toContain('ADVOCATE_HANDOVER');

    // New assignee is notified and can now open the matter (assigned-only access).
    const notes = (await as(s.target).get('/notifications')).body.data as { type: string; body: string }[];
    const handover = notes.find((n) => n.type === 'WORK_HANDOVER');
    expect(handover?.body).toContain('3 matters');
    expect(handover?.body).toContain('Advocate on extended leave');
    expect((await as(s.target).get(`/cases/${s.ledCase}`)).status).toBe(200);
    expect((await as(s.leaving).get(`/cases/${s.ledCase}`)).status).toBe(404);
  });

  it('leaves unchecked kinds of work untouched', async () => {
    const s = await scenario('HandoverPartial');
    const res = await as(s.owner).post(`/lawyers/${s.leaving.lawyerProfileId}/handover`, {
      toLawyerId: s.target.lawyerProfileId,
      cases: false,
      hearings: true,
      tasks: false,
    });
    expect(res.status).toBe(200);
    expect(res.body.data.moved).toEqual({ cases: 0, hearings: 1, tasks: 0 });
    expect((await advocates(s.owner, s.ledCase))[0]?.lawyer.id).toBe(s.leaving.lawyerProfileId);
    expect((await as(s.owner).get(`/tasks/${s.openTask}`)).body.data.assignee.id).toBe(s.leaving.userId);
    expect((await as(s.owner).get(`/hearings/${s.futureHearing}`)).body.data.assignedLawyer.id).toBe(s.target.lawyerProfileId);

    // Choosing nothing at all is a validation error.
    const none = await as(s.owner).post(`/lawyers/${s.leaving.lawyerProfileId}/handover`, { toLawyerId: s.target.lawyerProfileId, cases: false, hearings: false, tasks: false });
    expect(none.status).toBe(400);
  });

  it('rejects handover to the same advocate (422)', async () => {
    const s = await scenario('HandoverSelf');
    const res = await as(s.owner).post(`/lawyers/${s.leaving.lawyerProfileId}/handover`, { toLawyerId: s.leaving.lawyerProfileId, cases: true, hearings: true, tasks: true });
    expect(res.status).toBe(422);
  });

  it('cannot hand over to an advocate of another firm (404) and moves nothing', async () => {
    const s = await scenario('HandoverTenant');
    const other = await ownerAsLawyer(await registerFirm('HandoverOther'));
    const res = await as(s.owner).post(`/lawyers/${s.leaving.lawyerProfileId}/handover`, { toLawyerId: other.lawyerProfileId, cases: true, hearings: true, tasks: true });
    expect(res.status).toBe(404);
    // Nor can the other firm hand over our advocate.
    expect((await as(other).get(`/lawyers/${s.leaving.lawyerProfileId}/handover-preview`)).status).toBe(404);
    const preview = await as(s.owner).get(`/lawyers/${s.leaving.lawyerProfileId}/handover-preview`);
    expect(preview.body.data.counts).toEqual({ cases: 3, hearings: 1, tasks: 1 });
  });

  it('requires lawyers:manage (an advocate gets 403)', async () => {
    const s = await scenario('HandoverRbac');
    expect((await as(s.target).get(`/lawyers/${s.leaving.lawyerProfileId}/handover-preview`)).status).toBe(403);
    const res = await as(s.target).post(`/lawyers/${s.leaving.lawyerProfileId}/handover`, { toLawyerId: s.target.lawyerProfileId, cases: true, hearings: true, tasks: true });
    expect(res.status).toBe(403);
    const preview = await as(s.owner).get(`/lawyers/${s.leaving.lawyerProfileId}/handover-preview`);
    expect(preview.body.data.counts).toEqual({ cases: 3, hearings: 1, tasks: 1 });
  });
});
