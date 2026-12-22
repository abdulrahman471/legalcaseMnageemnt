# LEXFLOW — Technical Debt and Gaps (consolidated)

> **Status date:** 2026-12-22. Branch `feat/release-1-mvp`.
>
> **Consolidates:**
> - [docs/audit/LEXFLOW_REMAINING_GAPS.md](../audit/LEXFLOW_REMAINING_GAPS.md) (findings register);
> - [docs/audit/LEXFLOW_RELEASE_READINESS.md](../audit/LEXFLOW_RELEASE_READINESS.md);
> - [docs/FEATURE_GAP_ANALYSIS.md](../FEATURE_GAP_ANALYSIS.md) (GAP-01..11);
> - [IMPLEMENTATION_BACKLOG.md](IMPLEMENTATION_BACKLOG.md) (open `BL-*`);
> - [docs/integrations/INTEGRATION_AUDIT.md](../integrations/INTEGRATION_AUDIT.md);
> - new observations made while writing this roadmap (marked **NEW**).
>
> **Source of truth:** the original registers stay authoritative for their IDs. This file only groups items and links each one to the roadmap feature it blocks. When an item closes, update the source register first, then this table.
>
> **Status of fixes in the working tree:** several items below are being fixed in the working tree right now. They are marked **IN_PROGRESS**: TEAM-08, AUTH-10, RBAC-09, DOC-TX, HAND-02/03 and AI-08. That includes the staged `sync-system-roles.ts` and `email-verification.ts`, the unstaged `assertNoOpenTransaction`, the handover changes, and the untracked `transaction-guard.test.ts`. None is closed until its regression test passes and is recorded in the source register.

---

## 1. Release blockers (must close before any real client data)

| ID | Sev | Item | Source | State | Blocks |
|---|---|---|---|---|---|
| TEAM-08 | P1 | A revoked or expired invite leaves a pending global user that blocks self-registration and password reset for that email | REMAINING_GAPS §B | IN_PROGRESS | pilot |
| AUTH-10 | P1 | Email verification is never enforced | REMAINING_GAPS §B | IN_PROGRESS (`backend/src/shared/security/email-verification.ts`, staged; `frontend/src/features/auth/VerifyEmail.tsx`) | pilot, F24 |
| AUTH-11 | P2 | The banner says "resend from Profile", but no UI calls `/auth/resend-verification` | REMAINING_GAPS §B | open | pilot |
| RBAC-09 | P1 | Changing `permissions.ts` never updates existing firms' system roles | REMAINING_GAPS §B | IN_PROGRESS (`backend/scripts/sync-system-roles.ts`, `role-sync.test.ts`, staged) | **every new permission key in this roadmap** |
| DOC-TX | P2 | Malware scan and `storage.put` run inside the upload's DB transaction | REMAINING_GAPS §B | IN_PROGRESS (`documents.service.ts`, `shared/db/prisma.ts` `assertNoOpenTransaction`, unstaged) | F36 and all connectors |
| RET-04/05/06 | P1 | No code for retention policy, legal hold or erasure; the columns `retentionDays` and `retentionUntil` are unused | REMAINING_GAPS §C | open | F47 |
| AUTH-12 | P1 | No MFA | REMAINING_GAPS §B | open | F25 |
| DB-DEV-01 | P0 (environment) | `lexflow_db` lacks 5 migrations and the PAN backfill | REMAINING_GAPS §B | **owner approval needed** | local dev parity |
| BL-CI01 | P1 | CI workflows have never run on GitHub (`.github/workflows/ci.yml`, `release.yml`) | Backlog §5.2 | open (needs a push, which needs owner approval) | every release |
| AI-PROV | P1 | AI is tested only with a fake provider. The provider's data terms are not recorded. There is no DPDP basis for sending documents. | `docs/security/AI_ASSISTANT.md` §7 | owner decision | F01–F10 with real data |
| HOSTING | P1 | No deployment target, hosted backups or region | RELEASE_READINESS #14; INTEGRATION_AUDIT §H | owner decision | F28, F29 |

## 2. Security and data integrity (open)

