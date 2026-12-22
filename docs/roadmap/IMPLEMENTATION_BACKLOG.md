# LEXFLOW — Consolidated Implementation Backlog

> **Status:** Living document. Created 2026-12-22 in Phase 0 (repository audit and research).
> **Authority:** This is the single prioritized backlog. [IMPLEMENTATION_ROADMAP.md](../IMPLEMENTATION_ROADMAP.md) keeps the release definitions. [FEATURE_GAP_ANALYSIS.md](../FEATURE_GAP_ANALYSIS.md) keeps the original GAP-01..11 reference analysis. Neither is duplicated here; both are cross-referenced.
> **Evidence rule:** A status is only marked ✅ when the code exists **and** an automated test or a recorded manual check exercised it. Everything else is ◐ (partial), ✗ (missing) or 📐 (designed only, in `DATABASE_SCHEMA.md`).

---

## 1. Where the project actually stands (verified 2026-12-22)

| Area | Evidence | Status |
|---|---|---|
| Git | Branch `feat/release-1-mvp`, HEAD `caaf92d`. Local commits: 797ec0c, 8278174, deed885, 425ba51, a728ebd, caaf92d. Not pushed (origin at f2a889e). Stage 1–3 work is in the working tree, **uncommitted** pending the owner's approval. | — |
| Database | PostgreSQL 17 in Docker (`lexflow-postgres`, 127.0.0.1:5432). 4 roles: `lexflow` admin, `lexflow_migrator` schema owner (NOBYPASSRLS), `lexflow_app` runtime (DML only, **cannot** lift RLS), `lexflow_system` identity flows (DML only; the only runtime login for which the bypass flag works). FORCE RLS on 26 tenant tables. 4 migrations; the 2 from 2026-12-22 are applied to `lexflow_test` and `lexflow_preview`, **not yet to the dev DB `lexflow_db`** (needs owner approval, §7). | ✅ |
| Schema | **54 entities designed** in `DATABASE_SCHEMA.md` (all releases). **33 Prisma models implemented** for Release 1 (34 tables incl. `_prisma_migrations`). The other 21 are R2/R3 designs (see §6). | ◐ by design |
| Backend API | 15 modules (auth, organizations, users, roles, clients, lawyers, courts, cases, notes, hearings, documents, tasks, notifications, audit, dashboard). `docs/api/openapi.json` re-exported 2026-12-22: 112 operations / 84 paths, matches the code. | ✅ R1 |
| Backend tests | Vitest + Supertest, **79 tests in 8 files** (auth, tenant isolation, RBAC, RLS/DB security, cases/hearings, documents/tasks, API hygiene, security hardening). 79/79 passed 2026-12-22. | ✅ |
| Frontend | React 19 + Vite 8 + Tailwind 4 + shadcn-style primitives. **All Release 1 pages implemented against the real API** (Stage 1 done 2026-12-22): `tsc` clean, ESLint 0 errors, `vite build` OK; scripted browser pass over 20 routes / 4 detail pages / 6 dialogs with 0 console, page or API errors. Uncommitted. | ✅ R1 UI (not yet in CI) |
| E2E | Playwright, **8 tests in 5 specs** (`frontend/e2e/`): smoke over every R1 page, 403/404 guards, two-firm URL tampering, full matter lifecycle (browser in a non-IST time zone), invitations, conflict override. 8/8 passed 2026-12-22 against the synthetic scratch DB. | ✅ (local) |
| CI | `.github/workflows/ci.yml` written 2026-12-22. **Not yet executed on GitHub** (nothing pushed). Its steps were run locally; a fresh-database migrate + seed was checked. | ◐ |
| Redis/BullMQ | Compose service behind the `release-2` profile; no code uses it. | 📐 R2 |

---

## 2. Release ↔ phase crosswalk

The Master Product Vision (2026-12-22) uses Phases 0–10 and Releases 1–4. The existing roadmap uses Phases 0–14 and Releases 1–3. They agree on content; this table is the mapping. **No accepted ADR changes.**

