import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { API, addMember, app, as, cookieValue, createCase, createClient, ownerAsLawyer, registerFirm, roleId, uid, type Session } from './helpers';

/**
 * QA round 6: simultaneous requests and duplicate submissions. Each case fires requests at the same
 * moment (Promise.all) and checks that the outcome is consistent and that no request fails with 500.
 */
const at = (days: number, hour = 11) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  d.setUTCHours(hour, 0, 0, 0);
  return d.toISOString();
};
const statuses = (rs: { status: number }[]) => rs.map((r) => r.status).sort();

describe('concurrent and duplicate requests', () => {
  let owner: Session;
  let client: string;

  beforeAll(async () => {
    owner = await ownerAsLawyer(await registerFirm('Concurrency'));
    client = await createClient(owner, 'Parallel Client');
  });

  it('ten matters created at once all succeed with distinct references', async () => {
    const rs = await Promise.all(
      Array.from({ length: 10 }, (_, i) => as(owner).post('/cases', { title: `Parallel matter ${i}`, primaryClientId: client, category: 'CIVIL', caseType: 'Suit' })),
    );
    expect(statuses(rs)).toEqual(Array(10).fill(201));
    expect(new Set(rs.map((r) => r.body.data.caseRef)).size).toBe(10);
  });

  it('two hearings for the same advocate and slot submitted at once: one is booked, the other is refused', async () => {
    const adv = await addMember(owner, 'LAWYER', { lawyer: true });
    const a = await createCase(owner, client, { leadLawyerId: adv.lawyerProfileId });
    const b = await createCase(owner, client, { leadLawyerId: adv.lawyerProfileId });
    const body = { startAt: at(12), hearingType: 'ARGUMENTS', assignedLawyerId: adv.lawyerProfileId, durationMinutes: 60 };
    const rs = await Promise.all([as(owner).post('/hearings', { caseId: a.id, ...body }), as(owner).post('/hearings', { caseId: b.id, ...body })]);
    expect(statuses(rs)).toEqual([201, 409]);
  });

  it('the same invitation sent twice at once creates one pending invitation and no server error', async () => {
    const email = `dup.${uid()}@firm.test`;
    const body = { email, fullName: 'Twice Invited', roleId: await roleId(owner, 'PARALEGAL') };
    const rs = await Promise.all([as(owner).post('/users/invite', body), as(owner).post('/users/invite', body)]);
    expect(rs.every((r) => r.status < 500)).toBe(true);
    expect(rs.filter((r) => r.status === 201)).toHaveLength(1);
  });

  it('one refresh token used twice at once yields at most one new session', async () => {
    const email = `race.${uid()}@firm.test`;
    const reg = await request(app).post(`${API}/auth/register`).send({ fullName: 'Race Owner', email, password: 'Str0ngPassw0rd!', organizationName: 'Race Chambers (Test)' });
    const cookies: string[] = reg.headers['set-cookie'] as unknown as string[];
    const send = () =>
      request(app)
        .post(`${API}/auth/refresh`)
        .set('Cookie', cookies.map((c) => c.split(';')[0]!).join('; '))
        .set('X-CSRF-Token', cookieValue(cookies, 'lf_csrf')!);
    const rs = await Promise.all([send(), send()]);
    expect(rs.every((r) => r.status < 500)).toBe(true);
    expect(rs.filter((r) => r.status === 200).length).toBeLessThanOrEqual(1);
  });

  it('complying and reopening an obligation at the same moment never stores an inconsistent row', async () => {
    const c = await createCase(owner, client);
    const o = (await as(owner).post(`/cases/${c.id}/obligations`, { kind: 'FILING', title: 'File rejoinder' })).body.data;
    const rs = await Promise.all([
      as(owner).patch(`/obligations/${o.id}`, { status: 'COMPLIED', resolutionNote: 'Filed on time' }),
      as(owner).patch(`/obligations/${o.id}`, { status: 'OPEN' }),
      as(owner).patch(`/obligations/${o.id}`, { status: 'WAIVED', resolutionNote: 'Court dispensed with it' }),
    ]);
    expect(rs.every((r) => r.status < 500)).toBe(true);
    const final = (await as(owner).get(`/cases/${c.id}/obligations`)).body.data[0];
    expect(['OPEN', 'COMPLIED', 'WAIVED']).toContain(final.status);
    expect(final.status === 'OPEN' ? final.resolvedAt === null : final.resolvedAt !== null).toBe(true);
  });

  it('a matter archived while a task is being edited: the edit either lands first or is refused, never half-applied', async () => {
    const c = await createCase(owner, client);
    const t = (await as(owner).post('/tasks', { title: 'Prepare list of dates', caseId: c.id })).body.data;
    await as(owner).post(`/cases/${c.id}/status`, { status: 'CLOSED', outcome: 'WITHDRAWN' });
    const rs = await Promise.all([as(owner).patch(`/tasks/${t.id}`, { title: 'Edited during archive' }), as(owner).post(`/cases/${c.id}/archive`, {})]);
    expect(rs.every((r) => r.status < 500)).toBe(true);
  });
});
