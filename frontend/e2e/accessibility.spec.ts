import type { Page } from '@playwright/test';
import { DEMO_PASSWORD, expect, signIn, test, USERS } from './fixtures';

/**
 * Accessibility regression checks that need no extra package (QA round 6). They do NOT replace an
 * axe/WCAG audit; they lock in three basics: keyboard-only sign-in, an accessible name on every
 * visible form control, and dialogs that announce themselves and close with Escape.
 */
const PAGES = ['/dashboard', '/clients', '/cases', '/hearings', '/calendar', '/documents', '/tasks', '/compliance', '/team', '/courts', '/audit', '/settings'];

/** Visible inputs, selects and textareas without an accessible name (label, aria-label or aria-labelledby). */
async function unnamedControls(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('input, select, textarea'))) {
      const input = el as HTMLInputElement;
      if (input.type === 'hidden' || el.offsetParent === null) continue;
      const labelled =
        !!el.getAttribute('aria-label')?.trim() ||
        !!el.getAttribute('aria-labelledby') ||
        !!(input.labels && input.labels.length) ||
        !!el.getAttribute('title')?.trim();
      if (!labelled) out.push(`${el.tagName.toLowerCase()}[name=${input.name || '?'}][type=${input.type || '?'}] placeholder="${input.placeholder || ''}"`);
    }
    return out;
  });
}

test('sign-in works with the keyboard alone', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').focus();
  await page.keyboard.type(USERS.owner);
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Password')).toBeFocused();
  await page.keyboard.type(DEMO_PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20_000 });
});

test('every visible form control on the main pages has an accessible name', async ({ page }) => {
  await signIn(page, USERS.owner);
  const problems: string[] = [];
  for (const path of PAGES) {
    await page.goto(path);
    await expect(page.locator('h1').first()).toBeVisible();
    for (const c of await unnamedControls(page)) problems.push(`${path}: ${c}`);
  }
  expect(problems).toEqual([]);
});

test('a dialog opened from the keyboard is announced as a dialog and closes with Escape', async ({ page }) => {
  await signIn(page, USERS.owner);
  await page.goto('/clients');
  const add = page.getByRole('button', { name: /add client|new client/i }).first();
  await add.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAccessibleName(/.+/);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});