| Master phase | Content | Existing roadmap phase | Release |
|---|---|---|---|
| 0 | Audit, research, backlog | 0–3 | — |
| 1 | Build stabilization, auth, tenant security, infra | 4–5 | R1 |
| 2 | Firms, users, roles, lawyers, clients | 5–6 | R1 |
| 3 | Cases, parties, assignments | 6 | R1 |
| 4 | Courts, hearings, calendar, timelines | 7 | R1 (deadlines → R2) |
| 5 | Documents, tasks, notes | 8 | R1 (approvals → R3) |
| 6 | Notifications, communication, client portal | 10, portal from R3 | R2 |
| 7 | Billing, expenses, reporting | 9, 11 | R2 |
| 8 | AI, OCR, document intelligence, research | 14 | R3 |
| 9 | SaaS admin, approved integrations | 10 (integrations), new | R4 |
| 10 | Hardening, E2E, staging, production readiness | 12–13 | R4 (E2E/CI start in R1) |

**Release 4 — Production SaaS** is new in the Master Vision. It takes subscription and plan management, usage metering, branding, custom domains, webhooks, multi-region strategy and the production-readiness gate. These were previously spread across R3 and "future".

---

## 3. Priority and sizing conventions

- **P0** — blocks a working Release 1 or is a security defect.
- **P1** — needed for Release 1 acceptance.
- **P2** — Release 2.
- **P3** — Release 3/4.
- **Size:** S ≤ ½ day, M ≈ 1–2 days, L ≈ 3–5 days, XL > 1 week (single engineer with AI assistance).
- **Deps:** IDs that must be done first.

---

## 4. Stage plan (dependency order)

Each stage ends with a demonstrable, tested increment. The stages are the execution grouping of the backlog items in §5.

### Stage 1 — Build green (Master Phase 1) — ✅ **done 2026-12-22** (pending commit approval)
**Goal:** the full Release 1 UI builds, runs against the real API and covers every R1 module.
- **Items:** BL-F01 … BL-F10 (F10 finished in Stage 2), BL-D01 (finished in Stage 2).
- **Files:** `frontend/src/features/{hearings,documents,tasks,team,courts,audit,settings,notifications}/*Page*.tsx`, `frontend/src/routes/router.tsx`.
- **API contracts:** existing only (no new endpoints). Exception: `GET /organizations/current/access`, which is already coded.
- **DB changes:** none.
- **Tests:** `pnpm -r typecheck`, `pnpm --filter @lexflow/frontend build`, the backend suite, and a manual browser pass of the lifecycle with two demo firms.
- **Acceptance:**
  - `pnpm build` exits 0.
  - Every sidebar route renders real data.
  - Every visible button works or is disabled with a reason.
- **Blockers:** the dev DB has partial seed data. Workaround: a scratch DB `lexflow_preview`, or a user-approved `db:reset`.

### Stage 2 — Prove it (Master Phase 1/10, early) — ✅ **done 2026-12-22 locally**; ◐ CI's first GitHub run pending
**Goal:** regressions are caught automatically.
- **Not done:** BL-T04 (depends on BL-R1-07), BL-T05 (aborted-upload test).
- **Items:** BL-T01 … BL-T06, BL-CI01.
- **Files:** `frontend/e2e/*.spec.ts`, `frontend/playwright.config.ts`, `.github/workflows/ci.yml`, plus new backend test files.
- **Acceptance:**
  - CI runs lint, typecheck, unit/integration tests (Postgres service) and Playwright smoke on every PR.
  - Green on the branch.

### Stage 3 — Close R1 security gaps (Master Phase 1–2) — ◐ **R1-04, SEC01, SEC02, OPS-01 done 2026-12-22**; SEC03, SEC04 open
- **Items:** BL-R1-04, SEC-GAP-03 (BL-SEC01), BL-SEC02, BL-SEC03, BL-SEC04, BL-OPS-01.
- **DB changes (done):**
  - `audit_logs` action values `access.denied`, `access.not_found`, `access.denied_organization` (no schema change; `action` is free text).
  - `clients.panCiphertext` + `clients.panLast4` (migration `20261222090100_client_pan_encryption`); legacy `clients.pan` to be dropped after every environment is backfilled.
  - `lexflow_rls_bypass()` restricted to `lexflow_system` + schema owner (migration `20261222090000_restrict_rls_bypass`).
