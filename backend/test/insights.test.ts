import { describe, expect, it } from 'vitest';
import { as, createCase, createClient, ownerAsLawyer, registerFirm, type Session } from './helpers';

/** "Needs attention" checks: deterministic, access-scoped, firm-isolated. */
const inDays = (d: number, h = 10) => {
  const t = new Date(Date.now() + d * 86_400_000);
  t.setUTCHours(h - 5, 30, 0, 0); // h:00 IST
  return t.toISOString();
};

async function hearing(s: Session, caseId: string, startAt: string, extra: Record<string, unknown> = {}) {
  const res = await as(s).post('/hearings', { caseId, startAt, hearingType: 'MENTION', durationMinutes: 60, ...extra });
  if (res.status !== 201) throw new Error(`Hearing failed (${res.status}): ${JSON.stringify(res.body)}`);
  return res.body.data.hearing.id as string;
}

type Item = { code: string; severity: string; count: number; links: { id: string; caseId: string | null }[] };
const byCode = (items: Item[], code: string) => items.find((i) => i.code === code);

describe('Insights (needs attention)', () => {
  it('flags missing outcomes, double-booked advocates, unassigned hearings and overdue tasks, for the firm and per matter', async () => {
    const owner = await ownerAsLawyer(await registerFirm('InsA'));
    const other = await registerFirm('InsB');
    const client = await createClient(owner);
    const a = await createCase(owner, client);
    const b = await createCase(owner, client);

    const past = await hearing(owner, a.id, inDays(-2));
    const clash1 = await hearing(owner, a.id, inDays(3), { assignedLawyerId: owner.lawyerProfileId });
    const clash2 = await hearing(owner, b.id, inDays(3), {
      assignedLawyerId: owner.lawyerProfileId,
      allowConflicts: true,
      conflictOverrideReason: 'Synthetic clash for the insights test',
    });
    const unassigned = await hearing(owner, b.id, inDays(5));
    const task = await as(owner).post('/tasks', { title: 'Synthetic overdue task', caseId: b.id, dueDate: inDays(-10) });
    expect(task.status, JSON.stringify(task.body)).toBe(201);

    const firm = await as(owner).get('/insights');
    expect(firm.status).toBe(200);
    const items = firm.body.data.items as Item[];

    expect(byCode(items, 'HEARING_OUTCOME_MISSING')?.links.map((l) => l.id)).toContain(past);
    expect(byCode(items, 'HEARING_CLASH')).toMatchObject({ severity: 'high', count: 2 });
    expect(byCode(items, 'HEARING_CLASH')!.links.map((l) => l.id).sort()).toEqual([clash1, clash2].sort());
    expect(byCode(items, 'HEARING_UNASSIGNED')!.links.map((l) => l.id)).toContain(unassigned);
    expect(byCode(items, 'TASK_OVERDUE')).toMatchObject({ severity: 'high', count: 1 });
    // High severity first.
    const order = items.map((i) => i.severity);
    expect([...order].sort((x, y) => ['high', 'medium', 'low'].indexOf(x) - ['high', 'medium', 'low'].indexOf(y))).toEqual(order);

    // One matter: only its own records.
    const onlyA = (await as(owner).get(`/insights?caseId=${a.id}`)).body.data.items as Item[];
    expect(onlyA.flatMap((i) => i.links.map((l) => l.caseId)).every((id) => id === a.id)).toBe(true);
    expect(byCode(onlyA, 'TASK_OVERDUE')).toBeUndefined();
    expect(byCode(onlyA, 'HEARING_CLASH')).toBeUndefined(); // the other half of the clash is in matter B

    // Recording the outcome clears the first check.
    const outcome = await as(owner).post(`/hearings/${past}/outcome`, { status: 'COMPLETED', outcomeSummary: 'Arguments heard' });
    expect(outcome.status, JSON.stringify(outcome.body)).toBe(200);
    const after = (await as(owner).get('/insights')).body.data.items as Item[];
    expect(byCode(after, 'HEARING_OUTCOME_MISSING')?.links.map((l) => l.id) ?? []).not.toContain(past);

    // Another firm sees none of it and cannot probe a matter id.
    const otherItems = (await as(other).get('/insights')).body.data.items as Item[];
    expect(otherItems).toEqual([]);
    expect((await as(other).get(`/insights?caseId=${a.id}`)).status).toBe(404);
    expect((await as(owner).get('/insights?caseId=not-a-uuid')).status).toBe(400);
  });
});