| ID | Sev | Item | State | Next step / roadmap link |
|---|---|---|---|---|
| HAND-02 | P3 | Handover preview and move ignore the caller's own case scope; the preview does not show what will be skipped | IN_PROGRESS | Scope by caller; F16 |
| HAND-03 | P3 | Handover re-reads the recipient's access profile per case (2 queries per case) | IN_PROGRESS | Load once |
| AI-08 | P3 | Post-processing failure audit has no dedicated test | IN_PROGRESS (`ai-assistant.test.ts`, unstaged) | Test |
| AI-04 | P3 | AI rate-limit value itself is not exercised by a test | open | Test |
| AUTH-03c | P3 | Lockout on accept-invite for an existing user is untested | open | Test |
| GAP-PERM-03 | P2 | `reports:read` is a dead permission (no route uses it) | open | Decision PERM-D3; F41, F44 |
| PERM-D1/D2 | — | Who may hand out advocate roles | owner decision | RELEASE_READINESS §3 |
| CLI-SCOPE | P2 | Client list and search are firm-wide for every `clients:read` holder | product decision | Blocks F11 and F13 detail; F22 |
| CNR-UNIQ | P2 | No DB uniqueness on `cases.cnrNumber` (soft warning only) | open | Partial unique index after a data check |
| DOC-HASH | P2 | SHA-256 is stored at upload and never re-verified | open | F09 (verify-hash), F27 |
| RL-MEM | P2 | The rate-limit store (including the AI draft limiter) is in-memory per process | open | Shared store before more than one replica; F39 |
| CE-TRUNC | P3 | `case_events` has no TRUNCATE trigger (grants already deny TRUNCATE) | open | Migration; F27 |
| DEF-PRIV | P3 | Default privileges give future tables full DML to runtime roles | open, **urgent for the new tables** | `document_extractions`, `document_chunks` and `ai_outputs` (IN_PROGRESS) must get explicit grants and `FORCE RLS` in their migration. Add a catalog test that every `organizationId` table is forced-RLS and has the expected grants. |
| AUD-05 | P2 | Identity events without an organization can be read by no one in the app | open | Needs a platform-admin design; F27, F30 |
| EMAIL-LOG | P2 | Recipient masked on failure (typecheck only); the dev console adapter prints full messages | partly fixed | Test the mask |
| BL-SEC04 | P1 | Upload hardening remainder: per-type size limits, filename sanitisation review, AV hook (the hook now exists) | open | Required by F36 limits |
| SEC-GAP-11 | P3 | Dependency audit is report-only; 2 HIGH findings inside the Prisma CLI | open | Triage |

## 3. Workflow and product defects (Release 1 scope)

| ID | Sev | Item | State |
|---|---|---|---|
| UNASSIGN-01 | P2 | Unassign can remove the only LEAD advocate, or the caller's own access | open bug |
| CASE-CLIENT | P2 | Changing a case's primary client leaves its documents on the old client (data drift) | BROKEN |
| HEAR-PART | P2 | No UI for hearing participants or attendance; `setAttendance` is not audited | partial |
| TASK-ARCH | P2 | Tasks on archived or closed cases remain editable | BROKEN (minor) |
| HEAR-01b | P3 | Inactive-advocate branch of the follow-up hearing logic is untested | open |
| SEARCH-ERR | P3 | Global search error message is untested in a browser | open |
| TEAM-09-UI | P3 | Invite dialog using `GET /roles/assignable` is untested in a browser | open |
| ORG-02 | P2 | No onboarding wizard | NOT_IMPLEMENTED |
| COURT-HOL | P1 | No court holiday or working-day calendar | NOT_IMPLEMENTED; F20 |
| BL-T04 | P1 | Test: case reassignment when a lawyer leaves | Check whether `handover.test.ts` now covers it; if so, mark it closed in the backlog |
| BL-T05 | P1 | Test: an upload aborted mid-stream leaves no orphan row or file | open; becomes more important with DOC-TX |
| BL-R1-08 | P1 | Provenance fields (`source`, `lastVerifiedAt`, `verifiedById`) on court references and hearings | open; prerequisite for F37 |
| BL-R1-09 | P1 | Structured order and judgment record linked to a hearing and a document | open; feeds F05 and F20 |

## 4. Original reference gaps (FEATURE_GAP_ANALYSIS GAP-01..11), current state

| Gap | Name | Current state | Roadmap feature |
|---|---|---|---|
| GAP-01 | Intake and conflict screening | NOT_IMPLEMENTED (duplicate checks only) | F12, F13 |
| GAP-02 | Deadlines and limitation tracker | PARTIALLY (insights and task due dates) | F20 |
| GAP-03 | Document approval workflow | NOT_IMPLEMENTED (AI-output approval IN_PROGRESS) | F18 |
| GAP-04 | Billing and INR invoicing | NOT_IMPLEMENTED | F14, F15 |
| GAP-05 | Client portal | NOT_IMPLEMENTED (foundations) | F46 |
| GAP-06 | Research and knowledge library | NOT_IMPLEMENTED / BLOCKED_EXTERNAL | F01, F19 |
| GAP-07 | Branches and DR | NOT_IMPLEMENTED / PARTIALLY (runbook + drill) | F21, F28 |
| GAP-08 | Indian court hierarchy | Done for Release 1 (court types, global directory, CNR) | — |
| GAP-09 | Hearing conflict detection | Done for Release 1 (conflict 409 with override reason) | F16 (workload v2) |
| GAP-10 | Document versioning | **Done** (`document-versions.test.ts`); the gap document is stale (REMAINING_GAPS §E) | F07 (diff) |
| GAP-11 | Parties and opposing counsel | Done for Release 1 (`CaseParty`) | F13, F45 |

