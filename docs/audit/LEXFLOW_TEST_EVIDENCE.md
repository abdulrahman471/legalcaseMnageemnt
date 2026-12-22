# LEXFLOW test evidence (2026-12-22)

Every result below was run on the developer workstation (Windows 11, Node 24, pnpm 11, PostgreSQL 17 in Docker `lexflow-postgres`) and its output read. Nothing has run on CI. Working tree = commit `915b600` plus uncommitted changes listed in `LEXFLOW_FINAL_EXECUTION_REPORT.md`.

## 00. Runs after the compliance obligation register (latest, 2026-12-22)

Run after the last code change: migrations `20261223120000_obligations` and `20261223120100_obligations_hardening`, and the review fixes.

| # | Check | Database | Result |
|---|---|---|---|
| 1 | `obligations.test.ts` | `lexflow_test` | 7/7 passed. The first run after adding the two new CHECK assertions failed 1 test: an existing row ("complied" with no note) now hits `obligations_compliance_recorded` before `obligations_resolution_consistent`. Both constraints rightly reject it. The row was given a note so it tests the resolution rule alone, and the new constraint has its own assertion. |
| 2 | Full backend suite | `lexflow_test` (13/13 migrations) | 30 files: 29 passed, 1 skipped · **270 passed, 6 skipped (276)** · exit 0 |
| 3 | `pnpm typecheck` / `pnpm lint` | — | exit 0 / 0 errors, 6 warnings (unchanged) |
| 4 | Frontend build | — | exit 0 |
| 5 | OpenAPI | — | 144 operations (5 new `/obligations` operations) |
| 6 | Schema drift | `lexflow_shadow` | "No difference detected" |
| 7 | Migrations | `lexflow_test`, `lexflow_preview` | both new migrations applied; **not** applied to `lexflow_db` |
| 8 | Full E2E (Edge) | `lexflow_preview` (guarded) | **16/16 passed** (3.5 min), including the new `compliance.spec.ts` |

