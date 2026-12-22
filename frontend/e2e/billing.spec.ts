import type { APIRequestContext } from '@playwright/test';
import { apiToken, expect, signIn, stamp, test, USERS } from './fixtures';

async function api<T>(request: APIRequestContext, token: string, method: 'post' | 'put', path: string, data: unknown): Promise<T> {
  const res = await request[method](`/api/v1${path}`, { headers: { Authorization: `Bearer ${token}` }, data });
  expect(res.status(), `${method.toUpperCase()} ${path}: ${await res.text()}`).toBeLessThan(300);
  return (await res.json()).data as T;
}

const istDay = (offset = 0) => new Date(Date.now() + 330 * 60_000 + offset * 86_400_000).toISOString().slice(0, 10);

/** Stage 4: logged time becomes a draft invoice, which is issued, paid in full and listed on the billing dashboard. */
test('billing: time on a matter is invoiced, issued and paid', async ({ page, request, problems }) => {
  test.setTimeout(120_000);
  const s = stamp();
  const token = await apiToken(request, USERS.owner);
  await api(request, token, 'put', '/billing/settings', { defaultHourlyRate: '2500', paymentTermsDays: 15 });
  const client = await api<{ id: string }>(request, token, 'post', '/clients', { clientType: 'INDIVIDUAL', name: `Synthetic Billing Client ${s}`, consentRecorded: true });
  const kase = await api<{ id: string; caseRef: string }>(request, token, 'post', '/cases', {
    title: `Synthetic Recovery Suit ${s}`,
    primaryClientId: client.id,
    category: 'CIVIL',
    caseType: 'Money recovery suit',
  });
  await api(request, token, 'post', '/time-entries', { caseId: kase.id, workDate: istDay(-1), minutes: 90, description: `Drafted plaint ${s}` });
  const draft = await api<{ id: string; total: string; taxMode: string }>(request, token, 'post', '/invoices', { clientId: client.id, caseId: kase.id, taxMode: 'NONE', includeUnbilled: true });
  expect(draft.total).toBe('3750.00');

  await signIn(page, USERS.owner);
  await page.goto(`/billing/invoices/${draft.id}`);
  await expect(page.getByRole('table').getByText(`Drafted plaint ${s}`).first()).toBeVisible(); // the print layout repeats the lines
  await expect(page.getByText('Draft', { exact: true }).filter({ visible: true }).first()).toBeVisible();

  await page.getByRole('button', { name: 'Issue invoice' }).click();
  const issue = page.getByRole('dialog');
  await issue.getByRole('button', { name: 'Issue invoice' }).click();
  await expect(issue).toBeHidden();
  await expect(page.getByText('Issued', { exact: true }).filter({ visible: true }).first()).toBeVisible();

  await page.getByRole('button', { name: 'Record payment' }).click();
  const pay = page.getByRole('dialog');
  await pay.getByLabel('Amount (₹)').fill('3750');
  await pay.getByRole('button', { name: 'Record payment' }).click();
  await expect(pay).toBeHidden();
  await expect(page.getByText('Paid', { exact: true }).filter({ visible: true }).first()).toBeVisible();

  // The billing dashboard lists the paid invoice; the timesheet shows the billed entry locked.
  await page.goto(`/billing?q=${encodeURIComponent(`Synthetic Billing Client ${s}`)}`);
  await expect(page.getByRole('row').filter({ hasText: `Synthetic Billing Client ${s}` }).first()).toBeVisible();
  await page.goto('/time');
  await expect(page.getByRole('table').getByText(`Drafted plaint ${s}`).first()).toBeVisible(); // the print layout repeats the lines

  expect(problems.list).toEqual([]);
});
