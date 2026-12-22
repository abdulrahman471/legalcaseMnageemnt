# LEXFLOW — Testing strategy

**Updated:** 2026-12-22 (QA round 6). Older background: [../TEST_STRATEGY.md](../TEST_STRATEGY.md).

## Layers in use

| Layer | Tool | Where | Database |
|---|---|---|---|
| API + integration (the main layer) | Vitest + Supertest against the real Express app | `backend/test/*.test.ts` | `lexflow_test`: real PostgreSQL with RLS, the runtime role `lexflow_app`, and migrations applied by `global-setup.ts` |
| Database security | Same suite, raw SQL as the restricted roles | `database-security.test.ts`, `tenant-isolation.test.ts` | `lexflow_test` |
| Concurrency | Simultaneous requests (`Promise.all`) | `concurrency.test.ts` (new) | `lexflow_test` |
| Migrations | Throwaway databases: fresh install, and an upgrade from the 2-migration state with a PAN backfill | Scripted, run on request; results in [API_AND_INTEGRATION_TEST_RESULTS.md](API_AND_INTEGRATION_TEST_RESULTS.md) | `lexflow_test_fresh`, `lexflow_test_upgrade` (created and dropped) |
| End-to-end | Playwright, real browser, real API, real database | `frontend/e2e/*.spec.ts` | `lexflow_preview` (guarded) |
| Responsive | Playwright projects `mobile` (Pixel 7) and `tablet` (820×1180), opt-in with `PW_DEVICES=1` | `frontend/playwright.config.ts` | `lexflow_preview` |
| Accessibility basics | Playwright: keyboard sign-in, accessible names, dialogs | `accessibility.spec.ts` (new) | `lexflow_preview` |
| Performance | Load script through the public API | Results in [PERFORMANCE_TEST_RESULTS.md](PERFORMANCE_TEST_RESULTS.md) | `lexflow_preview` |

## Rules

- Synthetic data only.
- Tests never touch `lexflow_db`. The test environment refuses any database URL without "test" in its name.
- No mocks of the database or of RLS. External providers (email, AI, storage) use in-memory or fake adapters.
- A defect fix ships with a regression test. Tests are never disabled to get a green run.

## Not yet in place (each needs a new package, so your approval)

- Coverage measurement (`@vitest/coverage-v8`).
- Frontend component tests (`@testing-library/react`, `jsdom`).
- An automated WCAG scan (`@axe-core/playwright`).
- Firefox and Safari (WebKit) runs, which need Playwright browser downloads.
