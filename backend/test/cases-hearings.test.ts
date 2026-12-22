import { beforeAll, describe, expect, it } from 'vitest';
import { addMember, as, createCase, createClient, globalCourtroom, ownerAsLawyer, registerFirm, type Session } from './helpers';

/** `hour`:00 IST, `d` IST calendar days from today in India (not the UTC day). */
const IST_MS = 330 * 60_000;
const inDays = (d: number, hour = 10) => {
  const t = new Date(Date.now() + IST_MS + d * 86400000);
  t.setUTCHours(hour, 0, 0, 0);
  return new Date(t.getTime() - IST_MS).toISOString();
};

describe('case lifecycle', () => {
  let owner: Session;
  let clientId: string;
  beforeAll(async () => {
    owner = await ownerAsLawyer(await registerFirm('Cases'));
    clientId = await createClient(owner);
  });

  it('auto-numbers cases per firm and records the opening on the timeline', async () => {
    const c1 = await createCase(owner, clientId);
    const c2 = await createCase(owner, clientId);
    const year = new Date().getFullYear();
    expect(c1.caseRef).toMatch(new RegExp(`^LF/${year}/\\d{4}$`));
    expect(Number(c2.caseRef.split('/')[2])).toBe(Number(c1.caseRef.split('/')[2]) + 1);
    const events = await as(owner).get(`/cases/${c1.id}/events`);
    expect(events.body.data[0].eventType).toBe('CASE_CREATED');
  });

  it('validates Indian identifiers (CNR) and the filing date', async () => {
    const bad = await as(owner).post('/cases', { title: 'Bad CNR', primaryClientId: clientId, category: 'CIVIL', caseType: 'Suit', cnrNumber: 'ABC123' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.details[0].path).toContain('cnrNumber');
    const future = await as(owner).post('/cases', { title: 'Future', primaryClientId: clientId, category: 'CIVIL', caseType: 'Suit', filingDate: inDays(30) });
    expect(future.status).toBe(400);
    const ok = await as(owner).post('/cases', { title: 'Good CNR', primaryClientId: clientId, category: 'CIVIL', caseType: 'Suit', cnrNumber: 'dlct01-001234-2025' });
    expect(ok.status).toBe(201);
  });

  it('closing requires an outcome, cancels pending hearings and makes the case archivable', async () => {
    const c = await createCase(owner, clientId);
    const h = await as(owner).post('/hearings', { caseId: c.id, startAt: inDays(5), hearingType: 'MENTION' });
    expect(h.status).toBe(201);
    expect((await as(owner).post(`/cases/${c.id}/archive`)).status).toBe(422); // only CLOSED cases archive
    expect((await as(owner).post(`/cases/${c.id}/status`, { status: 'CLOSED' })).status).toBeGreaterThanOrEqual(400);
    const closed = await as(owner).post(`/cases/${c.id}/status`, { status: 'CLOSED', outcome: 'SETTLED', cancelFutureHearings: true });
    expect(closed.status).toBe(200);
    expect((await as(owner).get(`/hearings/${h.body.data.hearing.id}`)).body.data.status).toBe('CANCELLED');
    expect((await as(owner).post('/hearings', { caseId: c.id, startAt: inDays(6), hearingType: 'MENTION' })).status).toBe(422);
    expect((await as(owner).post(`/cases/${c.id}/archive`)).status).toBe(200);
    expect((await as(owner).patch(`/cases/${c.id}`, { title: 'Edited after archive' })).status).toBe(422);
  });

  it('rejects stages outside the lifecycle and disallowed status transitions', async () => {
    const c = await createCase(owner, clientId);
    expect((await as(owner).post(`/cases/${c.id}/stage`, { stage: 'NOT_A_STAGE' })).status).toBe(422);
    expect((await as(owner).post(`/cases/${c.id}/stage`, { stage: 'EVIDENCE' })).status).toBe(200);
  });

  it('an archived client cannot be archived while it has open cases', async () => {
    const cl = await createClient(owner, 'Busy client');
    await createCase(owner, cl);
    expect((await as(owner).post(`/clients/${cl}/archive`)).status).toBe(422);
  });
});

describe('hearings: conflicts, outcomes and next dates', () => {
  let owner: Session;
  let adv: Session;
  let caseA: string;
  let caseB: string;
  let room: Awaited<ReturnType<typeof globalCourtroom>>;

  beforeAll(async () => {
    owner = await ownerAsLawyer(await registerFirm('Hearings'));
    adv = await addMember(owner, 'LAWYER', { lawyer: true });
    const cl = await createClient(owner);
    caseA = (await createCase(owner, cl, { leadLawyerId: adv.lawyerProfileId })).id;
    caseB = (await createCase(owner, cl, { leadLawyerId: adv.lawyerProfileId })).id;
    room = await globalCourtroom(owner);
  });

  it('blocks double-booking the same advocate (409) unless overridden with a recorded reason', async () => {
    const at = inDays(10);
    const base = { startAt: at, hearingType: 'ARGUMENTS', assignedLawyerId: adv.lawyerProfileId, durationMinutes: 60 };
    const first = await as(owner).post('/hearings', { caseId: caseA, ...base });
    expect(first.status).toBe(201);

    const clash = await as(owner).post('/hearings', { caseId: caseB, ...base, startAt: new Date(new Date(at).getTime() + 30 * 60000).toISOString() });
    expect(clash.status).toBe(409);
    expect(clash.body.error.code).toBe('HEARING_CONFLICT');
    expect(clash.body.error.details.conflicts[0]).toMatchObject({ kind: 'ADVOCATE', blocking: true });

    const noReason = await as(owner).post('/hearings', { caseId: caseB, ...base, allowConflicts: true });
    expect(noReason.status).toBe(422);
    const overridden = await as(owner).post('/hearings', { caseId: caseB, ...base, allowConflicts: true, conflictOverrideReason: 'Matter likely to be passed over; junior will mention' });
    expect(overridden.status).toBe(201);

    const audit = await as(owner).get(`/audit-logs?resourceId=${overridden.body.data.hearing.id}`);
    expect(audit.body.data[0].action).toBe('hearing.create_conflict_override');

    // Back-to-back (end == start) is not a conflict.
    const later = await as(owner).post('/hearings', { caseId: caseA, ...base, startAt: new Date(new Date(at).getTime() + 60 * 60000).toISOString(), durationMinutes: 30, allowConflicts: false });
    expect(later.status).toBe(201);
  });

  it('courtroom overlaps are informational warnings (cause lists share court halls)', async () => {
    const at = inDays(12);
    const one = await as(owner).post('/hearings', { caseId: caseA, startAt: at, hearingType: 'MENTION', ...pickRoom(room) });
    const two = await as(owner).post('/hearings', { caseId: caseB, startAt: at, hearingType: 'MENTION', ...pickRoom(room) });
    expect(one.status).toBe(201);
    expect(two.status).toBe(201);
    expect(two.body.data.warnings[0]).toMatchObject({ kind: 'COURTROOM', blocking: false });
  });

  it('adjournment requires a reason and next date, creates the follow-up and updates the case', async () => {
    const h = await as(adv).post('/hearings', { caseId: caseA, startAt: inDays(-3), hearingType: 'EVIDENCE', assignedLawyerId: adv.lawyerProfileId });
    expect(h.status).toBe(201);
    const id = h.body.data.hearing.id;
    expect((await as(adv).post(`/hearings/${id}/outcome`, { status: 'ADJOURNED' })).status).toBe(400);
    const next = inDays(20);
    const out = await as(adv).post(`/hearings/${id}/outcome`, { status: 'ADJOURNED', adjournmentReason: 'Witness absent', nextHearingAt: next });
    expect(out.status).toBe(200);
    expect(out.body.data.followUp.rescheduledFromId).toBe(id);
    expect(new Date(out.body.data.followUp.startAt).toISOString()).toBe(next);
    expect((await as(adv).post(`/hearings/${id}/outcome`, { status: 'COMPLETED' })).status).toBe(422); // already recorded

    const detail = await as(adv).get(`/hearings/${id}`);
    expect(detail.body.data.followUps).toHaveLength(1);
    const events = await as(adv).get(`/cases/${caseA}/events`);
    expect(events.body.data.map((e: { eventType: string }) => e.eventType)).toContain('HEARING_OUTCOME');
  });

  it('calendar returns hearings in range and enforces the 100-day window', async () => {
    const cal = await as(adv).get(`/hearings/calendar?from=${encodeURIComponent(inDays(0))}&to=${encodeURIComponent(inDays(30))}&mine=true`);
    expect(cal.status).toBe(200);
    expect(cal.body.data.length).toBeGreaterThan(0);
    const tooWide = await as(adv).get(`/hearings/calendar?from=${encodeURIComponent(inDays(0))}&to=${encodeURIComponent(inDays(200))}`);
    expect(tooWide.status).toBe(400);
  });

  it('the assigned advocate is notified; actors are never notified about their own actions', async () => {
    const n = await as(adv).get('/notifications');
    expect(n.body.data.some((x: { type: string }) => x.type === 'HEARING_SCHEDULED')).toBe(true);
    const own = await as(owner).get('/notifications');
    expect(own.body.data.some((x: { type: string }) => x.type === 'HEARING_SCHEDULED')).toBe(false);
  });
});

function pickRoom(r: { courtId: string; courtLocationId: string; courtroomId: string }) {
  return { courtId: r.courtId, courtLocationId: r.courtLocationId, courtroomId: r.courtroomId };
}
