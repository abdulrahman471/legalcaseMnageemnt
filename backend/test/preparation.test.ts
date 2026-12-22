import { beforeAll, describe, expect, it } from 'vitest';
import { levelOf, READINESS_WEIGHTS } from '../src/modules/preparation/preparation.service';
import { addMember, as, createCase, createClient, globalCourtroom, ownerAsLawyer, registerFirm, tinyPdf, uid, type Session } from './helpers';

/** Hearing preparation scorecard (synthetic firms only). */

const IST_MS = 330 * 60_000;
/** `hour`:00 IST, `d` IST calendar days from today. */
const inDays = (d: number, hour = 11) => {
  const t = new Date(Date.now() + IST_MS + d * 86_400_000);
  t.setUTCHours(hour, 0, 0, 0);
  return new Date(t.getTime() - IST_MS).toISOString();
};
const istDate = (d: number) => new Date(Date.now() + IST_MS + d * 86_400_000).toISOString().slice(0, 10);

type Check = { key: string; status: string };
const statusOf = (checks: Check[], key: string) => checks.find((c) => c.key === key)?.status;
const hearingId = (body: { data: { id?: string; hearing?: { id: string } } }) => (body.data.hearing?.id ?? body.data.id) as string;

describe('readiness scoring rules', () => {
  it('weights add up to 100 and levels have fixed thresholds', () => {
    expect(Object.values(READINESS_WEIGHTS).reduce((a, b) => a + b, 0)).toBe(100);
    expect([levelOf(100), levelOf(85), levelOf(84), levelOf(60), levelOf(59)]).toEqual(['READY', 'READY', 'NEEDS_WORK', 'NEEDS_WORK', 'AT_RISK']);
    expect(levelOf(96, true)).toBe('AT_RISK'); // a failed critical check overrides the score
  });
});

