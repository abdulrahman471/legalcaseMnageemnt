import { beforeAll, describe, expect, it } from 'vitest';
import { addMember, as, createCase, createClient, ownerAsLawyer, registerFirm, type Session } from './helpers';

const IST_MS = 330 * 60000; // IST = UTC+05:30
/**
 * hh:mm IST on the IST calendar day `d` days from today. The day must come from the IST clock:
 * between 00:00 and 05:30 IST the UTC date is still yesterday, so taking it from the UTC clock
 * landed one day early in that window.
 */
const inDays = (d: number, hour = 10, minute = 0, now = Date.now()) => {
  const t = new Date(now + IST_MS + d * 86400000); // IST wall clock, read through the UTC getters
  t.setUTCHours(hour, minute, 0, 0);
  return new Date(t.getTime() - IST_MS).toISOString();
};

type Row = { id: string };
const ids = (rows: Row[]) => rows.map((r) => r.id).sort();

async function scheduleHearing(s: Session, caseId: string, startAt: string): Promise<string> {
  const res = await as(s).post('/hearings', { caseId, startAt, hearingType: 'MENTION', durationMinutes: 30 });
  if (res.status !== 201) throw new Error(`Hearing failed (${res.status}): ${JSON.stringify(res.body)}`);
  return res.body.data.hearing.id;
}

async function createTask(s: Session, caseId: string | null, dueDate: string | null, title = 'Synthetic task'): Promise<string> {
  const res = await as(s).post('/tasks', { title, caseId, dueDate });
  if (res.status !== 201) throw new Error(`Task failed (${res.status}): ${JSON.stringify(res.body)}`);
  return res.body.data.id;
}

const hearingStatus = async (s: Session, id: string) => (await as(s).get(`/hearings/${id}`)).body.data as { status: string; adjournmentReason: string | null };

describe('inDays test helper', () => {
  it('uses the IST calendar day, also between 00:00 and 05:30 IST when the UTC date is still yesterday', () => {
    const lateUtc = Date.parse('2026-12-22T19:34:00Z'); // 01:04 IST on 23 Dec
    expect(inDays(0, 0, 0, lateUtc)).toBe('2026-12-22T18:30:00.000Z'); // 23 Dec 00:00 IST
    expect(inDays(1, 10, 0, lateUtc)).toBe('2026-12-24T04:30:00.000Z'); // 24 Dec 10:00 IST
    const midday = Date.parse('2026-12-22T06:30:00Z'); // 12:00 IST on 22 Dec
    expect(inDays(0, 0, 0, midday)).toBe('2026-12-21T18:30:00.000Z'); // 22 Dec 00:00 IST
  });
});

