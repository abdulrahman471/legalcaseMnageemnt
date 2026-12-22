# LEXFLOW — Unit test results (QA round 6, 2026-12-23)

LEXFLOW has **no isolated unit-test layer**. Backend business logic is tested through the API against a real PostgreSQL database; see [API_AND_INTEGRATION_TEST_RESULTS.md](API_AND_INTEGRATION_TEST_RESULTS.md).

The pure logic is covered there, through the endpoints that use it:
- the case and hearing lifecycles and status machines;
- the AI text-safety filters (`ai-text-safety.test.ts`, which is close to a unit test);
- the monitoring scrubber (`monitoring-scrub.test.ts`);
- PAN validation and masking;
- configuration parsing (`integrations-config.test.ts`).

**Frontend:** no component tests exist. They need `@testing-library/react` and `jsdom`, which are new dev dependencies (your approval). Until then, the UI is covered only by Playwright E2E.

**Static checks, run 2026-12-23 on the round 6 working tree:**

| Check | Result |
|---|---|
| `pnpm typecheck` (all packages, `strict: true`) | exit 0 |
| `pnpm lint` | exit 0: 0 errors, 6 warnings (React Compiler "incompatible library" notices, unchanged since the audit) |
