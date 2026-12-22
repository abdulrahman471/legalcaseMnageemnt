import { expect, signIn, test, USERS } from './fixtures';

/** BL-F10: direct URLs to pages a role cannot use show a 403 page, never a blank or broken screen. */
test('general staff: forbidden pages show the 403 page; unknown pages show 404', async ({ page, problems }) => {
  await signIn(page, USERS.staff);
  // Sidebar only offers what the role can use.
  await expect(page.getByRole('link', { name: 'Clients' })).toHaveCount(0);
  for (const path of ['/clients', '/cases', '/documents', '/audit']) {
    await page.goto(path);
    await expect(page.getByText('Your role does not include access to this page.'), path).toBeVisible();
  }
  await page.getByRole('link', { name: 'Go to your home page' }).click();
  await expect(page).not.toHaveURL(/\/audit$/);
  await page.goto('/no-such-page');
  await expect(page.getByText('This page does not exist.')).toBeVisible();
  // The guard is client-side; the API refusals never happen because no request is made.
  expect(problems.list).toEqual([]);
});

test('signing in lands on a page the role can open', async ({ page }) => {
  await signIn(page, USERS.staff);
  await expect(page.getByText('Your role does not include access to this page.')).toHaveCount(0);
  await expect(page.locator('h1').first()).not.toBeEmpty();
});
