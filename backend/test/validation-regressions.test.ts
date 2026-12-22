import { describe, expect, it } from 'vitest';
import { as, createCase, createClient, ownerAsLawyer, registerFirm } from './helpers';

/**
 * Regression (found 2026-12-22 in the UI): `z.coerce.date()` turns null into 1 Jan 1970, so a task
 * saved with "no due date" was stored as due on 1970-01-01 and shown as overdue.
 */
describe('date fields: null means "no date", never 1 Jan 1970', () => {
  it('a task created or edited with dueDate null has no due date and is not overdue', async () => {
    const A = await ownerAsLawyer(await registerFirm('DatesA'));
    const created = await as(A).post('/tasks', { title: 'Synthetic task without a date', dueDate: null });
    expect(created.status).toBe(201);
    expect(created.body.data.dueDate).toBeNull();

    const dated = await as(A).patch(`/tasks/${created.body.data.id}`, { dueDate: '2031-05-01T12:30:00.000Z' });
    expect(dated.body.data.dueDate).toBe('2031-05-01T12:30:00.000Z');
    const cleared = await as(A).patch(`/tasks/${created.body.data.id}`, { dueDate: null });
    expect(cleared.status).toBe(200);
    expect(cleared.body.data.dueDate).toBeNull();

    const dash = await as(A).get('/dashboard');
    expect(dash.body.data.kpis.myOverdueTasks ?? 0).toBe(0);
  });

  it('a required date/time (hearing start) rejects null and empty instead of storing 1970', async () => {
    const A = await ownerAsLawyer(await registerFirm('DatesB'));
    const { id: caseId } = await createCase(A, await createClient(A));
    for (const startAt of [null, '']) {
      const res = await as(A).post('/hearings', { caseId, startAt, hearingType: 'FIRST_HEARING' });
      expect(res.status, `startAt=${JSON.stringify(startAt)}`).toBe(400);
    }
  });

  it('a case filing date can be cleared with null', async () => {
    const A = await ownerAsLawyer(await registerFirm('DatesC'));
    const { id } = await createCase(A, await createClient(A), { filingDate: '2026-01-15' });
    const res = await as(A).patch(`/cases/${id}`, { filingDate: null });
    expect(res.status).toBe(200);
    expect(res.body.data.filingDate).toBeNull();
  });
});
