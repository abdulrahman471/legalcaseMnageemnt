import { test as base, expect, type APIRequestContext, type Page } from '@playwright/test';

/** SYNTHETIC demo accounts created by `pnpm --filter @lexflow/backend db:seed` (fictional firms). */
export const DEMO_PASSWORD = process.env.E2E_DEMO_PASSWORD ?? 'LexflowDemo@2026';
export const USERS = {
  owner: 'aditi.verma@saffronlane.test', // Saffron Lane — ORG_OWNER
  staff: 'ravi.das@saffronlane.test', // Saffron Lane — GENERAL_STAFF
  otherFirmOwner: 'farhan.sheikh@harbourline.test', // Harbourline — ORG_OWNER (second tenant)
} as const;

/** Collects console errors, uncaught page errors and failed API calls while a test runs. */
export interface Problems {
  list: string[];
  /** API responses with these statuses + path fragments are expected by the test, not problems. */
  allow: (status: number, pathFragment: string) => void;
}

export const test = base.extend<{ problems: Problems }>({
  problems: async ({ page }, use) => {
    const list: string[] = [];
    const allowed: { status: number; path: string }[] = [];
    page.on('console', (m) => {
      if (m.type() !== 'error') return;
      // The browser also logs every 4xx response; those are judged by the response handler below.
      if (/Failed to load resource: the server responded with a status of 4\d\d/.test(m.text())) return;
      list.push(`console: ${m.text().slice(0, 300)}`);
    });
    page.on('pageerror', (e) => list.push(`pageerror: ${e.message.slice(0, 300)}`));
    page.on('response', (r) => {
      const url = new URL(r.url());
      if (!url.pathname.startsWith('/api/') || r.status() < 400) return;
      if (allowed.some((a) => a.status === r.status() && url.pathname.includes(a.path))) return;
      list.push(`api ${r.status()} ${r.request().method()} ${url.pathname}`);
    });
    await use({ list, allow: (status, path) => allowed.push({ status, path }) });
  },
});
export { expect };

export async function signIn(page: Page, email: string, password = DEMO_PASSWORD) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20_000 });
}

/** Bearer token for direct API look-ups in test setup (never used to drive the UI under test). */
export async function apiToken(request: APIRequestContext, email: string, password = DEMO_PASSWORD): Promise<string> {
  const res = await request.post('/api/v1/auth/login', { data: { email, password } });
  expect(res.status(), `login ${email}`).toBe(200);
  return (await res.json()).data.accessToken as string;
}

export async function apiGet<T>(request: APIRequestContext, token: string, path: string): Promise<T> {
  const res = await request.get(`/api/v1${path}`, { headers: { Authorization: `Bearer ${token}` } });
  expect(res.status(), `GET ${path}`).toBe(200);
  return (await res.json()).data as T;
}

export const stamp = () => Date.now().toString(36).slice(-6);

/** Picks an option in an EntityPicker (combobox → search → option). */
export async function pick(page: Page, label: string | RegExp, search: string, option?: string | RegExp) {
  const scope = page.getByRole('dialog');
  await scope.getByRole('combobox', { name: label }).click();
  await page.getByRole('textbox', { name: 'Search options' }).fill(search);
  await page.getByRole('option', { name: option ?? new RegExp(search, 'i') }).first().click();
}