describe('GET /preparation/hearings', () => {
  let owner: Session;
  let adv: Session;
  let outsider: Session;
  let foreign: Session;
  let readyCase: string;
  let bareCase: string;
  let readyHearing: string;
  let bareHearing: string;

  beforeAll(async () => {
    owner = await ownerAsLawyer(await registerFirm('PrepFirm'));
    adv = await addMember(owner, 'LAWYER', { lawyer: true });
    outsider = await addMember(owner, 'LAWYER', { lawyer: true, label: 'outsider' });
    foreign = await registerFirm('PrepForeign');
    const room = await globalCourtroom(owner);

    const client = await as(owner).post('/clients', { clientType: 'INDIVIDUAL', name: `Tanvi Rajagopal ${uid()}`, phone: '9876543210', consentRecorded: true });
    expect(client.status).toBe(201);
    readyCase = (await createCase(owner, client.body.data.id, { leadLawyerId: adv.lawyerProfileId })).id;
    for (const body of [
      { partyRole: 'PETITIONER', name: 'Tanvi Rajagopal', isOurClient: true },
      { partyRole: 'RESPONDENT', name: 'Synthetic Housing Board' },
    ]) {
      expect((await as(owner).post(`/cases/${readyCase}/parties`, body)).status).toBe(201);
    }
    const doc = await as(owner).upload('/documents', { caseId: readyCase, category: 'PLEADING', title: 'Writ petition' }, { name: 'wp.pdf', content: tinyPdf(), type: 'application/pdf' });
    expect(doc.status, JSON.stringify(doc.body)).toBe(201);
    const h1 = await as(owner).post('/hearings', {
      caseId: readyCase,
      startAt: inDays(4),
      hearingType: 'ARGUMENTS',
      purpose: 'Final arguments on admission',
      assignedLawyerId: adv.lawyerProfileId,
      courtId: room.courtId,
      courtLocationId: room.courtLocationId,
      courtroomId: room.courtroomId,
    });
    expect(h1.status, JSON.stringify(h1.body)).toBe(201);
    readyHearing = hearingId(h1.body);

    bareCase = (await createCase(owner, await createClient(owner))).id;
    const h2 = await as(owner).post('/hearings', { caseId: bareCase, startAt: inDays(2), hearingType: 'MENTION' });
    expect(h2.status, JSON.stringify(h2.body)).toBe(201);
    bareHearing = hearingId(h2.body);
  });

  it('scores a fully prepared hearing as READY, check by check', async () => {
    const res = await as(adv).get(`/preparation/hearings/${readyHearing}`);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toMatchObject({ score: 100, level: 'READY', hearing: { id: readyHearing, case: { id: readyCase } } });
    expect(res.body.data.checks).toHaveLength(10);
    expect(res.body.data.checks.every((c: Check) => c.status === 'pass')).toBe(true);
  });

  it('marks a bare hearing AT_RISK and says what is missing', async () => {
    const res = await as(owner).get(`/preparation/hearings/${bareHearing}`);
    expect(res.status).toBe(200);
    const { checks, level, score } = res.body.data;
    expect(level).toBe('AT_RISK');
    expect(score).toBe(64); // 100 − 20 − 8 − 2 − 2.5 − 2.5 − 1.5, rounded
    expect(statusOf(checks, 'advocate')).toBe('fail');
    expect(statusOf(checks, 'courtroom')).toBe('fail');
    expect(statusOf(checks, 'purpose')).toBe('warn');
    expect(statusOf(checks, 'parties')).toBe('warn');
    expect(statusOf(checks, 'documents')).toBe('warn');
    expect(statusOf(checks, 'clientContact')).toBe('warn');
  });

  it('counts open directions and tasks due by the hearing, an unrecorded earlier hearing and a diary clash', async () => {
    const direction = await as(owner).post(`/cases/${readyCase}/obligations`, { kind: 'COURT_DIRECTION', title: 'File rejoinder', dueDate: istDate(3) });
    expect(direction.status, JSON.stringify(direction.body)).toBe(201);
    // Due after the hearing: does not count against it.
    expect((await as(owner).post(`/cases/${readyCase}/obligations`, { kind: 'COURT_DIRECTION', title: 'Deposit costs', dueDate: istDate(20) })).status).toBe(201);
    expect((await as(owner).post('/tasks', { title: 'Prepare compilation', caseId: readyCase, dueDate: inDays(3) })).status).toBe(201);
    const past = await as(owner).post('/hearings', { caseId: readyCase, startAt: inDays(-3), hearingType: 'MENTION', purpose: 'Mention' });
    expect(past.status, JSON.stringify(past.body)).toBe(201);
    const clash = await as(owner).post('/hearings', {
      caseId: bareCase,
      startAt: new Date(new Date(inDays(4)).getTime() + 15 * 60_000).toISOString(),
      hearingType: 'MENTION',
      assignedLawyerId: adv.lawyerProfileId,
      allowConflicts: true,
      conflictOverrideReason: 'Junior to seek a pass-over',
    });
    expect(clash.status, JSON.stringify(clash.body)).toBe(201);

    const res = await as(adv).get(`/preparation/hearings/${readyHearing}`);
    const { checks, score, level } = res.body.data;
    expect(statusOf(checks, 'directions')).toBe('fail');
    expect(statusOf(checks, 'tasks')).toBe('warn'); // due, not yet overdue
    expect(statusOf(checks, 'previousOutcome')).toBe('fail');
    expect(statusOf(checks, 'clash')).toBe('fail');
    expect(score).toBe(53); // 100 − 15 − 7.5 − 10 − 15 = 52.5, rounded
    expect(level).toBe('AT_RISK');
    expect(checks.find((c: Check & { detail: string }) => c.key === 'directions').detail).toMatch(/^1 direction/);

    // Recording the earlier outcome clears that check.
    expect((await as(owner).post(`/hearings/${hearingId(past.body)}/outcome`, { status: 'COMPLETED', outcomeSummary: 'Mentioned; listed for arguments' })).status).toBe(200);
    expect(statusOf((await as(adv).get(`/preparation/hearings/${readyHearing}`)).body.data.checks, 'previousOutcome')).toBe('pass');
  });

  it('lists upcoming hearings lowest score first, with counts, only on matters the caller can open', async () => {
    const all = await as(owner).get('/preparation/hearings?days=30');
    expect(all.status).toBe(200);
    const levels = all.body.data.map((r: { level: string }) => r.level);
    expect(levels[0]).toBe('AT_RISK');
    expect(all.body.meta.counts.AT_RISK + all.body.meta.counts.NEEDS_WORK + all.body.meta.counts.READY).toBe(all.body.data.length);
    const ids = all.body.data.map((r: { hearing: { id: string } }) => r.hearing.id);
    expect(ids).toEqual(expect.arrayContaining([readyHearing, bareHearing]));

    const mine = await as(adv).get('/preparation/hearings?days=30&mine=true');
    expect(mine.body.data.every((r: { hearing: { advocate: string | null } }) => r.hearing.advocate !== null)).toBe(true);
    expect((await as(outsider).get('/preparation/hearings?days=30')).body.data).toHaveLength(0);
    expect((await as(outsider).get(`/preparation/hearings/${readyHearing}`)).status).toBe(404);
    expect((await as(foreign).get(`/preparation/hearings/${readyHearing}`)).status).toBe(404);
    expect((await as(owner).get('/preparation/hearings?days=31')).status).toBe(400);
  });
});
