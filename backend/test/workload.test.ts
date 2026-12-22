import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { WORKLOAD_RULES, workloadBand } from '../src/modules/insights/insights.service';
import type { WorkloadMetrics } from '../src/modules/insights/insights.types';
import {
  API,
  PASSWORD,
  addMember,
  app,
  as,
  createCase,
  createClient,
  ownerAsLawyer,
  registerFirm,
  tokenFromOutbox,
  uid,
  type Session,
} from './helpers';

/** Workload intelligence per advocate (synthetic firms only). */

const IST_MS = 330 * 60_000;
const inDays = (d: number, hour = 11) => {
  const t = new Date(Date.now() + IST_MS + d * 86_400_000);
  t.setUTCHours(hour, 0, 0, 0);
  return new Date(t.getTime() - IST_MS).toISOString();
};

const metrics = (m: Partial<WorkloadMetrics> = {}): WorkloadMetrics => ({
  activeMatters: 10,
  leadMatters: 5,
  assistingMatters: 5,
  hearings: 8,
  busyDays: 0,
  openTasks: 4,
  overdueTasks: 0,
  openObligations: 2,
  ...m,
});

describe('workload band rules', () => {
  it.each([
    ['few matters and hearings', metrics({ activeMatters: 3, hearings: 2 }), 14, null, 'LIGHT'],
    ['the usual range', metrics(), 14, null, 'BALANCED'],
    ['25 active matters', metrics({ activeMatters: 25 }), 14, null, 'HEAVY'],
    ['a crowded day', metrics({ busyDays: 1 }), 14, null, 'HEAVY'],
    ['10 hearings a week', metrics({ hearings: 20 }), 14, null, 'HEAVY'],
    ['5 overdue tasks', metrics({ overdueTasks: 5 }), 14, null, 'HEAVY'],
    ['15 open duties', metrics({ openObligations: 15 }), 14, null, 'HEAVY'],
    ['over the stated capacity', metrics({ activeMatters: 11 }), 14, 10, 'HEAVY'],
    ['40 active matters', metrics({ activeMatters: 40 }), 14, null, 'OVERLOADED'],
    ['15 hearings a week', metrics({ hearings: 15 }), 7, null, 'OVERLOADED'],
    ['three crowded days', metrics({ busyDays: 3 }), 14, null, 'OVERLOADED'],
    ['1.25 times the capacity', metrics({ activeMatters: 13 }), 14, 10, 'OVERLOADED'],
    [
      'tasks not visible',
      metrics({ activeMatters: 2, hearings: 0, openTasks: null, overdueTasks: null }),
      14,
      null,
      'LIGHT',
    ],
  ] as const)('%s', (_label, m, days, cap, band) => {
    const r = workloadBand(m, days, cap);
    expect(r.band).toBe(band);
    expect(r.reasons.length).toBeGreaterThan(0);
  });

  it('documents its thresholds', () => {
    expect(WORKLOAD_RULES.busyDayHearings).toBe(3);
    expect(WORKLOAD_RULES.heavyActiveMatters).toBeLessThan(WORKLOAD_RULES.overloadedActiveMatters);
  });
});

async function customMember(owner: Session, permissions: string[], label: string): Promise<Session> {
  const role = await as(owner).post('/roles', { name: `${label} ${uid()}`, permissions });
  expect(role.status, JSON.stringify(role.body)).toBe(201);
  const email = `${label.toLowerCase().replace(/\s+/g, '.')}.${uid()}@member.test`;
  expect(
    (await as(owner).post('/users/invite', { email, fullName: label, roleId: role.body.data.id })).status,
  ).toBe(201);
  const accepted = await request(app)
    .post(`${API}/auth/accept-invite`)
    .send({ token: tokenFromOutbox(email, '/invite/'), fullName: label, password: PASSWORD });
  expect(accepted.status).toBe(200);
  return {
    token: accepted.body.data.accessToken,
    userId: accepted.body.data.user.id,
    email,
    organizationId: owner.organizationId,
    cookies: [],
    csrfToken: '',
  };
}

type Row = WorkloadMetrics & { lawyerId: string; band: string; reasons: string[] };