Reviews: `tenant-isolation-reviewer` found one P1 (a proof document's title shown to members who cannot open it) and two P3s; all are fixed and tested. `migration-reviewer` passed the first migration as safe and raised P3 items, which the hardening migration implements. A second `migration-reviewer` run on the hardening migration first stopped on the usage limit; it was resumed and reported **no P0–P2** findings. Its one P3 (two simultaneous edits could hit a CHECK and get a 500 instead of a 422) is fixed: an update now locks the obligation row first (`obligations.repository.ts` `lockForUpdate`). `obligations.test.ts` 7/7 and `tsc` re-run after the fix.

## 0. Final runs after the remediation and document-intelligence phase

All rows were run after the last code change of this phase (the intelligence review fixes and migration `20261223090300`).

| # | Check | Command | Database | Result |
|---|---|---|---|---|
| 1 | Backend integration suite | `pnpm --filter @lexflow/backend test` | `lexflow_test` (11/11 migrations) | 28 files: 27 passed, 1 skipped · **260 passed, 6 skipped (266)** · exit 0. After the workflow fixes (`workflow-fixes.test.ts`): 29 files: 28 passed, 1 skipped · **263 passed, 6 skipped (269)**; typecheck and lint re-run clean |
| 2 | Lint | `pnpm lint` | — | exit 0 · 0 errors · 6 warnings (react-hook-form vs React Compiler, known, unchanged) |
| 3 | Typecheck (shared, backend, frontend) | `pnpm typecheck` | — | exit 0 |
| 4 | Frontend build | `pnpm --filter @lexflow/frontend build` | — | exit 0 (largest chunk `index` 730 kB / 228 kB gzip) |
| 5 | E2E | `PW_CHANNEL=msedge` Playwright, the API started by Playwright with all three database URLs set to `lexflow_preview` and checked by a guard before the run | `lexflow_preview` (11/11 migrations) | **15 / 15 passed**, 2.0 min (includes the new `intelligence.spec.ts`, which also passed alone in 28.9 s) |
| 6 | OpenAPI export | `pnpm --filter @lexflow/backend openapi` | — | 139 operations; search is `POST /intelligence/cases/{id}/search` |
| 7 | Schema drift | `prisma validate`; `prisma migrate diff --from-migrations --to-schema-datamodel` with the shadow DB | `lexflow_shadow` | valid · "No difference detected" |
| 8 | Migrations on scratch databases | `prisma migrate deploy` / `status` | `lexflow_test`, `lexflow_preview` | 090000–090300 applied cleanly; status up to date |
| 9 | `lexflow_db` (your database) | `prisma migrate status` only (read-only) | `lexflow_db` | 2 applied, **9 pending**; nothing applied, seeded or backfilled |
| 10 | nginx template | `nginx -t` in `nginxinc/nginx-unprivileged:1.27-alpine` after envsubst | — | syntax ok (path-only access log) |
| 11 | Docker images | `docker build` api, api `--target migrate`, web | — | all three exit 0; inside the API image the compiled extraction child (`dist/shared/extraction/child.js`) read a synthetic TXT (`ok`, method TEXT), and `dist/worker.js` is present |

The 6 skipped tests are the live S3 tests in `storage-s3.test.ts` (`skipIf` no S3 endpoint is configured).

### 0.1 Progression in this phase (observed)

| Step | Result |
|---|---|
| intelligence + ai-assistant + extraction after the first hardening | 36/37: the excerpt-tag assertion expected the old fixed tag; the format changed on purpose (random nonce per request), so the assertion was updated and new injection assertions added |
| ai-text-safety (new) | First run found that an account number at the end of a sentence was not redacted; regex fixed; 8/8 |
| Full suite before the review round | 257 passed, 6 skipped (263) |
| After tenant/migration review fixes (fencing, fair claim, delete race, write-once insert) | 5 suites 72/72; then row 1 |
| First E2E attempt | Failed before any test: `SYSTEM_DATABASE_URL` empty because sourcing `.env` stopped early; the API refused to start (env validation) and did not touch `lexflow_db`. Loading changed to per-variable `grep` plus a `lexflow_preview` guard; then 14/14, now 15/15 |

### 0.2 What the new tests prove

| File | Tests | Proves |
|---|---|---|
| `extraction.test.ts` (new) | 11 | Signature detection (PDF, DOCX, ZIP bombs, OLE2, encrypted Office), UTF-8 text and DOCX extraction with sections, limits (size, pages, characters), malformed and encrypted files fail with fixed codes, the child is killed on timeout and on abort (ABORTED) |
| `intelligence.test.ts` (new) | 22 | Upload → queue → extraction → chunks; another firm and a member without matter access get 404 on status, search, chronology, ask and outputs; claim fencing (a stale worker cannot overwrite), fair claiming across firms (A/B/A/B), delete during extraction, shutdown refunds the attempt, retry cooldown after heavy failures, delete/restore purges and re-queues text; excerpt tags carry a nonce and hostile text cannot close them; PAN, Aadhaar, phone, email and account numbers are redacted before the provider; unknown citations removed and unsupported points flagged; figures absent from the cited passages flagged; output not visible to a member who lost access; only an advocate on the matter can approve; a stale answer cannot be approved; the database refuses UPDATE, DELETE and a forged APPROVED insert on `ai_outputs` |
| `ai-text-safety.test.ts` (new) | 8 | Identifier redaction (with sentence-end and decimal edge cases), figure matching, `maskPassage` |
| `account-lifecycle.test.ts` (new) | 9 | TEAM-08 / AUTH-10 / HAND-02 / HAND-03: invitation squatting refused, email verification enforced from the cut-over date, pending users claimed safely |
| `role-sync.test.ts` (new) | 2 | RBAC-09: system roles synced for existing firms, custom roles untouched |
| `transaction-guard.test.ts` (new) | 3 | DOC-TX: a network call inside `withTenant` throws in test; storage writes happen outside the transaction; email is sent after commit |
| `e2e/intelligence.spec.ts` (new) | 1 | In the browser: a TXT upload is read by the worker, shows "Searchable", a unique word is found with its document and "Page/Section 1", a missing word shows "No matches", the chronology shows the 2025 date, and with no AI provider the question box is not offered |


## 1. Earlier runs: security-hardening phase (superseded by §0)

| # | Check | Command | Database | Result |
|---|---|---|---|---|
| 1 | Backend integration suite | `pnpm --filter @lexflow/backend test` | `lexflow_test` (migrated by the global setup) | 22 files: 21 passed, 1 skipped · tests: **200 passed, 6 skipped (206)** · exit 0 (after the reviewer fixes) |
| 2 | Lint | `pnpm lint` | — | exit 0 · 0 errors · 6 warnings (react-hook-form vs React Compiler, known) |
| 3 | Backend typecheck | `pnpm --filter @lexflow/backend typecheck` | — | exit 0 |
| 4 | Frontend typecheck | frontend `tsc` | — | exit 0 |
| 5 | Frontend build | `pnpm --filter @lexflow/frontend build` | — | exit 0 (largest chunk `index` 728 kB / 228 kB gzip) |
| 6 | E2E | `PW_CHANNEL=msedge pnpm test:e2e` (API with preview URLs, `RATE_LIMIT_AUTH_MAX=1000`) | `lexflow_preview` with all 7 migrations | **14 / 14 passed**, 1.8 min (rerun after the invite-dialog change; API started by Playwright with the three database URLs overridden to `lexflow_preview`) |
| 7 | OpenAPI export | `pnpm --filter @lexflow/backend openapi` | — | 130 operations written (after adding `/roles/assignable`) |
| 8 | Schema drift | `prisma migrate diff` (migrations vs `schema.prisma`, shadow DB) | `lexflow_shadow` | "No difference detected" |

The 6 skipped tests are the live S3 tests in `storage-s3.test.ts`, which `skipIf` no S3 endpoint is configured. All rows were rerun after the last code change.

## 2. Progression during this phase (also observed)

| Step | Result |
|---|---|
| Baseline before changes | 19 files passed, 1 skipped · 174 passed, 6 skipped (180) |
| First full run attempt | Failed: P1001, Docker not running. Started Docker; not a code failure |
| After P0 fixes (grants, rate limit, identity tables) | Security suites 55/55; full 184 passed, 6 skipped (190) |
| Invite after migration 180000 | **Failed** (500, `permission denied for table users`): Prisma INSERT sends every defaulted column. Fixed by migration 180100 (column grants + guard trigger); re-run green |
| After P1 fixes | 72/73 on 7 suites: `handover.test.ts` asserted the old behaviour that moved work onto matters the recipient cannot open. Expectation changed on purpose (security fix) and a dedicated test added; then handover 7/7 and full 192 passed, 6 skipped (198) |
| After AI fixes | `ai-assistant.test.ts` 14/14; full 195 passed, 6 skipped (201) |
| After the independent reviews (ai-safety-reviewer, tenant-isolation-reviewer) and the assignable-roles endpoint | AI 15/15; 5 affected suites 42/42; role/auth suites 31/31; full run = row 1 above |

## 3. What each new or changed test proves

| File | Tests added | Proves |
|---|---|---|
| `privilege-escalation.test.ts` (new) | 11 | Branch Manager cannot invite Org Admin / Senior Advocate / Owner / Lawyer / Associate, can invite Case Manager and Intake; Org Admin can invite advocates but not a role holding `roles:manage` or Owner; cannot change, suspend or demote a member above them; a role-keeper cannot widen roles; resend/revoke of a higher invite is 403; refused grants are not stored; 5 wrong change-password attempts lock the account (423 on change-password **and** login); a correct change resets the counter; 8 parallel wrong guesses still lock; `GET /roles/assignable` lists only grantable roles (Branch Manager without `roles:read` included) |
| `matter-access.test.ts` (new) | 6 | Client-only documents hidden from assigned-only members on get, download, list and search; task assignee without case access → 422 on create and update; closed case + next hearing date → 422, no follow-up created; completed outcome with no date → 200; client-only upload for another matter's client → 404 before storage; same-case task edit still saves; follow-up hearing drops and does not notify an advocate who left the matter |
| `database-security.test.ts` | 3 | Runtime role cannot read `passwordHash` or `SELECT *` on users, cannot touch sessions/reset/verification tokens, cannot UPDATE/DELETE users; a planted INSERT (hash, suspended flag, lock) is refused; `role_permissions` of another firm invisible and inserts refused; **every** table with `organizationId` has RLS enabled and forced (catalog check) |
| `handover.test.ts` | 1 new, 1 changed | Work on matters the recipient cannot open is skipped and reported (`skipped: {hearings: 1, tasks: 1}`) |
| `pii-encryption.test.ts` | 1 | PAN backfill refuses to run as `lexflow_app` |
| `ai-assistant.test.ts` | 5 | Client update leaves out private document title, task detail and task events; a removed party's name does not appear and "Party removed" does; empty reply → 502 `AI_INVALID_OUTPUT`; crash → 500 with no internals; both audited (`empty_output`, `unexpected`); team-only document titles, task titles and the case description stay out of client updates; typed adjournment/cancellation reasons stay out of every draft |

## 4. Not tested (stated, not hidden)

- A real AI provider call: no key configured; all AI tests (record drafts and document Q&A) use a fake provider.
- PDF text and OCR: not installed (dependency approval), so not tested.
- The extraction worker as a separate process (`node dist/worker.js`): code path shared with the in-API worker, which E2E exercised; the separate process was not started.
- The extraction-request rate limit (30/hour/member): code-reviewed, not exercised by a test.
- The AI draft rate limit (30/hour/member) and `afterAuth` ordering: code-reviewed, not exercised by a test.
- Accept-invite lockout for existing users; follow-up hearing with a deactivated (rather than unassigned) advocate; the `post_processing` audit path.
- Live S3, SMTP/Resend, ClamAV in this pass (covered earlier by config tests only).
- CI workflows (never run on GitHub), load/performance, cross-browser beyond Edge, mobile devices.
- `lexflow_db` (your database) was **not** touched: no migration, seed or backfill.