describe('case closure checklist (BL-R1-06, S-28)', () => {
  let owner: Session;
  let other: Session;
  let lawyer: Session;
  let clientId: string;

  beforeAll(async () => {
    owner = await ownerAsLawyer(await registerFirm('Closure'));
    other = await ownerAsLawyer(await registerFirm('Closure Other'));
    lawyer = await addMember(owner, 'LAWYER', { lawyer: true });
    clientId = await createClient(owner);
  });

  /** A matter with one past (unrecorded) hearing, two future hearings, one cancelled future hearing, two open tasks and one done task. */
  async function matterWithWork() {
    const c = await createCase(owner, clientId);
    const past = await scheduleHearing(owner, c.id, inDays(-2));
    const future1 = await scheduleHearing(owner, c.id, inDays(5));
    const future2 = await scheduleHearing(owner, c.id, inDays(9));
    const cancelled = await scheduleHearing(owner, c.id, inDays(7));
    expect((await as(owner).post(`/hearings/${cancelled}/cancel`, { reason: 'Listed in error' })).status).toBe(200);
    const task1 = await createTask(owner, c.id, inDays(3, 18), 'File rejoinder');
    const task2 = await createTask(owner, c.id, null, 'Collect certified copy');
    const done = await createTask(owner, c.id, inDays(1, 18), 'Already done');
    expect((await as(owner).post(`/tasks/${done}/move`, { status: 'DONE' })).status).toBe(200);
    return { c, past, future1, future2, cancelled, task1, task2, done };
  }

  it('lists open tasks and future scheduled hearings with counts', async () => {
    const m = await matterWithWork();
    const res = await as(owner).get(`/cases/${m.c.id}/closure-check`);
    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(d.openTaskCount).toBe(2);
    expect(ids(d.openTasks)).toEqual([m.task1, m.task2].sort());
    expect(d.openTasks[0]).toMatchObject({ id: m.task1, title: 'File rejoinder' }); // earliest due first, undated last
    expect(d.futureHearingCount).toBe(2);
    expect(d.futureHearings.map((h: Row) => h.id)).toEqual([m.future1, m.future2]);
    expect(d.futureHearings[0]).toMatchObject({ status: 'SCHEDULED' });
    expect(d.futureHearings[0].startAt).toBeTruthy();
  });

  it('closing without the flag cancels nothing and never touches open tasks', async () => {
    const m = await matterWithWork();
    const closed = await as(owner).post(`/cases/${m.c.id}/status`, { status: 'CLOSED', outcome: 'DISMISSED' });
    expect(closed.status).toBe(200);
    expect(closed.body.data.closedAt).toBeTruthy();
    for (const h of [m.past, m.future1, m.future2]) expect((await hearingStatus(owner, h)).status).toBe('SCHEDULED');
    expect((await as(owner).get(`/tasks/${m.task1}`)).body.data.status).toBe('TODO');
    const check = await as(owner).get(`/cases/${m.c.id}/closure-check`);
    expect(check.body.data.futureHearingCount).toBe(2);
  });

  it('closing with cancelFutureHearings cancels only future SCHEDULED hearings, audits each and records the disposal date', async () => {
    const m = await matterWithWork();
    const disposalDate = inDays(-1, 0, 0);
    const closed = await as(owner).post(`/cases/${m.c.id}/status`, {
      status: 'CLOSED',
      outcome: 'ALLOWED',
      disposalDate,
      cancelFutureHearings: true,
      reason: 'Decree passed',
    });
    expect(closed.status).toBe(200);
    expect(new Date(closed.body.data.closedAt).toISOString()).toBe(disposalDate);
    expect(closed.body.data.nextHearingDate).toBeNull();

    for (const h of [m.future1, m.future2]) {
      const detail = await hearingStatus(owner, h);
      expect(detail).toMatchObject({ status: 'CANCELLED', adjournmentReason: 'Case disposed' });
      const audit = await as(owner).get(`/audit-logs?resourceId=${h}`);
      expect(audit.body.data.map((a: { action: string }) => a.action)).toContain('hearing.cancel');
    }
    expect((await hearingStatus(owner, m.past)).status).toBe('SCHEDULED'); // past hearing awaits its outcome, not cancelled
    expect(await hearingStatus(owner, m.cancelled)).toMatchObject({ status: 'CANCELLED', adjournmentReason: 'Listed in error' });

    // Open tasks are only warned about.
    expect((await as(owner).get(`/tasks/${m.task1}`)).body.data.status).toBe('TODO');
    expect((await as(owner).get(`/tasks/${m.task2}`)).body.data.status).toBe('TODO');

    const events = (await as(owner).get(`/cases/${m.c.id}/events`)).body.data as { eventType: string; title: string }[];
    expect(events.find((e) => e.eventType === 'HEARING_CANCELLED')?.title).toBe('2 future hearings cancelled — Case disposed');
    expect(events.find((e) => e.eventType === 'STATUS_CHANGED')?.title).toContain('Case closed');
    const caseAudit = await as(owner).get(`/audit-logs?resourceId=${m.c.id}`);
    expect(caseAudit.body.data.map((a: { action: string }) => a.action)).toContain('case.status_change');

    // Archive after disposal.
    expect((await as(owner).post(`/cases/${m.c.id}/archive`)).status).toBe(200);
  });

  it('validates the disposal date and the closing-only options', async () => {
    const c = await createCase(owner, clientId, { filingDate: inDays(-30, 0, 0) });
    const future = await as(owner).post(`/cases/${c.id}/status`, { status: 'CLOSED', outcome: 'SETTLED', disposalDate: inDays(10) });
    expect(future.status).toBe(400);
    expect(future.body.error.details[0].path).toContain('disposalDate');
    const beforeFiling = await as(owner).post(`/cases/${c.id}/status`, { status: 'CLOSED', outcome: 'SETTLED', disposalDate: inDays(-60, 0, 0) });
    expect(beforeFiling.status).toBe(422);
    expect((await as(owner).post(`/cases/${c.id}/status`, { status: 'ON_HOLD', disposalDate: inDays(-1) })).status).toBe(400);
    expect((await as(owner).post(`/cases/${c.id}/status`, { status: 'ON_HOLD', cancelFutureHearings: true })).status).toBe(400);
    expect((await as(owner).post(`/cases/${c.id}/status`, { status: 'CLOSED', cancelFutureHearings: true })).status).toBe(422); // outcome still required

    // Filing and disposal on the same IST day is allowed (DATE column vs IST-midnight instant).
    const todayIst = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
    const sameDay = await createCase(owner, clientId, { filingDate: todayIst });
    expect((await as(owner).post(`/cases/${sameDay.id}/status`, { status: 'CLOSED', outcome: 'WITHDRAWN', disposalDate: inDays(0, 0, 0) })).status).toBe(200);
  });

  it('is scoped to the firm and to the matters a member can access', async () => {
    const c = await createCase(owner, clientId);
    expect((await as(other).get(`/cases/${c.id}/closure-check`)).status).toBe(404);
    expect((await as(lawyer).get(`/cases/${c.id}/closure-check`)).status).toBe(404); // not assigned
    expect((await as(other).post(`/cases/${c.id}/status`, { status: 'CLOSED', outcome: 'SETTLED', cancelFutureHearings: true })).status).toBe(404);
  });

  it('describes only the tasks the member may see, but counts all open tasks', async () => {
    const c = await createCase(owner, clientId, { leadLawyerId: lawyer.lawyerProfileId });
    await createTask(owner, c.id, inDays(2, 18), 'Partner-only task');
    const own = await createTask(lawyer, c.id, inDays(4, 18), 'Lawyer task');
    const res = await as(lawyer).get(`/cases/${c.id}/closure-check`);
    expect(res.status).toBe(200);
    expect(res.body.data.openTaskCount).toBe(2);
    expect(ids(res.body.data.openTasks)).toEqual([own]);
  });
});