describe('GET /insights/workload', () => {
  let owner: Session;
  let busy: Session;
  let quiet: Session;
  let foreign: Session;
  let noTeam: Session;

  beforeAll(async () => {
    owner = await ownerAsLawyer(await registerFirm('LoadFirm'));
    busy = await addMember(owner, 'LAWYER', { lawyer: true, label: 'busy' });
    quiet = await addMember(owner, 'LAWYER', { lawyer: true, label: 'quiet' });
    foreign = await ownerAsLawyer(await registerFirm('LoadForeign'));
    noTeam = await customMember(owner, ['cases:read', 'cases:read_all'], 'No Team');
    const client = await createClient(owner);
    const cases: string[] = [];
    for (let i = 0; i < 3; i++)
      cases.push((await createCase(owner, client, { leadLawyerId: busy.lawyerProfileId })).id);
    // quiet assists on the first matter only.
    expect(
      (
        await as(owner).post(`/cases/${cases[0]}/lawyers`, {
          lawyerId: quiet.lawyerProfileId,
          assignmentRole: 'ASSISTING',
        })
      ).status,
    ).toBe(201);
    // Three hearings for busy on one day: a crowded day.
    for (const [i, hour] of [10, 12, 15].entries()) {
      const h = await as(owner).post('/hearings', {
        caseId: cases[i],
        startAt: inDays(3, hour),
        hearingType: 'MENTION',
        durationMinutes: 30,
        assignedLawyerId: busy.lawyerProfileId,
      });
      expect(h.status, JSON.stringify(h.body)).toBe(201);
    }
    // Outside the 14-day window: not counted.
    expect(
      (
        await as(owner).post('/hearings', {
          caseId: cases[0],
          startAt: inDays(20),
          hearingType: 'MENTION',
          durationMinutes: 30,
          assignedLawyerId: busy.lawyerProfileId,
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await as(owner).post('/tasks', {
          title: 'Overdue research note',
          caseId: cases[0],
          assigneeId: busy.userId,
          dueDate: inDays(-2),
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await as(owner).post('/tasks', {
          title: 'Draft rejoinder',
          caseId: cases[1],
          assigneeId: busy.userId,
          dueDate: inDays(4),
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await as(owner).post(`/cases/${cases[2]}/obligations`, {
          kind: 'FILING',
          title: 'File reply',
          ownerId: busy.userId,
        })
      ).status,
    ).toBe(201);
  });

  it('counts matters, hearings, crowded days, tasks and duties per advocate, with a band and reasons', async () => {
    const res = await as(owner).get('/insights/workload');
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const d = res.body.data;
    expect(d).toMatchObject({ days: 14, scope: 'FIRM' });
    const b = d.advocates.find((r: Row) => r.lawyerId === busy.lawyerProfileId) as Row;
    expect(b).toMatchObject({
      activeMatters: 3,
      leadMatters: 3,
      assistingMatters: 0,
      hearings: 3,
      busyDays: 1,
      openTasks: 2,
      overdueTasks: 1,
      openObligations: 1,
      band: 'HEAVY',
    });
    expect(b.reasons.join(' ')).toMatch(/3\+ hearings/);
    const q = d.advocates.find((r: Row) => r.lawyerId === quiet.lawyerProfileId) as Row;
    expect(q).toMatchObject({
      activeMatters: 1,
      leadMatters: 0,
      assistingMatters: 1,
      hearings: 0,
      band: 'LIGHT',
    });
    expect(d.advocates[0].lawyerId).toBe(busy.lawyerProfileId); // heaviest first
    expect(d.totals).toMatchObject({
      activeMatters: 3,
      hearings: 3,
      unassignedHearings: 0,
      openObligations: 1,
    });
    expect(d.totals.bands.HEAVY).toBeGreaterThanOrEqual(1);
    expect(d.rules.busyDayHearings).toBe(3);
  });

  it('widens the window on request and validates it', async () => {
    const wide = (await as(owner).get('/insights/workload?days=30')).body.data;
    expect(wide.advocates.find((r: Row) => r.lawyerId === busy.lawyerProfileId).hearings).toBe(4);
    for (const bad of ['0', '61', 'abc'])
      expect((await as(owner).get(`/insights/workload?days=${bad}`)).status).toBe(400);
    expect((await as(owner).get('/insights/workload?other=1')).status).toBe(400);
  });

  it('counts only matters the caller can open', async () => {
    const res = await as(quiet).get('/insights/workload');
    expect(res.status).toBe(200);
    expect(res.body.data.scope).toBe('ASSIGNED_MATTERS');
    const b = res.body.data.advocates.find((r: Row) => r.lawyerId === busy.lawyerProfileId) as Row;
    // quiet sees only the first matter: one hearing there, busy's tasks are not quiet's to see.
    expect(b).toMatchObject({ activeMatters: 1, hearings: 1, busyDays: 0, openObligations: 0, openTasks: 0 });
  });

  it('needs lawyers:read and cases:read, and stays inside the firm', async () => {
    expect((await as(noTeam).get('/insights/workload')).status).toBe(403);
    const staff = await addMember(owner, 'GENERAL_STAFF');
    expect((await as(staff).get('/insights/workload')).status).toBe(403);
    const theirs = (await as(foreign).get('/insights/workload')).body.data;
    expect(theirs.advocates.map((r: Row) => r.lawyerId)).toEqual([foreign.lawyerProfileId]);
    expect(theirs.totals.activeMatters).toBe(0);
  });
});
