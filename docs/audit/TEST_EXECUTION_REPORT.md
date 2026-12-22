# LEXFLOW — Test execution report (master audit, round 1)

**Date:** 2026-12-22 · **Code:** commit `b4024ff`, clean working tree (paused billing work in a git stash, so not tested here). Every row below was run during this audit and its output read. The run history is in [LEXFLOW_TEST_EVIDENCE.md](LEXFLOW_TEST_EVIDENCE.md).

| # | Command | Target | Result |
|---|---|---|---|
| 1 | `pnpm --filter @lexflow/backend test` | `lexflow_test` (13/13 migrations) | Test files: 29 passed, 1 skipped (30) · Tests: **270 passed, 6 skipped (276)** · exit 0 |
| 2 | Playwright, `PW_CHANNEL=msedge`; all three DB URLs rewritten to `lexflow_preview` and checked by a guard; ports 4000/5173 checked free | `lexflow_preview` | **16/16 passed** (4.5 min) |
| 3 | `pnpm typecheck` | shared, backend, frontend | exit 0 |
| 4 | `pnpm lint` | all | 0 errors, 6 warnings (react-hook-form and React Compiler, known) |
| 5 | `pnpm --filter @lexflow/frontend build` | — | exit 0 |
| 6 | `prisma migrate diff --from-migrations --to-schema-datamodel` | `lexflow_shadow` | "No difference detected" |
| 7 | `prisma migrate status` | `lexflow_db` / `lexflow_test` / `lexflow_preview` | 11 pending / up to date / up to date (read-only) |
| 8 | `pnpm audit --prod` | — | **2 high**: `effect` ≤3.22.0, `deepmerge-ts` <8.0.0 (via `prisma` → `@prisma/config`) |
| 9 | `git grep` for key patterns (Anthropic, AWS, GitHub tokens, private keys); `git ls-files` for `.env` | repository | none found |

**Skipped tests:** the 6 live-S3 tests in `storage-s3.test.ts` (`skipIf` no S3 endpoint configured).

**Not run, so nothing is claimed for them:**
- Docker image builds. They last passed on 2026-12-22, before the obligations commit.
- Load tests, mobile and other browsers, frontend unit tests (none exist).
- The AI features against a real provider (no key).
- A penetration test.

## Test inventory

- **Backend (30 files):** account-lifecycle, ai-assistant, ai-text-safety, api-hygiene, auth, cases-hearings, closure-adjournment, database-security, document-versions, documents-tasks, extraction, handover, insights, integrations-config, intelligence, malware-scan, matter-access, monitoring-scrub, obligations, pii-encryption, privilege-escalation, rbac, real-use, role-sync, security-hardening, storage-s3, tenant-isolation, transaction-guard, validation-regressions, workflow-fixes.
- **E2E (9 spec files, 16 tests):** compliance, intelligence, isolation, lifecycle, permissions (2), real-use (3), release1-ops (3), smoke (2), workflows (2).
