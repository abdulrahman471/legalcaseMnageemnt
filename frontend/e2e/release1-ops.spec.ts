import type { APIRequestContext } from '@playwright/test';
import { apiGet, apiToken, expect, signIn, stamp, test, USERS } from './fixtures';

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

async function apiPost<T>(request: APIRequestContext, token: string, path: string, data: unknown): Promise<T> {
  const res = await request.post(`/api/v1${path}`, { headers: auth(token), data });
  expect(res.status(), `POST ${path}: ${await res.text()}`).toBeLessThan(300);
  return (await res.json()).data as T;
}

const pdf = (label: string) => Buffer.from(`%PDF-1.4\n% ${label}\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n`, 'latin1');

/** A far-future IST day derived from the run stamp, so reruns do not collide with seed hearings. */
const futureDay = (s: string, year: number) => `${year}-0${1 + (parseInt(s, 36) % 9)}-${String(1 + (parseInt(s, 36) % 27)).padStart(2, '0')}`;

async function matterWithHearing(request: APIRequestContext, token: string, s: string, label: string, year: number) {
  const client = await apiPost<{ id: string }>(request, token, '/clients', { clientType: 'INDIVIDUAL', name: `Synthetic ${label} Client ${s}`, consentRecorded: true });
  const kase = await apiPost<{ id: string; caseRef: string }>(request, token, '/cases', {
    title: `Synthetic ${label} Matter ${s}`,
    primaryClientId: client.id,
    category: 'CIVIL',
    caseType: 'Civil suit',
  });
  const hearing = await apiPost<{ hearing?: { id: string }; id?: string }>(request, token, '/hearings', {
    caseId: kase.id,
    startAt: new Date(`${futureDay(s, year)}T10:30:00+05:30`).toISOString(),
    hearingType: 'FIRST_HEARING',
  });
  return { kase, hearingId: (hearing.hearing?.id ?? hearing.id)! };
}

/** BL-R1-03 + BL-R1-06 through the UI: "next date awaited", then closing with the checklist. */
test('adjourn with next date awaited, then close the matter with the closure checklist', async ({ page, request, problems }) => {
  test.setTimeout(120_000);
  const s = stamp();
  const token = await apiToken(request, USERS.owner);
  const { kase, hearingId } = await matterWithHearing(request, token, s, 'Closure', 2033);
  const later = await apiPost<{ hearing?: { id: string }; id?: string }>(request, token, '/hearings', {
    caseId: kase.id,
    startAt: new Date(`${futureDay(s, 2034)}T11:00:00+05:30`).toISOString(),
    hearingType: 'ARGUMENTS',
  });
  const laterId = (later.hearing?.id ?? later.id)!;

  await signIn(page, USERS.owner);
  await page.goto(`/hearings/${hearingId}`);
  await page.getByRole('button', { name: 'Record outcome' }).click();
  const outcome = page.getByRole('dialog');
  await outcome.getByLabel('Adjourned to a next date').check();
  await outcome.getByLabel('Reason for adjournment').fill('Presiding officer on leave (synthetic)');
  await outcome.getByLabel(/Next date awaited/).check();
  await expect(outcome.getByLabel('Next date of hearing (IST)')).toBeDisabled();
  await outcome.getByRole('button', { name: 'Record outcome' }).click();
  await expect(outcome).toBeHidden();
  const adjourned = await apiGet<{ status: string; followUps: unknown[] }>(request, token, `/hearings/${hearingId}`);
  expect(adjourned.status).toBe('ADJOURNED');
  expect(adjourned.followUps).toHaveLength(0);

  await page.goto(`/cases/${kase.id}`);
  await page.getByRole('button', { name: 'Change status' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('New status').selectOption('CLOSED');
  await dialog.getByLabel('Outcome').selectOption('SETTLED');
  const cancel = dialog.getByLabel(/Cancel the future hearing/);
  await expect(cancel).not.toBeChecked();
  await cancel.check();
  await dialog.getByRole('button', { name: /Change status|Close matter|Save|Confirm/ }).last().click();
  await expect(page.getByRole('button', { name: 'Archive matter' })).toBeVisible();
  await page.getByRole('button', { name: 'Not now' }).click();

  expect((await apiGet<{ status: string }>(request, token, `/hearings/${laterId}`)).status).toBe('CANCELLED');
  expect((await apiGet<{ status: string }>(request, token, `/cases/${kase.id}`)).status).toBe('CLOSED');
  expect(problems.list).toEqual([]);
});

/** BL-R1-05 through the UI: upload a new version, see the history, delete and restore. */
test('document: new version, version history, recently deleted and restore', async ({ page, request, problems }) => {
  test.setTimeout(120_000);
  const s = stamp();
  const token = await apiToken(request, USERS.owner);
  const { kase } = await matterWithHearing(request, token, s, 'Docs', 2035);
  const title = `Synthetic plaint ${s}`;
  const up = await request.post('/api/v1/documents', {
    headers: auth(token),
    multipart: { caseId: kase.id, category: 'PLEADING', title, file: { name: `plaint-${s}.pdf`, mimeType: 'application/pdf', buffer: pdf(`v1 ${s}`) } },
  });
  expect(up.status(), await up.text()).toBe(201);
  const docId = (await up.json()).data.id as string;

  await signIn(page, USERS.owner);
  await page.goto(`/documents/${docId}`);
  await page.getByRole('button', { name: 'Upload new version' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('input[type="file"]').setInputFiles({ name: `plaint-${s}-amended.pdf`, mimeType: 'application/pdf', buffer: pdf(`v2 ${s}`) });
  await dialog.getByRole('button', { name: /Upload/ }).last().click();
  await expect(dialog).toBeHidden();
  const versions = await apiGet<{ versionNumber: number }[]>(request, token, `/documents/${docId}/versions`);
  expect(versions.map((v) => v.versionNumber)).toEqual([2, 1]);
  await expect(page.getByText('Version history')).toBeVisible();
  await expect(page.getByText(`plaint-${s}-amended.pdf`).first()).toBeVisible();

  expect((await request.delete(`/api/v1/documents/${docId}`, { headers: auth(token) })).status()).toBeLessThan(300);
  await page.goto('/documents?view=deleted');
  const row = page.getByRole('row').filter({ hasText: title });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: /Restore/ }).click();
  await expect(page.getByText(`Restored “${title}”`)).toBeVisible();
  expect((await apiGet<{ id: string }>(request, token, `/documents/${docId}`)).id).toBe(docId);
  expect(problems.list).toEqual([]);
});

/** BL-R1-07 through the UI: the handover dialog previews the work and guards the confirm button. */
test('advocate handover dialog shows the preview and needs a target', async ({ page, request, problems }) => {
  const token = await apiToken(request, USERS.owner);
  const lawyers = await apiGet<{ id: string; fullName: string }[]>(request, token, '/lawyers');
  const from = lawyers.find((l) => l.fullName === 'Kavya Iyer') ?? lawyers[0]!;
  await signIn(page, USERS.owner);
  await page.goto(`/team/${from.id}`);
  await page.getByRole('button', { name: 'Hand over work' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: `Hand over ${from.fullName}'s work` })).toBeVisible();
  await expect(dialog.getByText(/matter/i).first()).toBeVisible();
  // No target chosen yet: confirming is disabled (nothing is moved by this test).
  await expect(dialog.getByRole('button', { name: /^Hand over/ })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  expect(problems.list).toEqual([]);
});
