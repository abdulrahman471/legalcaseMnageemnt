# Test & Verification Report — LEXFLOW

**Report date:** 2026-12-22 (replaces the 2026-12-17 baseline, when no code existed yet)
**Project stage:** Release 1 MVP implemented. Security hardening done (Stages 1–3 of [IMPLEMENTATION_BACKLOG.md](roadmap/IMPLEMENTATION_BACKLOG.md)).
**Branch / commit:** `feat/release-1-mvp` at `caaf92d`. The work below is in the working tree and **not committed yet**.
**Environment:** Windows 11 workstation; Node 24.11.1; pnpm 11.1.1; PostgreSQL 17 in Docker (`lexflow-postgres`); Microsoft Edge for Playwright.

Everything below was **executed** on the date shown and its output checked. Nothing here was run on CI: the GitHub workflow exists but has not run yet. Passing tests do **not** make LEXFLOW production-ready or certified. See [SECURITY_AND_PRIVACY_REQUIREMENTS.md](security/SECURITY_AND_PRIVACY_REQUIREMENTS.md) §7.

---

## 0. Latest run (2026-12-22, after the security-hardening pass; working tree on top of `915b600`)

| Check | Command | Result |
|---|---|---|
| Backend integration tests | `pnpm --filter @lexflow/backend test` | ✅ 22 files (21 passed, 1 skipped); **200 passed, 6 skipped** (206), exit 0. The 6 skipped are the live S3 tests (`skipIf` no endpoint) |
| Lint | `pnpm lint` | ✅ exit 0, 0 errors, 6 known warnings |
| Typecheck | backend and frontend `tsc` | ✅ exit 0 |
| Frontend build | `pnpm --filter @lexflow/frontend build` | ✅ exit 0 |
| E2E | `PW_CHANNEL=msedge pnpm test:e2e` against `lexflow_preview` (all 7 migrations) | ✅ **14 / 14** passed, 1.8 min |
| OpenAPI | `pnpm --filter @lexflow/backend openapi` | ✅ 130 operations |

New suites in this pass: `privilege-escalation.test.ts`, `matter-access.test.ts`; additions to `database-security`, `handover`, `pii-encryption`, `ai-assistant`. Details: `docs/audit/LEXFLOW_TEST_EVIDENCE.md`. Sections 1–2 below are the earlier baseline and are kept for history.

## 1. Execution summary (2026-12-22)

| Check | Command | Result |
|---|---|---|
| Lint | `npx eslint .` | ✅ exit 0, 0 errors, 6 warnings (react-hook-form × React Compiler "incompatible library", informational) |
| Typecheck (shared, backend, frontend incl. e2e) | `pnpm -r typecheck` | ✅ all three clean |
| Backend integration tests | `pnpm --filter @lexflow/backend test` | ✅ **79 / 79** passed, 8 files, ~45 s |
| Frontend production build | `pnpm --filter @lexflow/frontend build` | ✅ built. Largest chunks: `index` 727 kB (227 kB gzip) and `DashboardPage` 424 kB (charts); code-splitting is pending |
| End-to-end (Playwright) | `PW_CHANNEL=msedge pnpm test:e2e` | ✅ **8 / 8** passed, ~2 min, against the API on the synthetic scratch DB `lexflow_preview` |
| Migrations from zero | `prisma migrate deploy` + `db:seed` on a new throw-away DB | ✅ 4 migrations applied; seed created 2 firms, 10 cases, 11 hearings, 3 documents; PAN stored encrypted (0 plaintext). The DB was dropped afterwards |
| PAN backfill | `pii:backfill` (dry run, `--apply`, dry run) on `lexflow_preview` | ✅ 2 → 0 plaintext values; second dry run found nothing to do |
| Backup & restore drill | `scripts/db-restore-drill.sh lexflow_preview backend/uploads` | ✅ PASS in 17 s. 34 tables / 1,110 rows identical (counts **and** content fingerprints). Controls identical. 5/5 files match SHA-256. See the [runbook](operations/BACKUP_AND_RESTORE_RUNBOOK.md) §5 |
| OpenAPI export | `pnpm --filter @lexflow/backend openapi` | ✅ 112 operations / 84 paths → `docs/api/openapi.json` |
| Dependency audit | `pnpm audit --prod --audit-level high` | ⚠ 2 HIGH, both transitive in the Prisma CLI's config loader (`effect`, `deepmerge-ts`). Tracked as SEC-GAP-11; the CI step is report-only |
| CI | `.github/workflows/ci.yml` | ◐ written and YAML-validated; **not executed on GitHub** (nothing pushed) |

## 2. Backend suite (79 tests)

| File | Tests | What it proves |
|---|---|---|
| `api-hygiene.test.ts` | 8 | Envelope, validation errors, headers, unknown routes |
| `auth.test.ts` | 10 | Registration, login, no enumeration, lockout, token tampering, refresh rotation + replay detection, CSRF, logout, verification, reset |
| `cases-hearings.test.ts` | 10 | Case lifecycle, hearings, conflicts, outcomes |
| `database-security.test.ts` | 7 | RLS without tenant = 0 rows, cross-tenant writes refused, append-only tables, non-superuser owner, runtime grants |
| `documents-tasks.test.ts` | 9 | Upload validation, checksums, download headers + access log, soft delete, task dependencies and cycles |
| `rbac.test.ts` | 10 | Role-by-role refusals, assignment scoping, private documents, audit access |
| `tenant-isolation.test.ts` | 7 | Firm B cannot read, modify, reference, list, search or count Firm A data |
| `security-hardening.test.ts` (new) | 18 | Runtime role cannot lift RLS even with the flag (SEC-GAP-01). PAN ciphertext at rest, masked API, audited reveal, no leak into audit, tamper and record-binding checks (SEC-GAP-03). Refused access audited without request bodies, attacker-firm-only, throttled (SEC-GAP-02). Suspension effective on the next request (BL-T03). Hostile uploads (BL-T06) |

One assertion in `tenant-isolation.test.ts` changed on purpose. Firm B's audit log may now contain Firm B's **own** refused attempts on Firm A's ID; the test checks that every such row is an `access.*` event by Firm B. Before, it expected the log to be empty.

## 3. End-to-end suite (8 tests, `frontend/e2e/`)

| Spec | Proves |
|---|---|
| `smoke.spec.ts` (2) | Every Release 1 page and six detail pages render with no console, page or API errors. Calendar navigation updates the URL |
| `permissions.spec.ts` (2) | A general-staff user gets the 403 page on forbidden URLs and the 404 page on unknown ones, and lands on a page the role can open |
| `isolation.spec.ts` (1) | Another firm's case, client and document URLs show "Not found", reveal nothing, and the attempt appears in the attacker firm's audit log |
| `lifecycle.spec.ts` (1) | Client → case → hearing → adjourned outcome with follow-up → upload → download → task → timeline. The browser runs in America/New_York and IST times are preserved (checked in the database) |
| `workflows.spec.ts` (2) | Invite + revoke a colleague. Advocate double-booking is blocked until an override reason is given; the override is audited (checked in the database) |

## 4. Not verified yet

- CI on GitHub (first run happens after a push).
- The two 2026-12-22 migrations are not applied to the development DB `lexflow_db`. Applying them needs the owner's approval.
- Per-route rate-limit tests (BL-SEC03).
- Aborted-upload residue test (BL-T05).
- Responsive layouts at small widths.
- A per-role sweep of every button.
- UI cancel/archive/remove paths.
- Restore drill on `lexflow_db`, off-host, or on another machine.
