import type { APIRequestContext } from '@playwright/test';
import { apiGet, apiToken, expect, signIn, stamp, test, USERS } from './fixtures';

async function apiPost<T>(request: APIRequestContext, token: string, path: string, data: unknown): Promise<T> {
  const res = await request.post(`/api/v1${path}`, { headers: { Authorization: `Bearer ${token}` }, data });
  expect(res.status(), `POST ${path}: ${await res.text()}`).toBeLessThan(300);
  return (await res.json()).data as T;
}

/** Roadmap 54/60: record a court direction on a matter, see it overdue in the register, then comply with it. */
test('compliance: a court direction is recorded, flagged overdue in the register and marked complied', async ({ page, request, problems }) => {
  test.setTimeout(120_000);
  const s = stamp();
  const token = await apiToken(request, USERS.owner);
  const court = (await apiGet<{ id: string }[]>(request, token, '/courts?limit=1'))[0]!;
  const client = await apiPost<{ id: string }>(request, token, '/clients', { clientType: 'INDIVIDUAL', name: `Synthetic Compliance Client ${s}`, consentRecorded: true });
  const kase = await apiPost<{ id: string; caseRef: string }>(request, token, '/cases', {
    title: `Synthetic Compliance Matter ${s}`,
    primaryClientId: client.id,
    category: 'CIVIL',
    caseType: 'Civil suit',
    courtId: court.id,
  });
  const direction = `Deposit costs of Rs 2,000 (${s})`;

  await signIn(page, USERS.owner);
  await page.goto(`/cases/${kase.id}?tab=compliance`);
  await expect(page.getByText('No obligations recorded')).toBeVisible();
  await page.getByRole('button', { name: 'Add obligation' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('What must be done').fill(direction);
  await dialog.getByLabel('Reference').fill(`IA ${s}/2025`);
  await dialog.getByLabel('Order or objection date').fill('2025-01-05');
  await dialog.getByLabel('Due date').fill('2025-01-20');
  await dialog.getByRole('button', { name: 'Add obligation' }).click();
  await expect(dialog).toBeHidden();
  const card = page.getByRole('region', { name: 'Open obligations' });
  await expect(card.getByText(direction)).toBeVisible();
  await expect(card.getByText('Overdue')).toBeVisible();

  // The firm register lists it under "Overdue only".
  await page.goto('/compliance');
  await page.getByLabel('Overdue only').check();
  await expect(page.getByRole('row').filter({ hasText: direction })).toBeVisible();
  await page.getByRole('link', { name: kase.caseRef }).first().click();

  // Comply: a note is enough; the server records who and when.
  await page.getByRole('button', { name: 'Mark complied' }).first().click();
  const resolve = page.getByRole('dialog');
  await resolve.getByLabel('How it was complied with').fill('Costs deposited; challan on file');
  await resolve.getByRole('button', { name: 'Mark complied' }).click();
  await expect(resolve).toBeHidden();
  const resolved = page.getByRole('region', { name: 'Resolved obligations' });
  await expect(resolved.getByText(direction)).toBeVisible();
  await expect(resolved.getByText(/Complied by .*Costs deposited/)).toBeVisible();

  expect(problems.list).toEqual([]);
});
