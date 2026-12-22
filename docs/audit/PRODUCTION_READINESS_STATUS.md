# LEXFLOW — Production readiness status audit

**Date:** 23 Dec 2026, 01:45–02:15 IST
**Code audited:** commit `47684c7` on `feat/release-1-mvp`, plus three staged, uncommitted changes (`pnpm-workspace.yaml`, `frontend/tsconfig.json`, `.vscode/settings.json`)
**Method:** every result below was run during this audit. Nothing is carried over from earlier reports. No code, migration, lockfile or dependency was changed, and no database was reset.

**Verdict: NOT production-ready.** The tested code is healthy: every suite passes, migrations apply cleanly, and the restore drill passes. The blockers are:
- a half-applied dependency fix that breaks every clean install;
- an un-migrated live database (`lexflow_db`);
- features that are not built (billing, reminders, MFA; *updated 23 Dec:* the billing backend is now built, its UI is in progress);
- things nobody has tested yet: live providers, a running container stack, and an external security review.

> **Update, 23 Dec 2026 (after this audit; uncommitted working tree).** The rows marked *Updated 23 Dec* changed after the audit. Everything else above and below is the audit as run.
> - **Billing backend built and tested:** migration `20261224090000_billing`; modules `time` and `billing`; `billing.test.ts` 18, `billing-access.test.ts` 5. The web UI is in progress.
> - **Conflict-of-interest search added:** `conflicts.test.ts` 9.
> - **Fixed:** `.env.example` now documents `RATE_LIMIT_AUTH_MAX` and `RATE_LIMIT_API_MAX`. The API Dockerfile deletes `deepmerge-ts@*` from the runtime image. The `cases-hearings` and `handover` tests take the IST calendar day from the IST clock (the closure test was fixed in `47684c7`).
> - **Backend suite before the conflict and billing-access tests were added:** 31 files passed + 1 skipped; 295 passed, 6 skipped, 0 failed. For the current total, see the latest run.
> - **Unchanged:** P0-1 (lockfile vs staged `overrides`) is still open (`pnpm-lock.yaml` is not modified), and so are P0-2 and P0-3.

Status key:

| Status | Meaning |
|---|---|
| PASS | Run during this audit and succeeded |
| FAIL | Run and failed |
| PARTIAL | Works, with a stated gap |
| NOT TESTED | No evidence exists |
| BLOCKED | Cannot proceed without a decision or an external event |
| NOT BUILT | No code exists |

---

## 1. Build and code quality