describe('adjournment: next date awaited and related tasks (BL-R1-03, S-07)', () => {
  let owner: Session;
  let lawyer: Session;
  let clientId: string;

  beforeAll(async () => {
    owner = await ownerAsLawyer(await registerFirm('Adjourn'));
    lawyer = await addMember(owner, 'LAWYER', { lawyer: true });
    clientId = await createClient(owner);
  });

  it('ADJOURNED needs a next date or "date awaited" (not both)', async () => {
    const c = await createCase(owner, clientId);
    const h = await scheduleHearing(owner, c.id, inDays(-1));
    const missing = await as(owner).post(`/hearings/${h}/outcome`, { status: 'ADJOURNED', adjournmentReason: 'Court did not assemble' });
    expect(missing.status).toBe(400);
    expect(missing.body.error.details.some((d: { path: string }) => d.path.includes('nextHearingAt'))).toBe(true);
    const both = await as(owner).post(`/hearings/${h}/outcome`, {
      status: 'ADJOURNED',
      adjournmentReason: 'Court did not assemble',
      nextHearingAt: inDays(14),
      nextDateAwaited: true,
    });
    expect(both.status).toBe(400);
    expect((await hearingStatus(owner, h)).status).toBe('SCHEDULED');
  });

  it('"date awaited" keeps the hearing, creates no follow-up, clears the next date and notes it on the timeline', async () => {
    const c = await createCase(owner, clientId);
    const h = await scheduleHearing(owner, c.id, inDays(2));
    expect((await as(owner).get(`/cases/${c.id}`)).body.data.nextHearingDate).not.toBeNull();

    const out = await as(owner).post(`/hearings/${h}/outcome`, { status: 'ADJOURNED', adjournmentReason: 'Presiding officer on leave', nextDateAwaited: true });
    expect(out.status).toBe(200);
    expect(out.body.data.followUp).toBeNull();
    expect(out.body.data.hearing).toMatchObject({ id: h, status: 'ADJOURNED', adjournmentReason: 'Presiding officer on leave', nextHearingDate: null });

    const detail = (await as(owner).get(`/hearings/${h}`)).body.data;
    expect(detail.status).toBe('ADJOURNED');
    expect(detail.followUps).toHaveLength(0);

    const matter = (await as(owner).get(`/cases/${c.id}`)).body.data;
    expect(matter.nextHearingDate).toBeNull();
    expect(matter.nextHearing).toBeNull();

    const events = (await as(owner).get(`/cases/${c.id}/events`)).body.data as { eventType: string; title: string }[];
    expect(events.find((e) => e.eventType === 'NEXT_DATE_AWAITED')?.title).toBe('Next date awaited');
    expect(events.map((e) => e.eventType)).toContain('HEARING_OUTCOME');
    const audit = await as(owner).get(`/audit-logs?resourceId=${h}`);
    expect(audit.body.data[0]).toMatchObject({ action: 'hearing.outcome' });
  });

  it('returns open tasks due on or before the old date for re-dating; nothing is moved automatically', async () => {
    const c = await createCase(owner, clientId);
    const other = await createCase(owner, clientId);
    const old = inDays(-1, 10, 30);
    const h = await scheduleHearing(owner, c.id, old);

    const earlier = await createTask(owner, c.id, inDays(-5, 18), 'Serve notice');
    const sameDay = await createTask(owner, c.id, inDays(-1, 18), 'Brief senior counsel'); // after the hearing time, same IST day
    await createTask(owner, c.id, inDays(10, 18), 'Later task');
    await createTask(owner, c.id, null, 'Undated task');
    const done = await createTask(owner, c.id, inDays(-3, 18), 'Done task');
    expect((await as(owner).post(`/tasks/${done}/move`, { status: 'DONE' })).status).toBe(200);
    await createTask(owner, other.id, inDays(-4, 18), 'Other matter task');

    const next = inDays(20);
    const out = await as(owner).post(`/hearings/${h}/outcome`, { status: 'ADJOURNED', adjournmentReason: 'Counsel unwell', nextHearingAt: next });
    expect(out.status).toBe(200);
    expect(out.body.data.followUp.rescheduledFromId).toBe(h);
    expect(ids(out.body.data.relatedTasks)).toEqual([earlier, sameDay].sort());
    expect(out.body.data.relatedTasks[0]).toMatchObject({ id: earlier, title: 'Serve notice', status: 'TODO' });

    // Previous hearing preserved alongside the follow-up.
    expect((await hearingStatus(owner, h)).status).toBe('ADJOURNED');
    expect((await as(owner).get(`/cases/${c.id}`)).body.data.nextHearingDate).toBe(next);

    // Untouched until the user re-dates the ones they choose (existing task PATCH).
    expect((await as(owner).get(`/tasks/${earlier}`)).body.data.dueDate).toBe(inDays(-5, 18));
    const moved = await as(owner).patch(`/tasks/${earlier}`, { dueDate: inDays(19, 18) });
    expect(moved.status).toBe(200);
    expect((await as(owner).get(`/tasks/${sameDay}`)).body.data.dueDate).toBe(inDays(-1, 18));
  });

  it('only lists related tasks the member can see; completed outcomes list none', async () => {
    const c = await createCase(owner, clientId, { leadLawyerId: lawyer.lawyerProfileId });
    const h1 = await scheduleHearing(lawyer, c.id, inDays(-2));
    await createTask(owner, c.id, inDays(-3, 18), 'Partner-only');
    const mine = await createTask(lawyer, c.id, inDays(-4, 18), 'Lawyer own');
    const out = await as(lawyer).post(`/hearings/${h1}/outcome`, { status: 'ADJOURNED', adjournmentReason: 'Time sought', nextHearingAt: inDays(15) });
    expect(out.status).toBe(200);
    expect(ids(out.body.data.relatedTasks)).toEqual([mine]);

    const h2 = await scheduleHearing(lawyer, c.id, inDays(-1, 15));
    const completed = await as(lawyer).post(`/hearings/${h2}/outcome`, { status: 'COMPLETED', outcomeSummary: 'Arguments heard' });
    expect(completed.status).toBe(200);
    expect(completed.body.data.relatedTasks).toEqual([]);
  });
});
