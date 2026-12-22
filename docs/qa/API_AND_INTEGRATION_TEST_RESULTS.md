# LEXFLOW — API and integration test results (QA round 6, 2026-12-23)

## Full backend suite

The suite ran after the QA6-01 fix (`pnpm --filter @lexflow/backend test`, database `lexflow_test`, runtime role `lexflow_app`).

| Test files | Tests | Duration |
|---|---|---|
| 30 passed, 1 skipped (31) | **276 passed, 6 skipped (282), 0 failed** | 203.7 s |

**The 6 skipped tests** are all in `storage-s3.test.ts`, which is `describe.skipIf(!ENDPOINT)`. They need a live S3-compatible endpoint (for example MinIO), and none is configured locally. `integrations-config.test.ts` still covers the S3 configuration; actual S3 reads and writes stay untested until an endpoint exists.

**New this round:** `concurrency.test.ts` (6 tests).
- Its first run failed 1 test: two hearings for the same advocate and slot were both booked (QA6-01).
- After the fix, 6/6 passed, and the hearing suites passed 26/26.
- The full suite above includes the fix.

Baseline before round 6 (audit, `b4024ff`): 270 passed, 6 skipped (276).

## Migrations, on disposable databases (both dropped afterwards)

| Rehearsal | Result |
|---|---|
| Fresh install (`lexflow_test_fresh`) | 13/13 migrations applied; `prisma migrate diff`: no drift; 5 security and integrity suites passed 50/50 as the restricted roles |
| Upgrade (`lexflow_test_upgrade`) | Started at the 2 migrations `lexflow_db` has, with a synthetic firm and 3 clients (2 with PAN).<br>Then 11 migrations applied, status up to date.<br>PAN backfill: dry run "would update 2", apply updated 2, a re-run updated 0.<br>Final state: 0 plaintext, 2 encrypted, last-4 correct; no drift. |

Open item **QA6-04**: an extra independent decrypt check printed nothing. The backfill counts and the `pii-encryption` suite both confirm decryption, so this is a gap in the check itself.

`lexflow_db` itself was **not** migrated: that needs your approval.
