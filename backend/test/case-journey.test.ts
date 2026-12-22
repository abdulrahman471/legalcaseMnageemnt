import { beforeAll, describe, expect, it } from 'vitest';
import { getLifecycle } from '@lexflow/shared';
import {
  addMember,
  as,
  createCase,
  createClient,
  ownerAsLawyer,
  registerFirm,
  tinyPdf,
  type Session,
} from './helpers';

/** Case journey: lifecycle stages and rule-based next steps (synthetic firms only). */

const IST_MS = 330 * 60_000;
const inDays = (d: number, hour = 11) => {
  const t = new Date(Date.now() + IST_MS + d * 86_400_000);
  t.setUTCHours(hour, 0, 0, 0);
  return new Date(t.getTime() - IST_MS).toISOString();
};
const istDate = (d: number) => new Date(Date.now() + IST_MS + d * 86_400_000).toISOString().slice(0, 10);

type Action = { code: string; severity: string; href: string };
const codes = (body: { data: { nextActions: Action[] } }) => body.data.nextActions.map((a) => a.code);

async function hearing(s: Session, caseId: string, startAt: string) {
  const res = await as(s).post('/hearings', { caseId, startAt, hearingType: 'MENTION', durationMinutes: 30 });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return (res.body.data.hearing?.id ?? res.body.data.id) as string;
}

describe('GET /cases/:id/journey', () => {
  let owner: Session;
  let lawyer: Session;
  let outsider: Session;
  let foreign: Session;
  let bare: string;
  let busy: string;

  beforeAll(async () => {
    owner = await ownerAsLawyer(await registerFirm('JourneyFirm'));
    lawyer = await addMember(owner, 'LAWYER', { lawyer: true });
    outsider = await addMember(owner, 'LAWYER', { lawyer: true, label: 'outsider' });
    foreign = await registerFirm('JourneyForeign');
    const client = await createClient(owner);
    bare = (await createCase(owner, client)).id; // nothing on file; its advocate is unassigned below
    for (const a of (await as(owner).get(`/cases/${bare}/lawyers`)).body.data as { id: string }[]) {
      expect((await as(owner).delete(`/cases/${bare}/lawyers/${a.id}`)).status).toBe(200);
    }
    busy = (await createCase(owner, client, { leadLawyerId: lawyer.lawyerProfileId })).id;
  });

  it('lists the lifecycle with done / current / upcoming and the next steps of a bare matter', async () => {
    const res = await as(owner).get(`/cases/${bare}/journey`);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const d = res.body.data;
    const lifecycle = getLifecycle(d.lifecycle.key);
    expect(d.stages).toHaveLength(lifecycle.stages.length);
    expect(d.currentIndex).toBe(0);
    expect(d.stages[0].status).toBe('current');
    expect(d.stages.slice(1).every((s: { status: string }) => s.status === 'upcoming')).toBe(true);
    expect(codes(res.body)).toEqual(['NO_ADVOCATE', 'NO_HEARING_SCHEDULED', 'NO_PLEADING']);
    expect(res.body.data.nextActions[0].href).toBe(`/cases/${bare}`);
    expect(d.disclaimer).toMatch(/do not predict/);
    expect(JSON.stringify(d)).not.toMatch(/probab|likel|chance/i);
  });

  it('moves with the stage and with the record', async () => {
    const lifecycle = (await as(lawyer).get(`/cases/${busy}/journey`)).body.data;
    const third = lifecycle.stages[2].key as string;
    expect((await as(lawyer).post(`/cases/${busy}/stage`, { stage: third })).status).toBe(200);

    const past = await hearing(lawyer, busy, inDays(-3));
    await hearing(lawyer, busy, inDays(5));
    const doc = await as(lawyer).upload(
      '/documents',
      { caseId: busy, category: 'PLEADING', title: 'Plaint' },
      { name: 'plaint.pdf', content: tinyPdf(), type: 'application/pdf' },
    );
    expect(doc.status).toBe(201);
    expect(
      (
        await as(lawyer).post(`/cases/${busy}/obligations`, {
          kind: 'FILING',
          title: 'File replication',
          dueDate: istDate(-1),
        })
      ).status,
    ).toBe(201);

    const res = await as(lawyer).get(`/cases/${busy}/journey`);
    expect(res.status).toBe(200);
    expect(res.body.data.currentIndex).toBe(2);
    expect(res.body.data.stages.map((s: { status: string }) => s.status).slice(0, 4)).toEqual([
      'done',
      'done',
      'current',
      'upcoming',
    ]);
    expect(codes(res.body)).toEqual(['HEARING_OUTCOME_MISSING', 'OBLIGATIONS_OVERDUE']);
    const outcome = res.body.data.nextActions.find((a: Action) => a.code === 'HEARING_OUTCOME_MISSING');
    expect(outcome.href).toBe(`/hearings/${past}`);
    expect(res.body.data.nextActions.find((a: Action) => a.code === 'OBLIGATIONS_OVERDUE').href).toBe(
      `/cases/${busy}?tab=compliance`,
    );

    expect(
      (
        await as(lawyer).post(`/hearings/${past}/outcome`, {
          status: 'COMPLETED',
          outcomeSummary: 'Arguments heard',
        })
      ).status,
    ).toBe(200);
    expect(codes((await as(lawyer).get(`/cases/${busy}/journey`)).body)).toEqual(['OBLIGATIONS_OVERDUE']);
  });

  it('shows the closure checklist once the matter is disposed of', async () => {
    const client = await createClient(owner);
    const c = (await createCase(owner, client, { leadLawyerId: lawyer.lawyerProfileId })).id;
    await hearing(owner, c, inDays(9));
    expect((await as(owner).post('/tasks', { title: 'Collect certified copy', caseId: c })).status).toBe(201);
    const closed = await as(owner).post(`/cases/${c}/status`, { status: 'CLOSED', outcome: 'ALLOWED' });
    expect(closed.status, JSON.stringify(closed.body)).toBe(200);
    const res = await as(owner).get(`/cases/${c}/journey`);
    expect(res.body.data.status).toBe('CLOSED');
    expect(codes(res.body)).toEqual(['CLOSURE_FUTURE_HEARINGS', 'CLOSURE_OPEN_TASKS']);
    expect(res.body.data.stages.some((s: { status: string }) => s.status === 'current')).toBe(false);

    const clean = (await createCase(owner, client)).id;
    expect(
      (await as(owner).post(`/cases/${clean}/status`, { status: 'CLOSED', outcome: 'SETTLED' })).status,
    ).toBe(200);
    expect(codes((await as(owner).get(`/cases/${clean}/journey`)).body)).toEqual(['READY_TO_ARCHIVE']);
  });

  it('is limited to the firm and the matter team', async () => {
    expect((await as(outsider).get(`/cases/${busy}/journey`)).status).toBe(404);
    expect((await as(foreign).get(`/cases/${busy}/journey`)).status).toBe(404);
    expect((await as(lawyer).get('/cases/not-a-uuid/journey')).status).toBe(400);
    const staff = await addMember(owner, 'GENERAL_STAFF');
    expect((await as(staff).get(`/cases/${busy}/journey`)).status).toBe(403);
  });
});
