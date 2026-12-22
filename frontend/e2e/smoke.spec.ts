import { expect, signIn, test, USERS } from './fixtures';

/** Every Release 1 screen renders its heading with real data and no console, page or API errors. */
const ROUTES: [string, RegExp][] = [
  ['/dashboard', /./],
  ['/clients', /Clients/],
  ['/cases', /Cases/],
  ['/hearings', /Hearings/],
  ['/calendar', /calendar/i],
  ['/documents', /Documents/],
  ['/tasks', /Tasks/],
  ['/tasks?view=list', /Tasks/],
  ['/team', /Advocates|Team/],
  ['/courts', /Court/],
  ['/audit', /Audit/],
  ['/notifications', /Notifications/],
  ['/settings', /Settings|Profile/],
  ['/settings/security', /Settings|Security/],
  ['/settings/access', /Settings|access/i],
  ['/settings/organization', /Settings|Firm|Organi/],
  ['/settings/members', /Settings|Members/],
  ['/settings/roles', /Settings|Roles/],
];

test('every Release 1 page renders without errors (firm owner)', async ({ page, problems }) => {
  // 24 page loads in one test: allow 3 minutes so the phone/tablet projects (PW_DEVICES=1) fit too.
  test.setTimeout(180_000);
  await signIn(page, USERS.owner);
  for (const [path, heading] of ROUTES) {
    await page.goto(path);
    await expect(page.locator('h1').first(), path).toHaveText(heading);
    await expect(page.getByRole('alert').filter({ hasText: /could not load|something went wrong/i }), path).toHaveCount(0);
  }
  for (const list of ['/hearings?view=all', '/documents', '/team', '/courts', '/clients', '/cases']) {
    await page.goto(list);
    const prefix = list.split('?')[0]!.replace('/team', '/team');
    // Skip toolbar links such as /hearings/board, so a real record row is opened.
    const link = page.locator(`a[href^="${prefix}/"]:not([href^="${prefix}/board"]):not([href^="${prefix}/new"])`).first();
    await expect(link, `${list} has at least one row`).toBeVisible();
    await link.click();
    await expect(page.locator('h1').first()).not.toBeEmpty();
  }
  expect(problems.list).toEqual([]);
});

test('calendar month navigation keeps the URL in sync', async ({ page, problems }) => {
  await signIn(page, USERS.owner);
  await page.goto('/calendar');
  await page.getByRole('button', { name: 'Next month' }).click();
  await expect(page).toHaveURL(/[?&]m=\d{4}-\d{2}/);
  await page.getByRole('button', { name: 'Previous month' }).click();
  expect(problems.list).toEqual([]);
});