| Check | Status | Evidence |
|---|---|---|
| `pnpm typecheck` (all packages, `strict`) | PASS | exit 0 |
| `pnpm lint` | PASS | 0 errors, 6 warnings (React Compiler "incompatible library" notices) |
| Backend build (`tsc`) | PASS | exit 0 |
| Frontend production build | PASS | exit 0. Main chunk 731 kB (229 kB gzip); dashboard chunk 424 kB |
| Frontend TypeScript under TS 6.0.3 (VS Code's version) | PASS | 0 diagnostics with the staged `tsconfig.json` |

## 2. Backend tests

The suite was run at 01:50 IST, inside the 00:00–05:30 IST window that used to break the date helper.

| Check | Status | Evidence |
|---|---|---|
| Full suite on `lexflow_test` | PASS | 31 files (30 passed, 1 skipped); **277 passed, 0 failed, 6 skipped** of 283; 132.9 s |
| `closure-adjournment` failure from your checklist | PASS (fixed) | Fixed in `47684c7`. It was a test-helper time-zone bug; the 422 was correct behaviour |
| The 6 skipped tests | JUSTIFIED | All are in `storage-s3.test.ts` (`describe.skipIf(!ENDPOINT)`). They need a live S3-compatible endpoint, which isn't configured. They are not disabled tests |

## 3. Frontend end-to-end (Playwright, Edge, `lexflow_preview`)

| Check | Status | Evidence |
|---|---|---|
| Full suite | PASS | **19 / 19 passed**, 4.0 min |
| Covered: sign-in and keyboard-only sign-in, all Release 1 pages, permissions, two-firm isolation, matter lifecycle, hearings, compliance, documents and tasks workflows, intelligence, accessibility basics | PASS | Spec files `smoke`, `permissions`, `isolation`, `lifecycle`, `workflows`, `release1-ops`, `compliance`, `intelligence`, `real-use`, `accessibility` |
| Runtime errors and broken navigation | PASS | Every test fails on any console error, uncaught page error or failed API call (`e2e/fixtures.ts`). The smoke sweep visits every route in `routes/router.tsx` |
| Phone and tablet layouts | PARTIAL | Passed 6/6 in round 6 (22 Dec) with `PW_DEVICES=1`; not re-run today |
| Firefox / Safari (WebKit) | NOT TESTED | Browser downloads need approval |

## 4. Database and migrations

| Check | Status | Evidence |
|---|---|---|
| `prisma validate` | PASS | "The schema … is valid" |
| `lexflow_test`, `lexflow_preview` | PASS | 13/13 applied; `migrate diff`: "No difference detected" (no drift, checksums accepted) |
| `lexflow_db` (your database) | **BLOCKED** | **11 of 13 pending** (`20261222090000_restrict_rls_bypass` … `20261223120100_obligations_hardening`). Includes PAN encryption; its 2 clients with PAN still store it in plaintext. Needs your approval |
| Fresh install (throwaway `lexflow_test_fresh`) | PASS | 13 applied; no drift; tenant-isolation, database-security, PII, obligations and concurrency suites **50/50** as the restricted roles |
| Upgrade from `lexflow_db`'s state (throwaway `lexflow_test_upgrade`) | PASS | 2 → 13 applied.<br>PAN backfill: dry run 2, applied 2, re-run 0.<br>Result: 0 plaintext, 2 encrypted, last-4 `234C`/`678D`. No drift |
| Backup and restore drill (`scripts/db-restore-drill.sh lexflow_preview`) | PASS | Dump 1.5 MB in 7 s; restore in 12 s.<br>38 tables and 16,085 rows, counts and content fingerprints identical.<br>RLS (31 tables), append-only triggers (5), grants (242) and migrations (13) all match.<br>Runtime role sees 0 rows without a tenant.<br>38 document files: 0 missing, 0 checksum mismatches.<br>Total 30 s |
| Restore drill on a production-sized database, off-site backups, point-in-time recovery | NOT TESTED | Needs a hosting decision |

## 5. Security

| Check | Status | Evidence |
|---|---|---|
| Tenant isolation: RLS with FORCE, foreign-id attempts, header spoofing | PASS | `tenant-isolation`, `database-security`, `transaction-guard`, `security-hardening`; E2E `isolation` |
| RBAC, grant rules, privilege escalation, lockout race | PASS | `rbac`, `role-sync`, `privilege-escalation`; E2E `permissions` |
| Sessions: refresh rotation, reuse detection, CSRF double-submit plus Origin check, concurrent refresh | PASS | `auth`, `account-lifecycle`, `concurrency` |
| Security headers, 429 envelope, PAN-reveal limit | PASS | `api-hygiene` ("security headers are present", "rate limiter answers 429"); `real-use` |
| PAN encryption, masking, audited reveal, tamper detection | PASS | `pii-encryption`, `security-hardening` |
| Audit log, document access log and timeline cannot be altered or deleted (append-only) | PASS | `database-security`: "audit log, document access log and case timeline are append-only" |
| Denied-access logging (403/404 recorded in the right firm) | PASS | `security-hardening` |
| Upload safety (signature, MIME, malware hook) | PASS (mocked) | `malware-scan`, `extraction`; a real ClamAV is NOT TESTED |
| Dependency audit | **FAIL** | `pnpm audit --prod`: **2 high** (`deepmerge-ts` 7.1.5 GHSA-ggr8-5vv4-36mx; `effect` 3.21.0 GHSA-7589-6fvf-x4pw), both only via the Prisma CLI's config loader. No request input reaches them. CI runs this step report-only (`continue-on-error: true`) |
| Rate limiting across several API instances | PARTIAL | `express-rate-limit` uses its in-memory default store, so the limit is per instance, not shared |
| MFA | NOT BUILT | No TOTP or OTP code in `modules/auth` |
| Penetration test or external review | NOT TESTED | None performed |

## 6. Core application

"Tested" means the named automated tests ran and passed today.

| Area | Status | Evidence or gap |
|---|---|---|
| Registration, email verification, sign-in, sign-out, password reset, invitations, sessions, organization switch | PASS | `auth`, `account-lifecycle`; real email delivery NOT TESTED (console provider) |
| Clients | PASS | `real-use`, `pii-encryption`, `validation-regressions`; E2E |
| Matters: lifecycle, assignment, closure, archive, handover | PASS | `cases-hearings`, `closure-adjournment`, `matter-access`, `handover`, `workflow-fixes`; E2E `lifecycle` |
| Hearings: scheduling, conflicts, adjournment, outcomes, board | PASS | `cases-hearings`, `closure-adjournment`, `concurrency` (double-booking race fixed in `4469acb`) |
| Compliance obligations and deadlines | PASS | `obligations`, `concurrency`; E2E `compliance` |
| Documents: upload, versions, access, download | PASS | `documents-tasks`, `document-versions`; storage on local disk only; live S3 SKIPPED |
| Tasks | PASS | `documents-tasks`, `workflow-fixes` |
| Team, roles, members | PASS | `rbac`, `role-sync`; E2E `permissions` |
| In-app notifications (on case, hearing and document events) | PASS | Raised from the cases, hearings and documents services |
| **Scheduled reminders** (upcoming hearing, due deadline, email) | **NOT BUILT** | `notifications.service.ts`: "Release 2 adds BullMQ reminders and email delivery preferences" |
| **Billing**: time, expenses, GST invoices, payments | **PARTIAL** *(Updated 23 Dec; audit result was NOT BUILT)* | Backend built and tested, uncommitted. Migration `20261224090000_billing` (triggers freeze issued invoices; RLS FORCE); `/time-entries`, `/expenses`, `/billing`, `/invoices`, `/payments`; tests `billing` (18) and `billing-access` (5). Web UI in progress, so no E2E yet. Not built: PDF invoices, refunds, fee agreements, payment gateway. Not yet applied to `lexflow_db` |
| Audit history | PASS | `security-hardening`, `database-security` |
| Reporting: insights and dashboard | PASS | `insights`; E2E smoke. Exports (CSV/PDF) are NOT BUILT |
| Matter assistant (AI): permissions, private-document isolation, prompt-injection handling, citation checks | PASS (fake provider) | `ai-assistant`, `ai-text-safety`, `intelligence`. Accuracy of a live model NOT TESTED |
| Document text extraction worker | PASS | `extraction`; the separate worker process is NOT TESTED in a container |
| Webhooks | NOT BUILT | None exist, so there is no webhook attack surface |

## 7. Deployment and operations

| Check | Status | Evidence |
|---|---|---|
| Docker build **from the working tree** | **FAIL** | `ERR_PNPM_LOCKFILE_CONFIG_MISMATCH`: the staged `overrides` in `pnpm-workspace.yaml` aren't in `pnpm-lock.yaml`, so every `--frozen-lockfile` install fails. That includes both Dockerfiles and CI |
| Docker build **from the last commit** (clean `git archive HEAD`) | PASS | API 673 MB (runs as UID 1000), web 75.8 MB (UID 101, no source maps), `migrate` target builds |
| API image contents | PARTIAL *(Updated 23 Dec: Dockerfile fixed, image not re-verified here)* | Doesn't ship `effect` or the Prisma CLI. At audit time it still shipped the unused `deepmerge-ts@7.1.5`. `infra/docker/api.Dockerfile` now deletes `deepmerge-ts@*` along with the other Prisma CLI packages |
| Running stack (`docker-compose.prod.yml`: migrate job, API, worker, web, health checks) | NOT TESTED | |
| HTTPS / TLS | NOT TESTED | nginx listens on plain 8080 and expects TLS at a load balancer. CSP, frame and nosniff headers are set |
| Environment configuration | PARTIAL *(Updated 23 Dec)* | `.env` is ignored and not tracked. 56 config keys in code. `RATE_LIMIT_AUTH_MAX` (default 20 per 15 min on login/register/reset) and `RATE_LIMIT_API_MAX` (default 600 per minute) are now documented in `.env.example`, which notes that the counters are per instance |
| Logging and monitoring scrubbing | PASS | `monitoring-scrub`; a live Sentry project is NOT TESTED |
| CI on GitHub | NOT TESTED | `gh` is not signed in, so no run result has been seen |
| Performance | PARTIAL | Round 6, 22 Dec: 0 errors at 10 concurrent users on 2,000 matters, but p99 reached 5.4 s on deep pages (QA6-03). No load test beyond 10 users |
| Accessibility | PARTIAL | Keyboard, labels and dialog checks pass. No axe scan, contrast check or screen-reader test |
| Rollback | NOT TESTED | Migrations are forward-only, each with documented manual rollback SQL. No rollback rehearsal |

---

## Prioritised findings

### P0 — release blockers

1. **The half-applied dependency fix breaks clean installs.**
   - The staged `overrides` in `pnpm-workspace.yaml` make every `--frozen-lockfile` install fail (proved by the Docker build above).
   - Committing them as they are would break CI and every image build.
   - The lockfile can't be regenerated until `rolldown` 1.5.1 passes the 7-day minimum age, at 12:51 UTC (18:21 IST) on 23 Dec.
2. **Two high dependency advisories are still open** (§5). They aren't reachable from requests, but the audit gate fails and the migration image ships both packages. Fixed by item 1.
3. **`lexflow_db` is 11 migrations behind, and 2 PAN values are in plaintext.** The rehearsal passed on a copy, but the live upgrade needs a backup and your approval.
4. ~~**Billing is not built.**~~ *Updated 23 Dec:* the billing backend is built and tested (uncommitted), and the web UI is in progress. It remains a blocker only if billing is part of the first release, until the UI, E2E, and a migration and tenant review are done. *Decision still needed:* release without billing, or finish Stage 4 first.

### P1 — before production

1. External penetration test or security review. Nothing has replaced it so far.
2. MFA for firm owners and admins (legal data; not built).
3. Hearing and deadline reminders, including email (not built). For a litigation practice this is a core expectation.
4. A shared rate-limit store, if more than one API instance will run.
5. Live-provider tests: S3 storage (6 skipped tests), ClamAV, SMTP/Resend email, the AI provider, Sentry.
6. Bring up the full `docker-compose.prod.yml` stack and run E2E against it, including the migrate job, worker, health checks and TLS at the proxy.
7. Confirm a green CI run on GitHub.
8. Performance: fix the deep-page p99 (QA6-03), then load-test at your expected peak.
9. India's Digital Personal Data Protection Act 2023 has not been assessed: consent, data-principal access and erasure, breach notice, retention.

### P2 — quality work

1. ~~Add `deepmerge-ts@*` to the API Dockerfile's delete list.~~ Done 23 Dec (uncommitted); confirm with an image build.
2. ~~Document `RATE_LIMIT_API_MAX` and `RATE_LIMIT_AUTH_MAX` in `.env.example`.~~ Done 23 Dec (uncommitted).
3. ~~`cases-hearings.test.ts` and `handover.test.ts` build dates with the same UTC-based helper that caused the closure failure.~~ Fixed 23 Dec (uncommitted): both `inDays` helpers now take the IST calendar day from the IST clock, as `closure-adjournment` does since `47684c7`.
4. Frontend component tests, a line-coverage figure, an axe accessibility scan, and Firefox/WebKit runs. Each needs a dev dependency or browser download (your approval).
5. Code-split the 731 kB main bundle and the 424 kB dashboard chunk.
6. Clear the 6 lint warnings.
7. CSV/PDF exports for reports and the audit log. (An invoice-register CSV exists since 23 Dec; other exports are still not built.)
8. Plan the Prisma 7 upgrade. Prisma 6 has no fixed release for these advisories, which is why the overrides are needed.

---

## Highest-priority next task

**Fix P0-1 and P0-2 together, after 12:51 UTC (18:21 IST) on 23 Dec 2026.**
1. Run `pnpm install --no-optimistic-repeat-install` to write the two scoped overrides into `pnpm-lock.yaml`.
2. Verify:
   - `pnpm why deepmerge-ts effect`;
   - `pnpm audit --prod --audit-level high` reports 0;
   - `prisma validate` and `prisma generate`;
   - the type check and lint;
   - the full backend suite;
   - `docker build -f infra/docker/api.Dockerfile .` succeeds from the working tree.

**Until then, keep `pnpm-workspace.yaml` out of any commit.**

Evidence:
- The Docker build from the working tree fails with `ERR_PNPM_LOCKFILE_CONFIG_MISMATCH`; the build from a clean archive of HEAD succeeds.
- `pnpm audit --prod` reports 2 high.
- On 22 Dec, `pnpm install` failed with `ERR_PNPM_NO_MATURE_MATCHING_VERSION` for `@rolldown/binding-android-arm64@1.5.1`, which the registry shows was published at 2026-12-16T12:40Z (`rolldown` at 12:51Z).
