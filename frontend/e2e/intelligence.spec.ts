import type { APIRequestContext } from '@playwright/test';
import { apiGet, apiToken, expect, signIn, stamp, test, USERS } from './fixtures';

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

async function apiPost<T>(request: APIRequestContext, token: string, path: string, data: unknown): Promise<T> {
  const res = await request.post(`/api/v1${path}`, { headers: auth(token), data });
  expect(res.status(), `POST ${path}: ${await res.text()}`).toBeLessThan(300);
  return (await res.json()).data as T;
}

/**
 * Matter intelligence through the UI: a synthetic TXT file uploaded to a new matter is read by the
 * background worker, shows as searchable, and a phrase from it is found with its page reference.
 * The AI provider is not configured in E2E, so "Ask the documents" is only checked for rendering.
 */
test('intelligence tab: uploaded text becomes searchable with a page reference', async ({ page, request, problems }) => {
  test.setTimeout(150_000);
  const s = stamp();
  const token = await apiToken(request, USERS.owner);
  const court = (await apiGet<{ id: string }[]>(request, token, '/courts?limit=1'))[0]!;
  const client = await apiPost<{ id: string }>(request, token, '/clients', {
    clientType: 'INDIVIDUAL',
    name: `Synthetic Intelligence Client ${s}`,
    consentRecorded: true,
  });
  const kase = await apiPost<{ id: string }>(request, token, '/cases', {
    title: `Synthetic Intelligence Matter ${s}`,
    primaryClientId: client.id,
    category: 'CIVIL',
    caseType: 'Civil suit',
    courtId: court.id,
  });

  // A unique word so the search can only match this file.
  const marker = `zephyrine${s}`;
  const text = [
    'SYNTHETIC LEGAL NOTICE (fictional, for testing only)',
    `The notice dated 05.01.2025 demanded payment within fifteen days. Reference word: ${marker}.`,
    'No reply was received.',
  ].join('\n');
  const title = `Synthetic notice ${s}`;
  const up = await request.post('/api/v1/documents', {
    headers: auth(token),
    multipart: { caseId: kase.id, category: 'CORRESPONDENCE', title, file: { name: `notice-${s}.txt`, mimeType: 'text/plain', buffer: Buffer.from(text, 'utf8') } },
  });
  expect(up.status(), await up.text()).toBe(201);

  // Wait for the worker beside the API (polls every 5 s) to finish reading the file.
  await expect
    .poll(
      async () => {
        const st = await apiGet<{ documents: { title: string; status: string }[] }>(request, token, `/intelligence/cases/${kase.id}/extraction`);
        return st.documents.find((d) => d.title === title)?.status ?? 'NONE';
      },
      { timeout: 90_000, intervals: [2_000] },
    )
    .toBe('COMPLETED');

  await signIn(page, USERS.owner);
  await page.goto(`/cases/${kase.id}`);
  await page.getByRole('tab', { name: 'Intelligence' }).click();

  // Reading status lists the document as searchable.
  await page.getByRole('tab', { name: 'Reading status' }).click();
  await expect(page.getByText(title).first()).toBeVisible();
  await expect(page.getByText('Searchable').first()).toBeVisible();

  // Search finds the marker and names the document and its page.
  await page.getByRole('tab', { name: 'Search' }).click();
  await expect(page.getByText('Search 1 document')).toBeVisible();
  await page.getByPlaceholder(/Search the text of this matter/).fill(marker);
  const hit = page.getByRole('listitem').filter({ hasText: title });
  await expect(hit).toBeVisible({ timeout: 15_000 });
  await expect(hit.getByText(/^(Page|Section) 1$/)).toBeVisible();
  await expect(hit.locator('mark')).toContainText(marker);

  // A phrase that is not there gives an honest empty state.
  await page.getByPlaceholder(/Search the text of this matter/).fill(`absent${s}word`);
  await expect(page.getByText('No matches')).toBeVisible();

  // The chronology picks up the date written in the document.
  await page.getByRole('tab', { name: 'Chronology' }).click();
  await expect(page.getByText(/2025/).first()).toBeVisible();

  // Ask the documents renders; with no AI provider configured it must not offer a working send.
  await page.getByRole('tab', { name: 'Ask the documents' }).click();
  await expect(page.getByText('Answers need an advocate’s approval')).toBeVisible();
  await expect(page.getByText('No answers yet')).toBeVisible();
  await expect(page.getByLabel('Question')).toHaveCount(0);

  expect(problems.list).toEqual([]);
});