- **Acceptance:** see [SECURITY_AND_PRIVACY_REQUIREMENTS.md](../security/SECURITY_AND_PRIVACY_REQUIREMENTS.md) §6.

### Stage 4 — Real-world R1 completeness (Master Phase 3–5)
- **Items:** BL-R1-01 … BL-R1-03, BL-R1-05 … BL-R1-10.
- **DB changes:**
  - `documents.deletedAt` restore path.
  - Provenance fields on `court_case_references` and `hearings`.
  - An order record (R1-09).
- **Acceptance:** the scenario catalog moves from 21 covered to ≥ 30 covered.

### Stage 5 — Release 2: complete law-firm operations (Master Phase 6–7)
- **Items:** BL-R2-01 … BL-R2-10.
- **DB changes:** the R2 entities in §6. Each gets a migration and RLS policy, following the pattern in migration `…_rls`.
- **Blockers / decisions needed:** invoice numbering and GST fields, payment gateway, SMTP provider, SMS/WhatsApp provider. All are open in [DOCUMENTATION_INVENTORY.md](../DOCUMENTATION_INVENTORY.md).

### Stage 6 — Release 3: intelligent LegalTech (Master Phase 8)
- **Items:** BL-R3-01 … BL-R3-08.
- **Blockers:**
  - An AI provider decision.
  - A DPDP-compliant processing basis for sending client documents to any third-party model.
  - Licensed or official legal-source access (see [INDIAN_LEGAL_SOURCE_REGISTER.md](../research/INDIAN_LEGAL_SOURCE_REGISTER.md)).

### Stage 7 — Release 4: production SaaS (Master Phase 9–10)
- **Items:** BL-R4-01 … BL-R4-08.
- **Gate:**
  - Staging deployment.
  - Restore drill.
  - External penetration test.
  - UAT with practising advocates.
- **Not** gated on test counts alone.

---

## 5. Backlog items

### 5.1 Frontend completion (Stage 1)

| ID | Item | P | Size | Deps | Acceptance criteria |
|---|---|---|---|---|---|
| BL-F01 ✅ | `HearingsPage` + `HearingDetailPage` (list with upcoming/past/all, status, advocate, court and "only my hearings" filters, all kept in the URL; detail with outcome/reschedule/cancel, link to case). Advocate + court filters added 2026-12-22 (`e2e/real-use.spec.ts`) | P0 | M | — | Filters drive the URL; outcome creates a follow-up hearing visible on the case; cancel requires reason; 409 conflict surfaces the conflicting hearings |
| BL-F02 ✅ | `CalendarPage` (month grid + day agenda + list view, IST, uses `/hearings/calendar`), "Day board" link and `.ics` export of the month (case numbers only by default; party names opt-in; audited). No week view | P0 | M | F01 | Day cells show count + titles; clicking opens hearing; empty, loading, error states |
| BL-F03 ✅ | `DocumentsPage` + `DocumentDetailPage` (list, upload, version history with per-version download and SHA-256, "Upload new version", "Recently deleted" with restore, download via authorized stream, delete, access log for permitted roles) | P0 | M | — | Download goes through API (no public URL); access log rows appear after download; visibility respected per role |
| BL-F04 ✅ | `TasksPage` (board by status with drag-and-drop + list view, filters, detail sheet) | P0 | M | — | DONE move with open prerequisites shows the 422 blocker list and reverts the card |
| BL-F05 ✅ | `TeamPage` + `LawyerDetailPage` (lawyers, staff, workload, assigned matters) | P1 | M | — | Lawyer detail lists active matters and upcoming hearings from API |
| BL-F06 ✅ | `CourtsPage` + `CourtDetailPage` (directory, court types, locations/courtrooms) | P1 | S | — | Create/edit restricted to `courts:manage`; others read-only with reason |
| BL-F07 ✅ | `AuditPage` (search by actor/entity/action/date, detail diff) | P1 | S | — | Only users with `audit:read`; pagination; PII never shown in diffs |
| BL-F08 ✅ | `SettingsPage` (organization profile, members & invitations, roles & permission matrix, my sessions with revoke, my access) | P0 | L | — | Role edit blocked for system roles; revoke session logs the other device out on next refresh |
| BL-F09 ✅ | `NotificationsPage` (list, mark read/all read, deep links) | P1 | S | — | Bell count and page stay in sync |
| BL-F10 ✅ | Route guards: `/dashboard` guarded by `org:read`; role-aware home redirect; 403 page naming the role; not-found page | P1 | S | F01–F09 | Direct URL to a forbidden route shows 403 page, not a blank screen. Evidence: `e2e/permissions.spec.ts` |

