import type { APIRequestContext } from '@playwright/test';
import { apiGet, apiToken, expect, signIn, stamp, test, USERS } from './fixtures';

async function apiPost<T>(
  request: APIRequestContext,
  token: string,
  path: string,
  data: unknown,
): Promise<T> {
  const res = await request.post(`/api/v1${path}`, { headers: { Authorization: `Bearer ${token}` }, data });
  expect(res.status(), `POST ${path}: ${await res.text()}`).toBeLessThan(300);
  return (await res.json()).data as T;
}

/**
 * Daily cause-list board + hearing filters: hearings set up through the API on a far-future day,
 * then read through the UI the way an advocate would on the morning of the hearing.
 */
test('daily board groups by court and hall, orders by item number; list filters by court', async ({
  page,
  request,
  problems,
}) => {
  test.setTimeout(120_000);
  const s = stamp();
  const token = await apiToken(request, USERS.owner);
  const court = (await apiGet<{ id: string; name: string }[]>(request, token, '/courts?limit=1'))[0]!;
  const client = await apiPost<{ id: string }>(request, token, '/clients', {
    clientType: 'INDIVIDUAL',
    name: `Synthetic Board Client ${s}`,
    consentRecorded: true,
  });
  const titles = [`Synthetic Board Matter B ${s}`, `Synthetic Board Matter A ${s}`];
  const day = `2032-0${1 + (parseInt(s, 36) % 9)}-${String(1 + (parseInt(s, 36) % 27)).padStart(2, '0')}`;
  // Item 12 is listed earlier in the day than item 3: the board must still read 3 before 12.
  for (const [i, title] of titles.entries()) {
    const kase = await apiPost<{ id: string }>(request, token, '/cases', {
      title,
      primaryClientId: client.id,
      category: 'CIVIL',
      caseType: 'Civil suit',
      courtId: court.id,
    });
    await apiPost(request, token, '/hearings', {
      caseId: kase.id,
      courtId: court.id,
      startAt: new Date(`${day}T${i === 0 ? '10:00' : '11:30'}:00+05:30`).toISOString(),
      hearingType: 'FIRST_HEARING',
      causeListItemNo: i === 0 ? '12' : '3',
      purpose: `Synthetic purpose ${i}`,
    });
  }

  await signIn(page, USERS.owner);
  await page.goto(`/hearings/board?d=${day}`);
  await expect(page.locator('h1')).toHaveText('Daily board');
  await expect(
    page.getByRole('heading', { level: 2, name: new RegExp(court.name.replace(/[()]/g, '.')) }),
  ).toBeVisible();
  const rows = page.locator('table tbody tr').filter({ hasText: s });
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('3');
  await expect(rows.nth(0)).toContainText(titles[1]!);
  await expect(rows.nth(1)).toContainText(titles[0]!);
  await expect(rows.nth(0)).toContainText('Not assigned');
  await expect(page.getByRole('button', { name: 'Print' })).toBeEnabled();

  // Day navigation keeps the date in the URL.
  await page.getByRole('button', { name: 'Next day' }).click();
  await expect(page).toHaveURL(/d=\d{4}-\d{2}-\d{2}/);
  await expect(page.locator('table tbody tr').filter({ hasText: s })).toHaveCount(0);

  // Hearings list: court filter is kept in the URL and narrows the list.
  await page.goto('/hearings?view=all');
  await page.locator('#filter-court').click();
  await page.getByRole('textbox', { name: 'Search options' }).fill(court.name.slice(0, 12));
  await page
    .getByRole('option', { name: new RegExp(court.name.slice(0, 12).replace(/[()]/g, '.'), 'i') })
    .first()
    .click();
  await expect(page).toHaveURL(new RegExp(`court=${court.id}`));
  await expect(page.getByRole('link', { name: /Daily board/ })).toBeVisible();

  expect(problems.list).toEqual([]);
});

/** BL-R1-01 + BL-R1-02 through the UI: duplicate warnings and the CNR helpers. */
test('duplicate client and CNR warnings; CNR copy and eCourts link', async ({
  page,
  request,
  problems,
  context,
}) => {
  test.setTimeout(120_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const s = stamp();
  const token = await apiToken(request, USERS.owner);
  const existing = await apiPost<{ id: string; name: string }>(request, token, '/clients', {
    clientType: 'INDIVIDUAL',
    name: `Synthetic Duplicate ${s}`,
    phone: '+91 90000 0' + String(parseInt(s, 36) % 10000).padStart(4, '0'),
    consentRecorded: true,
  });
  // Non-district layout (High Court style): accepted, with a soft hint in the form.
  const cnr = `HCBM01A0${String(parseInt(s, 36) % 10000000).padStart(7, '0')}6`.slice(0, 16);
  const kase = await apiPost<{ id: string; caseRef: string }>(request, token, '/cases', {
    title: `Synthetic CNR Matter ${s}`,
    primaryClientId: existing.id,
    category: 'CIVIL',
    caseType: 'Writ petition',
    cnrNumber: cnr,
  });

  await signIn(page, USERS.owner);

  // Client form: typing an existing client's name warns, without blocking.
  await page.goto('/clients');
  await page.getByRole('button', { name: 'New client' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name', { exact: false }).first().fill(`synthetic duplicate ${s}`);
  await expect(dialog.getByRole('status')).toContainText('may already exist');
  await expect(dialog.getByRole('link', { name: existing.name })).toHaveAttribute(
    'href',
    `/clients/${existing.id}`,
  );
  await expect(dialog.getByRole('button', { name: 'Create client' })).toBeEnabled();
  await dialog.getByRole('button', { name: 'Cancel' }).click();

  // Case form: the same CNR warns with a link to the matter; a non-district layout gets a soft hint.
  await page.goto('/cases');
  await page.getByRole('button', { name: 'Register case' }).first().click();
  const caseDialog = page.getByRole('dialog');
  await caseDialog.getByLabel('CNR number').fill(cnr.toLowerCase());
  await expect(caseDialog.getByText('Not the usual district-court layout')).toBeVisible();
  await expect(caseDialog.getByRole('status')).toContainText('may already have this matter');
  await expect(caseDialog.getByRole('link', { name: new RegExp(kase.caseRef) })).toBeVisible();
  await caseDialog.getByRole('button', { name: 'Cancel' }).click();

  // Case detail: copy the CNR; the eCourts link opens the official portal in a new tab.
  await page.goto(`/cases/${kase.id}`);
  await page.getByRole('button', { name: 'Copy CNR' }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(cnr);
  const portal = page.getByRole('link', { name: /eCourts/ });
  await expect(portal).toHaveAttribute('href', 'https://services.ecourts.gov.in/');
  await expect(portal).toHaveAttribute('target', '_blank');
  await expect(portal).toHaveAttribute('rel', /noopener/);

  expect(problems.list).toEqual([]);
});

/** Calendar file export downloads a real iCalendar file (minimal detail by default). */
test('calendar export downloads an .ics file for the month', async ({ page, problems }) => {
  await signIn(page, USERS.owner);
  await page.goto('/calendar?m=2026-12');
  await page.getByRole('button', { name: /Export/ }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /case numbers only/ }).click()]);
  expect(download.suggestedFilename()).toBe('lexflow-hearings-2026-12-01.ics');
  const body = await (await download.createReadStream()).toArray();
  const text = Buffer.concat(body).toString('utf8');
  expect(text.startsWith('BEGIN:VCALENDAR')).toBe(true);
  expect(text).toContain('BEGIN:VEVENT');
  expect(text).not.toContain('Suresh Gupta'); // seed party name stays out of the minimal export
  expect(problems.list).toEqual([]);
});
