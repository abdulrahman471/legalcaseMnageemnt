import type { APIRequestContext } from '@playwright/test';
import { apiToken, expect, signIn, stamp, test, USERS } from './fixtures';

async function apiPost<T>(request: APIRequestContext, token: string, path: string, data: unknown): Promise<T> {
  const res = await request.post(`/api/v1${path}`, { headers: { Authorization: `Bearer ${token}` }, data });
  expect(res.status(), `POST ${path}: ${await res.text()}`).toBeLessThan(300);
  return (await res.json()).data as T;
}

const IST_MS = 330 * 60_000;
const inDays = (d: number, hour = 11) => {
  const t = new Date(Date.now() + IST_MS + d * 86_400_000);
  t.setUTCHours(hour, 0, 0, 0);
  return new Date(t.getTime() - IST_MS).toISOString();
};

/** Conflict-of-interest check before taking a matter, and the preparation card on a hearing. */
test('practice tools: a conflict is flagged before intake; a hearing shows its preparation checklist', async ({ page, request, problems }) => {
  test.setTimeout(120_000);
  const s = stamp();
  const token = await apiToken(request, USERS.owner);
  const client = await apiPost<{ id: string }>(request, token, '/clients', { clientType: 'INDIVIDUAL', name: `Synthetic Existing Client ${s}`, consentRecorded: true });
  const kase = await apiPost<{ id: string }>(request, token, '/cases', {
    title: `Synthetic Tenancy Dispute ${s}`,
    primaryClientId: client.id,
    category: 'CIVIL',
    caseType: 'Eviction suit',
  });
  const created = await apiPost<{ id?: string; hearing?: { id: string } }>(request, token, '/hearings', { caseId: kase.id, startAt: inDays(3), hearingType: 'MENTION' });
  const hearingId = created.hearing?.id ?? created.id!;

  await signIn(page, USERS.owner);
  await page.goto('/clients/conflict-check');
  await page.getByLabel('Name 1', { exact: true }).fill(`Synthetic Existing Client ${s}`);
  await page.getByLabel('Role in the new matter', { exact: true }).selectOption({ label: 'Other side' });
  await page.getByRole('button', { name: 'Run conflict check' }).click();
  const result = page.getByRole('region').filter({ has: page.locator('#cc-result') });
  await expect(result.getByText('Conflict', { exact: true }).first()).toBeVisible();
  await expect(result.getByText(/advocate must review/).first()).toBeVisible();

  await page.goto(`/hearings/${hearingId}`);
  await expect(page.getByText('Preparation', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('img', { name: /Preparation score \d+ out of 100/ })).toBeVisible();
  await expect(page.getByText('Advocate assigned')).toBeVisible();
  await expect(page.getByText('At risk').filter({ visible: true }).first()).toBeVisible();

  expect(problems.list).toEqual([]);
});