### 5.2 Testing and CI (Stage 2)

| ID | Item | P | Size | Deps | Acceptance criteria |
|---|---|---|---|---|---|
| BL-T01 ✅ | Playwright E2E: full lifecycle (login → client → case → hearing → outcome → document → task). Archive step not yet included | P1 | M | Stage 1 | Runs headless in CI against seeded test DB. Evidence: `e2e/lifecycle.spec.ts` (+ `workflows.spec.ts`), passing locally |
| BL-T02 ✅ | Playwright E2E: two-tenant isolation through UI (URL tampering with other firm's IDs → 404) | P1 | S | T01 | Pass. Evidence: `e2e/isolation.spec.ts` (also checks the attempt is audited) |
| BL-T03 ✅ | Backend test: suspended membership loses access immediately (next request 401/403) | P1 | S | — | Test exists and passes: `security-hardening.test.ts` |
| BL-T04 | Backend test: case reassignment & lawyer leaving the firm (cases remain, access removed) | P1 | S | R1-07 | Pass |
| BL-T05 | Backend test: upload aborted mid-stream leaves no orphan DB row or file | P1 | S | — | Pass |
| BL-T06 ✅ | Backend test: malformed/malicious upload (MIME spoof, double extension, oversize) rejected | P1 | S | — | Pass: `documents-tasks.test.ts` + `security-hardening.test.ts`. Archive-bomb inspection not applicable: archives are not an accepted type |
| BL-CI01 ◐ | GitHub Actions: install, lint, typecheck, backend tests with Postgres 17 service (roles via init script), frontend build, Playwright smoke; `pnpm audit --prod` | P1 | M | — | Required check on PRs to `develop`. Written 2026-12-22 (`.github/workflows/ci.yml`); first GitHub run and branch-protection setting pending. Dependency audit is report-only (SEC-GAP-11) |
| BL-D01 ✅ | Docs hygiene: re-export `openapi.json`; refresh stale `TEST_REPORT.md`; roadmap Phase 12 note (PII reveal & audit API already exist); clarify 54 designed vs 33 implemented entities | P1 | S | — | Docs match code |

### 5.3 Release 1 completeness and security (Stages 3–4)

| ID | Item | P | Size | Deps | Acceptance criteria |
|---|---|---|---|---|---|
| BL-R1-01 ✅ | Duplicate detection (soft): warn on same client name+phone/email/PAN within tenant; warn on duplicate CNR or court case number within tenant | P1 | M | — | Warning, not block; two firms with identical client names never see each other. Done 2026-12-22: `POST /clients/duplicate-check` (name, email, phone by last 10 digits, PAN only for `clients:pii_reveal`), `POST /cases/duplicate-check` (CNR incl. recorded references, court case number; unassigned matters counted, not described). Evidence: `test/real-use.test.ts`, `e2e/real-use.spec.ts` |
| BL-R1-02 ✅ | CNR added later to an existing case with audit/timeline event. Relax validation per the [source register §3.1](../research/INDIAN_LEGAL_SOURCE_REGISTER.md): hard-check 16 alphanumerics (no hyphens/spaces); the official district layout `[A-Z]{4}\d{12}` (state·district·establishment·6-digit serial·year) becomes a soft warning, because the current hard regex `^[A-Z]{4}[A-Z0-9]{2}\d{10}$` may reject unverified HC/SC formats | P1 | S | — | Timeline shows "CNR recorded"; a non-district 16-char CNR is accepted with a warning. Done 2026-12-22 (`CNR_RECORDED/CHANGED/REMOVED` events; copy CNR + link to the official eCourts portal, no scraping). Evidence: `test/real-use.test.ts`, `e2e/real-use.spec.ts` |
| BL-R1-03 ✅ | Adjournment workflow polish: outcome ADJOURNED requires next date or "date awaited"; previous hearing preserved; tasks due before the old date offered for re-dating | P1 | M | F01 | Scenario S-07/S-08 covered. Done 2026-12-22: `nextDateAwaited`, related tasks offered for re-dating (never automatic). Evidence: `test/closure-adjournment.test.ts`, `e2e/release1-ops.spec.ts` |
| BL-R1-04 ✅ | Audit denied access (403 and tenant-scoped 404 on protected resources) with rate-limited logging | P0 | S | — | Audit search shows `access.denied` / `access.not_found` with actor, route, entity id; no payload content. Evidence: `security-hardening.test.ts`, `e2e/isolation.spec.ts` |
| BL-R1-05 ✅ | Document restore (soft-delete undo within retention window) and "upload new version" endpoint | P1 | M | — | Version history ordered; restore audited. Done 2026-12-22 (`DOCUMENT_RESTORE_WINDOW_DAYS`, default 30). Evidence: `test/document-versions.test.ts`, `e2e/release1-ops.spec.ts` |
| BL-R1-06 ✅ | Case closure checklist: disposal requires outcome, date; warns on open tasks and future hearings; archive after disposal | P1 | M | — | Scenario S-28 covered. Done 2026-12-22: `GET /cases/:id/closure-check`, disposal date (stored in `closedAt`), future hearings cancelled only when ticked. **Behaviour change:** closing no longer auto-cancels hearings. Evidence: `test/closure-adjournment.test.ts`, `e2e/release1-ops.spec.ts` |
| BL-R1-07 ✅ | Bulk reassignment when a lawyer leaves (cases, tasks, future hearings) in one transaction | P1 | M | — | Audit entry per moved record; notifications to new assignees. Done 2026-12-22: `GET /lawyers/:id/handover-preview`, `POST /lawyers/:id/handover`. Evidence: `test/handover.test.ts`, `e2e/release1-ops.spec.ts` (dialog only) |
| BL-R1-08 | Provenance fields: `source` (MANUAL / IMPORTED / OFFICIAL_PORTAL_REFERENCE) and `lastVerifiedAt`/`verifiedById` on court references and hearings | P1 | S | — | UI shows "Manually entered — last verified …"; nothing claims official sync |
| BL-R1-09 | Structured order/judgment record linked to hearing + document (date, type, summary entered by user) | P1 | M | R1-05 | Order appears in case timeline |
| BL-R1-10 ✅ | Data export for a firm (owner-only, async-safe for R1 size: JSON/CSV zip of tenant data, excluding secrets) | P1 | M | — | Export audited; only owner; includes all tenant tables. Done 2026-12-22 as one JSON file (tables discovered from the Prisma schema; sessions, password/token hashes, ciphertext and storage keys excluded; PAN masked; files listed with checksums, not embedded). Evidence: `test/real-use.test.ts` |
| BL-SEC01 ✅ | **SEC-GAP-03**: encrypt PAN at rest (AES-256-GCM, key from env/KMS, key id stored; masked value kept for display) | P0 | M | — | DB dump shows ciphertext; reveal still works and is audited. Evidence: `security-hardening.test.ts`; backfill run on the scratch DB (2 → 0 plaintext) |
| BL-SEC02 ✅ | Restrict `app.rls_bypass`: move system operations to a dedicated `SECURITY DEFINER` path or a separate role so the runtime role cannot set the bypass | P0 | M | — | Test: runtime role setting the GUC sees 0 cross-tenant rows. Done with a separate `lexflow_system` login; evidence `security-hardening.test.ts` |
| BL-SEC03 ✅ | Rate limiting coverage review (login, refresh, password reset, uploads, PAN reveal, export) | P1 | S | — | Per-route limits documented and tested. Done 2026-12-22: auth 20/15 min, API 600/min, downloads 120/min, refresh 300/15 min, PAN reveal 60/15 min, firm export 10/h (per IP). Evidence: PAN-reveal 429 test in `test/real-use.test.ts` |
| BL-SEC04 | Upload hardening — **already present:** size limit, extension + MIME + content-signature checks, one file per request, `nosniff` attachment download. **Remaining:** per-type size limits, filename sanitisation review, AV hook interface (ClamAV optional) | P1 | S | T06 | Rejected files leave no residue |
| BL-OPS-01 ✅ | Backup & restore runbook + scripted `pg_dump`/restore drill into a scratch DB with verification queries; document storage backup | P0 | M | — | Drill performed and recorded with timestamp and row counts. [Runbook](../operations/BACKUP_AND_RESTORE_RUNBOOK.md); first drill PASS 2026-12-22 (scratch DB) |

### 5.3a Real-use additions (2026-12-22, inside Release 1 scope)

| ID | Item | Status | Evidence |
|---|---|---|---|
| BL-R1-11 ✅ | **Daily board** `/hearings/board?d=`: the firm's hearings for one IST day grouped by court → bench/hall, ordered by cause-list item number; advocate/court filters; phone layout; print stylesheet (always white, footer says it is not the official cause list) | Done | `e2e/real-use.spec.ts`; print checked as PDF |
| BL-R1-12 ✅ | **Calendar file export** `GET /hearings/calendar.ics` (≤ 100 days; minimal by default, party names with `detail=full`; audited `hearing.calendar_export`) | Done | `test/real-use.test.ts`, `e2e/real-use.spec.ts` |

### 5.4 Release 2 — complete law-firm operations (Stage 5)

| ID | Item | P | Size | Deps | Acceptance criteria |
|---|---|---|---|---|---|
| BL-R2-01 | Conflict-of-interest check (`ConflictCheck`, `ConflictCheckResult`) on client and opposing parties at intake, with override reason | P2 | L | R1-01 | Hits on prior parties across the firm; decision audited |
| BL-R2-02 | Billing: `OrganizationBillingSettings`, `FeeAgreement` (fixed/hourly/milestone), `Invoice`/`InvoiceItem` with GST fields, `Payment` (idempotency key, unique per reference), `Expense`, `Refund`; PDF invoice | P2 | XL | decisions | Duplicate payment rejected (no scenario yet; add one with the billing design); overdue status computed; totals in paise integers |
| BL-R2-03 | BullMQ jobs: notification delivery with retry/backoff, `NotificationDelivery` status, dead-letter, job dashboard for admins | P2 | L | Redis | Provider outage → retries then FAILED with reason visible |
| BL-R2-04 | Hearing/deadline reminders (`LegalDeadline`, `DeadlineReminder`), configurable lead times, `NotificationPreference` | P2 | L | R2-03 | Reminder sent once per schedule; idempotent |
| BL-R2-05 | Client intake (`IntakeRequest`, `ContactBlacklist`) → conversion to client + case | P2 | M | R2-01 | Transactional conversion |
| BL-R2-06 | Reports: case disposal/outcome, lawyer workload, ageing, financial; CSV/PDF export with permission checks | P2 | L | R2-02 | Exports audited |
| BL-R2-07 | Saved views and advanced filters (per user, per list) | P2 | M | — | Stored server-side, tenant-scoped |
| BL-R2-08 | Court holidays and working-day calendar per court/state; hearing scheduling warns on holidays | P2 | M | — | Configurable by admin; no fabricated holiday data shipped |
| BL-R2-09 | Restricted confidential notes (note-level visibility) and communication templates | P2 | M | — | Notes hidden from roles without access, including in search |
| BL-R2-10 | Email provider integration (SMTP / transactional), with delivery status | P2 | M | R2-03 | Works unconfigured → logs + in-app only |

### 5.5 Release 3 — intelligent LegalTech (Stage 6)

| ID | Item | P | Size | Deps | Acceptance criteria |
|---|---|---|---|---|---|
| BL-R3-01 | Client portal (separate client role, case summary, shared documents, messages) | P3 | XL | R2-09 | Client sees only own shared items; internal notes 403 |
| BL-R3-02 | OCR pipeline (Tesseract or provider) → searchable text, stored per version | P3 | L | R2-03 | Original file never modified |
| BL-R3-03 | Document summarizer with page references; output labelled "AI-generated — unverified" | P3 | L | R3-02, AI decision | Every claim cites page; human must accept before it enters the case record |
| BL-R3-04 | Timeline / deadline extraction as **suggestions** requiring lawyer confirmation | P3 | L | R3-02 | Incorrect AI date never auto-written (no scenario yet) |
| BL-R3-05 | Legal research assistant over approved sources only, citations verified to exist before display | P3 | XL | source licensing | Unsupported judgment reference flagged (no scenario yet) |
| BL-R3-06 | Semantic search (pgvector, tenant-scoped, RLS-protected) | P3 | L | R3-02 | Cross-tenant retrieval test |
| BL-R3-07 | Drafting assistant (notices, letters) from firm templates; output editable, never filed | P3 | L | AI decision | — |
| BL-R3-08 | Document intelligence: duplicate detection by checksum, classification, version diff, watermarked export | P3 | L | R1-05 | — |

### 5.6 Release 4 — production SaaS (Stage 7)

| ID | Item | P | Size | Deps | Acceptance criteria |
|---|---|---|---|---|---|
| BL-R4-01 | Plans, subscriptions, usage limits and metering | P3 | XL | R2-02 | Limits enforced server-side |
| BL-R4-02 | Branches / multi-office (`Branch`) | P3 | M | — | — |
| BL-R4-03 | Two-factor authentication (`UserTwoFactorAuth`) | P2 | M | — | Could be pulled into R2 if a pilot firm requires it |
| BL-R4-04 | Webhooks and integration API (signed, per-tenant secrets) | P3 | L | — | — |
| BL-R4-05 | Observability: structured logs already have request IDs → add error tracking, metrics, alerts, job monitoring | P3 | M | R2-03 | — |
| BL-R4-06 | Production deployment: Docker images, secrets management, object storage for documents, TLS | P3 | L | OPS-01 | — |
| BL-R4-07 | External security assessment and remediation | P3 | — | R4-06 | Report on file; criticals closed |
| BL-R4-08 | UAT with practising advocates using synthetic data; sign-off | P3 | — | Stage 6 or earlier | Signed checklist |
| BL-OPS-02 | SMS/WhatsApp via an authorized provider (opt-in, DLT registration in India) | P3 | M | R2-03, credentials | Never enabled without configured provider |

### 5.7 Explicitly out of scope until authorized

- Automatic scraping of eCourts, High Court or Supreme Court sites. CAPTCHA-protected services must not be bypassed. Official API access needs an approved application (see the source register). Until then, only manual entry and a "verify on official portal" deep link.
- Payment gateway capture. Billing records payments manually until a gateway, reconciliation and security design are approved.
- Any AI feature that writes to official case fields without human confirmation.

---

## 6. Designed-but-not-built entities (21 of 54)

These come from `DATABASE_SCHEMA.md` and are mapped to backlog items. Building any of them needs a migration, RLS policy, composite tenant FKs, and tests.

| Entity | Backlog |
|---|---|
| UserTwoFactorAuth | BL-R4-03 |
| Branch | BL-R4-02 |
| HearingDocument | BL-R1-09 (or folded into the order record) |
| DocumentApproval | BL-R3-08 / approvals |
| LegalDeadline, DeadlineReminder | BL-R2-04 |
| IntakeRequest, ContactBlacklist | BL-R2-05 |
| ConflictCheck, ConflictCheckResult | BL-R2-01 |
| NotificationPreference, NotificationDelivery | BL-R2-03/04 |
| OrganizationBillingSettings, FeeAgreement, Invoice, InvoiceItem, Payment, Expense, Refund | BL-R2-02 |
| ResearchMaterial | BL-R3-05 |
| AIProcessingJob | BL-R3-02..07 |

---

## 6a. Defects found and fixed during Stage 1 (2026-12-22)

| Defect | Impact | Fix |
|---|---|---|
| `Button asChild` passed `[spinner, child]` to Radix `Slot` | Any page with a link-styled button (Calendar, Hearings) crashed with "Slot failed to slot onto its children" | `components/ui/button.tsx` renders `Slot` with the single child only |
| Keyboard drag on the task board moved 25 px per arrow press | Board was not operable without a mouse | Column-jump keyboard coordinate getter in `TasksPage.tsx` |
| Weekday + date formatters duplicated the date ("Thu, 31 Dec, 31 Dec 2026") | Cosmetic, on hearing pages and dashboard | `formatFullDate` in `lib/utils.ts` |
| `setState` inside effects (React hooks lint) in dialogs, search input, picker, verify-email | Extra renders; lint errors | Keyed remount for dialogs; state adjusted during render elsewhere |

## 6b. Found and fixed during Stages 2–3 (2026-12-22)

| Finding | Impact | Fix |
|---|---|---|
| `/dashboard` unguarded although its API needs `org:read`; every sign-in and unknown URL sent users there | A role without `org:read` (client portal) would land on a page whose data is refused | Role-aware home redirect; `/dashboard` guarded; 403 page names the role (BL-F10) |
| Runtime role could lift RLS with `app.rls_bypass` | SEC-GAP-01 | Separate `lexflow_system` login; bypass function checks the role |
| Several docs over-stated UI and test coverage (hearing filters, week view, versions list, "immutable" checksums, untested API areas marked ✅) | Readers would trust features that do not exist | Corrected in this backlog, the security doc, the acceptance criteria and the product docs |
| `z.coerce.date()` ran before the `null` branch, so "no date" was stored as 1 Jan 1970 (tasks, filing date) and required dates accepted null | Tasks without a due date showed as overdue since 1970 | Literal branches first; required dates reject null/''. `test/validation-regressions.test.ts` |
| Phones: 88 px header overflow on every page, 393 px on the dashboard | Sideways scrolling on mobile | `min-w-0` / `grid-cols-1`; 0 px overflow measured on all main pages |
| Phone validator rejected "+91 98765 43210" (spaces inside the number) | The most common way of writing an Indian number was refused | Spaces, hyphens and brackets ignored for the check; stored as entered |
| "Court Hall Court Room 101": the prefix was added to names that already say "Court Room"/"Bench" | Wrong venue text on lists, calendar and board | `hallLabel()` prefixes bare numbers only |
| Calendar export file named by UTC date (Dec export named 30 Nov) | Confusing file names | Named by the IST day (`istYmd`) |

## 7. Open decisions (need the product owner)

1. **Dev DB reset.** `lexflow_db` has partial seed data. Do we approve `pnpm --filter @lexflow/backend db:reset`, which is destructive to the dev DB only?
   **Alternative without a reset:** apply the two 2026-12-22 migrations to `lexflow_db` (`pnpm --filter @lexflow/backend db:deploy`, additive) and encrypt its existing PAN values (`pnpm --filter @lexflow/backend pii:backfill --apply`). Until one of the two is done, the API started against `lexflow_db` cannot use the `lexflow_system` login for identity flows.
2. **Invoice numbering and GST.** Format, per-FY reset, and GSTIN handling.
3. **Providers.** Email, SMS/WhatsApp (DLT), payment gateway.
4. **AI provider and data-processing basis** under the DPDP Act.
5. **Hosting region and object storage** for documents (data residency).