## 5. Architectural debt (NEW unless noted)

| Item | Detail | Recommendation |
|---|---|---|
| No job runner | Reminders, email retries, extraction, exports, connectors and agents all need background work. ADR-010 plans BullMQ for Release 2. The extraction slice is building a Postgres lease worker (`DocumentExtraction.lockedUntil`/`attempts`). | Define a single `backend/src/shared/jobs/` interface now, so a second, divergent queue does not appear. Owner to confirm against ADR-010. |
| No domain-event outbox | Workflows (F31), agents (F50) and webhooks (F39) need reliable "after commit" events. `case_events` is a user-facing timeline, not an outbox. | Add a `domain_events` outbox table when F31 starts. Do not overload `case_events`. |
| Worker identity | Cross-tenant job claiming needs `lexflow_system`; content processing must run as `lexflow_app` under `withTenant`. | Document the pattern in `docs/ARCHITECTURE.md` with the first worker. |
| Full-text search language | PostgreSQL FTS with the `english` configuration will mishandle Devanagari and other Indic scripts. | Use `simple` or per-language configurations; test with synthetic Hindi text. |
| pgvector availability | The stock `postgres:17` image does not include pgvector. | Image change plus migration approval before semantic search (INTEGRATION_AUDIT #30). |
| Platform administration | There is no platform-operator identity (AUD-05, F30 plans, F27 cross-firm verification). | Design a separate platform-admin surface; never a firm role. |
| Idempotency | No `Idempotency-Key` support. It is needed by payments, offline courtroom replay (F42), webhooks and API clients. | Add `idempotency_keys` middleware once, reuse it everywhere. |
| Shared rate-limit store | RL-MEM. | A Redis or Postgres store before scaling out. |
| Empty feature folders | `frontend/src/features/billing/` and `frontend/src/features/lawyers/` exist but are empty. | Leave `billing/` for F15; remove or use `lawyers/` (lawyer pages live in `team/`). Cosmetic. |
| `subscriptionTier` | Shown in Settings, enforces nothing. Readers may assume plans exist. | Label it as informational until F30. |
| `BRANCH_MANAGER` | The role description promises branch scoping that does not exist; today the role has `cases:read_all` firm-wide. | Keep the description honest. F21 will change behaviour and needs a release note. |
| `CLIENT_PORTAL_USER` | System role with no permissions and no endpoints. | Fine as a placeholder; F46 builds the separate `/portal` surface. |

## 6. Documentation drift

| Doc | Drift | Source |
|---|---|---|
| `docs/TEST_REPORT.md` §1–2 | Still shows the 79-test baseline (current figures are only in §0) | REMAINING_GAPS §E |
| `docs/FEATURE_GAP_ANALYSIS.md` GAP-10 | Versioning now exists | REMAINING_GAPS §E |
| `docs/DATABASE_SCHEMA.md` | Lists `LegalDeadline` as if present; "54 designed vs 33 implemented" must be updated when the IN_PROGRESS models land | REMAINING_GAPS §E |
| `docs/integrations/INTEGRATION_AUDIT.md` #2 | Says "No Dockerfile for the API yet", but `infra/docker/api.Dockerfile` exists | **NEW** |
| `docs/integrations/INTEGRATION_AUDIT.md` #12 | TOTP marked "in progress"; no TOTP code exists | **NEW** |
| `docs/integrations/INTEGRATION_AUDIT.md` lines 32, 68, 69 | Stale entries | REMAINING_GAPS §E |
| `README.md` | Opening paragraph lists billing among the system's capabilities; billing is not built | REMAINING_GAPS §E |
| `docs/IMPLEMENTATION_ROADMAP.md` Level 3 | Bundles AI, portal and branches into Release 3. The new phase plan in [FUTURE_PRODUCT_ROADMAP.md §3](FUTURE_PRODUCT_ROADMAP.md) pulls the portal into Release 2 and starts document intelligence in Release 1.1. | **NEW**: reconcile after owner confirmation |
| `docs/security/AI_ASSISTANT.md` §2 | "It does not read document contents". Becomes false when the extraction and Q&A slice lands; must be rewritten in the same change. | **NEW** |

## 7. Suggested order to retire debt

1. **Phase A:**
   - §1 blockers;
   - DEF-PRIV discipline and catalog test for the new tables;
   - BL-SEC04 remainder;
   - BL-T05;
   - job runner interface;
   - AI_ASSISTANT.md rewrite with the slice.
2. **Phase B:**
   - UNASSIGN-01, CASE-CLIENT, TASK-ARCH, HEAR-PART;
   - BL-R1-08/09;
   - COURT-HOL;
   - RL-MEM;
   - idempotency middleware;
   - doc drift (§6).
3. **Phase C/D:**
   - CE-TRUNC and DOC-HASH (with F27/F09);
   - AUD-05 and the platform-admin design (with F30);
   - outbox (with F31);
   - pgvector (with semantic search).
