import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests (BL-T01/T02). They drive the real UI against the real API and a database that
 * holds the SYNTHETIC demo seed (`pnpm --filter @lexflow/backend db:seed`). Never point them at a
 * database with real client data: the lifecycle spec creates records.
 *
 *  * Servers: started automatically (API on :4000, Vite on :5173) unless already running locally.
 *    The API reads DATABASE_URL / SYSTEM_DATABASE_URL / PII_ENCRYPTION_KEY … from the environment
 *    or the repo-root .env.
 *  * Browser: the bundled Chromium (`pnpm exec playwright install chromium`), or an installed
 *    browser via PW_CHANNEL=msedge / chrome.
 */
const CI = !!process.env.CI;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    viewport: { width: 1440, height: 900 },
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], channel: process.env.PW_CHANNEL || undefined, viewport: { width: 1440, height: 900 } } },
    // Opt-in responsive runs (PW_DEVICES=1): phone and tablet viewports on the same Chromium engine.
    ...(process.env.PW_DEVICES
      ? [
          { name: 'mobile', use: { ...devices['Pixel 7'], channel: process.env.PW_CHANNEL || undefined } },
          { name: 'tablet', use: { ...devices['Desktop Chrome'], channel: process.env.PW_CHANNEL || undefined, viewport: { width: 820, height: 1180 }, hasTouch: true } },
        ]
      : []),
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : [
        {
          command: 'node --import tsx src/server.ts',
          cwd: '../backend',
          url: 'http://localhost:4000/api/v1/health',
          reuseExistingServer: !CI,
          timeout: 60_000,
          env: { RATE_LIMIT_AUTH_MAX: process.env.RATE_LIMIT_AUTH_MAX ?? '1000' },
        },
        {
          command: 'pnpm exec vite --port 5173 --strictPort',
          url: 'http://localhost:5173',
          reuseExistingServer: !CI,
          timeout: 60_000,
        },
      ],
});
