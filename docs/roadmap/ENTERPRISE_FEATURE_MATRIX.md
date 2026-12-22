# LEXFLOW — Enterprise Feature Matrix (capabilities 1–50; 51–110 in [EXTENDED_CAPABILITIES_51_110.md](EXTENDED_CAPABILITIES_51_110.md))

> **Status date:** 2026-12-22 (updated after the document-intelligence work). Branch `feat/release-1-mvp`, uncommitted working tree. Assessed by reading code, schema, tests and docs; the test runs behind it are in [LEXFLOW_TEST_EVIDENCE.md](../audit/LEXFLOW_TEST_EVIDENCE.md).
>
> **Statuses**
> - **VERIFIED_COMPLETE:** the capability as named exists and an automated test exercises it.
> - **PARTIALLY_IMPLEMENTED:** a named, tested part exists; the rest is missing.
> - **IMPLEMENTED_UNVERIFIED:** code exists but is not tested.
> - **NOT_IMPLEMENTED:** nothing usable exists. Foundations may be listed.
> - **BLOCKED_EXTERNAL:** progress needs a licence, contract, account, onboarding or regulatory approval. What is needed is named.
>
> **built** marks capabilities whose slice was built in this release (migrations `20261223090000`–`090300`, applied to `lexflow_test` and `lexflow_preview` only). They are counted by what is tested, not by the slice name.
>
> **Priority:** P0 security/blocker · P1 next release (Phase A) · P2 Release 2 · P3 Release 3/4 · Gated (waits on external).
>
> **Phases:** A = Release 1.1 Pilot, B = Release 2 Practice Ops, C = Release 3 Intelligence, D = Release 4 Enterprise. See [FUTURE_PRODUCT_ROADMAP.md §3](FUTURE_PRODUCT_ROADMAP.md).
>
> **Spec location:** AI = [AI_INTELLIGENCE_ROADMAP.md](AI_INTELLIGENCE_ROADMAP.md) · INT = [INTEGRATION_ROADMAP.md](INTEGRATION_ROADMAP.md) · FPR = [FUTURE_PRODUCT_ROADMAP.md §6](FUTURE_PRODUCT_ROADMAP.md).
>
> **Line:** Pr = Practice · In = Intelligence · En = Enterprise.

## Summary

| Status | Count | Features |
|---|---|---|
| VERIFIED_COMPLETE | 0 | No capability is complete at the enterprise scope named. Many have verified foundations, listed below. |
| IMPLEMENTED_UNVERIFIED | 0 | — |
| PARTIALLY_IMPLEMENTED | 19 | 2, 3, 5, 6, 11, 16, 18, 20, 23, 26, 27, 28, 33, 36, 39, 41, 42, 48, 49 |
| NOT_IMPLEMENTED | 25 | 4, 7, 8, 9, 10, 12, 13, 14, 15, 17, 19, 21, 22, 24, 25, 30, 31, 38, 40, 43, 44, 45, 46, 47, 50 |
| BLOCKED_EXTERNAL | 6 | 1, 29, 32, 34, 35, 37 |
| *of which a slice was built this release* | 6 | 2, 3, 5, 6, 18, 36 (36 is partly BLOCKED: PDF/OCR dependencies need approval) |

Several NOT_IMPLEMENTED features also have an external dependency for **part** of their scope. The table names it in the Depends column:

- 15: GST e-invoicing and payment gateway.
- 24: the customer's identity provider.
- 30: payment gateway.
- 38: live sync with accounting software.
- 43: speech provider.
- 49: GPU hosting for self-hosted models.

## Matrix

| # | Capability | Line | Status | Built | Evidence (repository paths) | Priority · Phase | Depends on | Spec |
|---|---|---|---|---|---|---|---|---|
| 1 | AI Legal Research Engine | In | BLOCKED_EXTERNAL | | None. `docs/security/AI_ASSISTANT.md` §2 says "does not research law". `ResearchMaterial` exists as a design only (`docs/DATABASE_SCHEMA.md`). **Needs:** a law-report licence and API, terms review for India Code / SCR, and AI provider terms. | Gated | 2, 19, 49 | AI |
| 2 | Citation Verification Engine | In | PARTIALLY_IMPLEMENTED | built | Tier 1, record keys: `backend/src/modules/ai/ai.service.ts`, `ai-assistant.test.ts`. **Tier 2, document pages (new):** every point of a document answer must cite an `excerpt` that was sent; unknown citations are removed, unsupported points flagged, and figures not found in the cited passages flagged (`verifyDraft` with `requireTypes`/`sourceText`, `backend/src/shared/ai/figures.ts`; `intelligence.test.ts`, `ai-text-safety.test.ts`). Fake provider only. Tier 3, external authority, is blocked with feature 1. | P1 · A | 36 | AI |
| 3 | Matter Memory | In | PARTIALLY_IMPLEMENTED | built | `CaseEvent` timeline, `CaseNote`. **New:** AI answers stored as `ai_outputs` with their sources, write-once after review (trigger `ai_outputs_write_once`, migrations `…090000`, `…090200`, `…090300`; `intelligence.test.ts` asserts that UPDATE, DELETE and a forged APPROVED insert are refused). Answers whose cited document changed are marked stale. No "since last visit" summary yet. | P2 · C | 18, 36 | AI |
| 4 | AI Case Risk Intelligence | In | NOT_IMPLEMENTED | | Foundation: rule-based operational checks in `backend/src/modules/insights/insights.service.ts` (`insights.test.ts`). Merits prediction is deliberately out of scope. | P2 · C | 5, 20, 44 | AI |
| 5 | Automatic Case Chronology | In | PARTIALLY_IMPLEMENTED | built | **New:** `GET /intelligence/cases/:id/chronology` merges record dates (filing, hearings, outcomes) with dates found in document text, each with its document and page (`backend/src/shared/extraction/dates.ts`, `intelligence.service.ts`; `intelligence.test.ts`, `e2e/intelligence.spec.ts`). Ambiguous day/month dates are flagged. Deterministic, no AI. Missing: PDF documents (feature 36) and AI-written event summaries. | P1 · A | 36, 2 | AI |
| 6 | Hearing Preparation Copilot | In | PARTIALLY_IMPLEMENTED | built | `hearing_prep` record draft (`ai-assistant.test.ts`). **New:** `hearing_brief` answers over document passages with page citations, stored as drafts for advocate approval (`intelligence.service.ts` `DOC_TASKS`; `intelligence.test.ts`). Fake provider only; no real-model evaluation. | P1 · A | 36, 2, 18 | AI |
| 7 | Legal Document Comparison | In | NOT_IMPLEMENTED | | Foundation: version history (`DocumentVersion`, `GET /documents/:id/versions`, `document-versions.test.ts`). | P2 · C | 36 | AI |
| 8 | Contract Intelligence | In | NOT_IMPLEMENTED | | Only the `DocumentCategory.CONTRACT` enum value. | P3 · C | 36, 17, 19, 20 | AI |
| 9 | Evidence Intelligence | In | NOT_IMPLEMENTED | | Foundation: `DocumentVersion.sha256Checksum`, append-only `DocumentAccessLog`, `DocumentCategory.EVIDENCE`. The BSA s.63 hash note is in `docs/research/INDIAN_LEGAL_SOURCE_REGISTER.md` §1. | P2 · C | 36, 27 | AI |
| 10 | Multi-Agent Legal Workforce | In | NOT_IMPLEMENTED | | None in the product. `docs/architecture/LEXFLOW_AGENT_ORCHESTRATION.md` covers coding agents only. | P3 · C | 18, 31, 49, 5 | AI |
| 11 | Advanced Legal CRM | Pr | PARTIALLY_IMPLEMENTED | | `backend/src/modules/clients/*`: CRUD, contacts, archive, duplicate check, audited PAN reveal. `frontend/src/features/clients/ClientsPages.tsx`. Tests: `real-use.test.ts`, `pii-encryption.test.ts`. | P2 · B | CLI-SCOPE decision, 22 | FPR |
| 12 | Intelligent Client Intake | Pr | NOT_IMPLEMENTED | | `INTAKE_STAFF` role only (`packages/shared/src/permissions.ts`). `IntakeRequest` is a design only. | P2 · B | 13 | FPR |
| 13 | Conflict of Interest Engine | Pr | NOT_IMPLEMENTED | | Foundation: duplicate checks (`POST /clients/duplicate-check`, `POST /cases/duplicate-check`, `real-use.test.ts`) and the `CaseParty` name index. These are not a conflict check. | **P1 · A** | 45 (later) | FPR |
| 14 | Legal Time Tracking | Pr | NOT_IMPLEMENTED | | None. | P2 · B | 15 | FPR |
| 15 | Advanced Financial Management | Pr | NOT_IMPLEMENTED | | `frontend/src/features/billing/` is empty. `ACCOUNTANT` role. `Client.gstin`. Billing entities are designs only (BL-R2-02). **External for part:** GSP for e-invoicing if applicable; payment gateway onboarding. | P2 · B | owner decisions, 14 | FPR |
| 16 | Lawyer Workload Intelligence | Pr | PARTIALLY_IMPLEMENTED | | `backend/src/modules/lawyers/lawyers.repository.ts` (`workload`). `maxActiveCases`, `availabilityStatus`. Handover endpoints (`handover.test.ts`). `frontend/src/features/team/TeamPages.tsx`. | P2 · B | 44 | FPR |
| 17 | Document Automation Studio | Pr | NOT_IMPLEMENTED | | None. | P2 · B | — | FPR |
| 18 | Approval & Review System | Pr | PARTIALLY_IMPLEMENTED | built | **AI-answer slice (new):** `POST /intelligence/outputs/:id/review`; only an advocate on the matter may approve or reject; a stale answer cannot be approved (409); the database refuses edits after review (`intelligence.test.ts`, `MatterIntelligence.tsx`). General approvals (`DocumentApproval`, invoices, workflow actions) are designs only. | **P1 (AI slice) · A**; general · B | — | FPR |
| 19 | Legal Knowledge Library | In | NOT_IMPLEMENTED | | `ResearchMaterial` is a design only. | P3 · C | 36 | FPR |
| 20 | Deadline Intelligence | Pr | PARTIALLY_IMPLEMENTED | | Insights `NEXT_DATE_MISSING`, `TASK_OVERDUE`, `HEARING_OUTCOME_MISSING` (`insights.test.ts`). Task due dates. Adjournment re-dating (`closure-adjournment.test.ts`). No `LegalDeadline`, reminders or court holidays. | P2 · B | job runner | FPR |
| 21 | Multi-Branch Management | En | NOT_IMPLEMENTED | | `BRANCH_MANAGER` role without branch scoping (`permissions.ts` description). `Branch` is a design only. | P3 · D | 23 | FPR |
| 22 | Ethical Walls | En | NOT_IMPLEMENTED | | Foundation: assigned-only access through `caseAccessWhere` and `documents:read_private` (`matter-access.test.ts`, `tenant-isolation.test.ts`). | P3 · D | — | FPR |
| 23 | Advanced Permission Policies | En | PARTIALLY_IMPLEMENTED | | Custom roles (`backend/src/modules/roles/*`). `assertGrantable` (`privilege-escalation.test.ts`). `GET /roles/assignable`. Role sync script `backend/scripts/sync-system-roles.ts` (`role-sync.test.ts`; staged, not committed). No conditional grants. | P3 · D | — | FPR |
| 24 | Enterprise SSO | En | NOT_IMPLEMENTED | | Password auth, lockout, refresh rotation (`backend/src/modules/auth/*`, `auth.test.ts`). No OIDC or SAML. **External for part:** each customer's IdP app registration. | P3 · D | 25 | FPR |
| 25 | Advanced MFA | En | NOT_IMPLEMENTED | | No code (AUTH-12). `UserTwoFactorAuth` is a design only. `docs/integrations/INTEGRATION_AUDIT.md` #12 says "in progress", but nothing exists; the doc is stale. | **P1 · A** | — | FPR |
| 26 | Data Loss Prevention | En | PARTIALLY_IMPLEMENTED | | PAN encryption and audited reveal. Download logging and rate limits (`backend/src/middleware/security.ts`). Minimal `.ics`. Sentry scrubber (`monitoring-scrub.test.ts`). Owner-only export. No watermarking or anomaly alerts. | P3 · D | 27 | FPR |
| 27 | Immutable Audit Architecture | En | PARTIALLY_IMPLEMENTED | | Append-only triggers (migration `20261221184700_security_rls_triggers_grants`; `database-security.test.ts`). `backend/src/modules/audit/*`. `frontend/src/features/audit/AuditPage.tsx`. Gaps: CE-TRUNC, AUD-05, no WORM copy, no hash chain. | P3 · D | object storage account | FPR |
| 28 | Enterprise Backup & DR | En | PARTIALLY_IMPLEMENTED | | `docs/operations/BACKUP_AND_RESTORE_RUNBOOK.md` with one local drill (BL-OPS-01). `infra/docker-compose.prod.yml`. No hosted PITR or cross-region copy. | P1 before real data · D | 29 | FPR |
| 29 | Data Residency Controls | En | BLOCKED_EXTERNAL | | Assessment only: `docs/integrations/INTEGRATION_AUDIT.md` §H. **Needs:** a hosting account and region in India, the India-region options of each processor, and legal confirmation of DPDP and CERT-In obligations. | P2 · B/D | hosting decision | FPR |
| 30 | Enterprise Subscription Management | En | NOT_IMPLEMENTED | | `Organization.subscriptionTier` is shown in `frontend/src/features/settings/SettingsPage.tsx`, not enforced. **External for part:** a payment gateway. | P3 · D | 15, 49 | FPR |
| 31 | Visual Workflow Builder | En | NOT_IMPLEMENTED | | Lifecycles are code (`packages/shared/src/lifecycles.ts`). | P3 · C | job runner, 18, 17 | INT |
| 32 | Email-to-Matter | En | BLOCKED_EXTERNAL | | Outbound email only (`backend/src/shared/email/email.ts`). **Needs:** an inbound-mail provider and domain, or Google/Microsoft OAuth verification for mail scopes. Can be built against a local stand-in. | Gated · D | job runner, webhook inbox, 36 | INT |
| 33 | Calendar Sync | Pr | PARTIALLY_IMPLEMENTED | | One-way `.ics` export: `GET /hearings/calendar.ics`, `backend/src/shared/calendar/ics.ts`, `real-use.test.ts`, `e2e/real-use.spec.ts`. Two-way sync needs OAuth clients and app verification. | P1 (feed) · A; two-way · Gated | — | INT |
| 34 | E-Signature | Pr | BLOCKED_EXTERNAL | | None. **Needs:** an agreement with an eSign provider or aggregator (Aadhaar eSign only through a licensed ESP), plus a sandbox. | Gated | webhook inbox, 46 | INT |
| 35 | WhatsApp Business | Pr | BLOCKED_EXTERNAL | | None. **Needs:** Meta business verification, a provider account, approved templates, and recorded opt-in. | Gated | job runner, notification prefs | INT |
| 36 | Document OCR Pipeline | In | PARTIALLY_IMPLEMENTED | built | **New:** TXT and DOCX text extraction in an isolated child process (memory and time limits, no secrets in its environment), magic-byte checks, hardened ZIP reader, encrypted-file detection, a PostgreSQL job queue with fair claiming and fenced results, page/section chunks with full-text search (`backend/src/shared/extraction/*`, `backend/src/jobs/extraction-worker.ts`, `src/worker.ts`; `extraction.test.ts`, `intelligence.test.ts`, `e2e/intelligence.spec.ts`). **BLOCKED for PDF text and OCR:** needs approval of new dependencies (see `docs/architecture/DOCUMENT_INTELLIGENCE.md` §9). | **P1 · A** | DOC-TX (closed), BL-SEC04 | AI |
| 37 | External Legal Data Connectors | In | BLOCKED_EXTERNAL | | Manual CNR, timeline events and an eCourts deep link (`frontend/src/features/cases/cnr.ts`, `real-use.test.ts`). **Needs:** an authorised channel or licensed provider. No scraping, no CAPTCHA bypass. | Gated | BL-R1-08 | INT |
| 38 | Accounting Integrations | En | NOT_IMPLEMENTED | | None. **External for part:** live sync needs provider accounts. | P3 · D | 15 | INT |
| 39 | Public API & Developer Platform | En | PARTIALLY_IMPLEMENTED | | Versioned `/api/v1`. OpenAPI generation (`backend/src/shared/http/openapi.ts`, `backend/scripts/export-openapi.ts`, `docs/api/openapi.json`). Zod on every route. No API keys or webhooks. | P3 · D | job runner, RL-MEM | INT |
| 40 | Integration Marketplace | En | NOT_IMPLEMENTED | | Only the admin health view (`GET /organizations/current/integrations`, `backend/src/shared/integrations/health.ts`). | P3 · D | 39 | INT |
| 41 | Legal Command Center | Pr | PARTIALLY_IMPLEMENTED | | `backend/src/modules/dashboard/*`, `frontend/src/features/dashboard/DashboardPage.tsx`, `frontend/src/features/insights/NeedsAttention.tsx`, `GlobalSearch.tsx`, `DailyBoardPage.tsx`. `reports:read` is unused. | P2 · B | 16, 18, 20 | FPR |
| 42 | Mobile Courtroom Companion | Pr | PARTIALLY_IMPLEMENTED | | Phone layout and print for the daily board (`frontend/src/features/hearings/DailyBoardPage.tsx`, `e2e/real-use.spec.ts`). No PWA or offline mode (`frontend/public/` holds only `favicon.svg`). | P2 · B | 6 | FPR |
| 43 | Voice Assistant | In | NOT_IMPLEMENTED | | None. **External for production:** a speech provider or self-hosted model. | P3 · C | 42, 49 | AI |
| 44 | Predictive Operational Intelligence | In | NOT_IMPLEMENTED | | Foundation: rule-based insights only. | P3 · C | 41 | FPR |
| 45 | Legal Knowledge Graph | In | NOT_IMPLEMENTED | | Relational links exist (client–case–party–lawyer–court). No entity resolution. | P3 · C | 13, 22 | AI |
| 46 | Intelligent Client Portal | Pr | NOT_IMPLEMENTED | | `CLIENT_PORTAL_USER` role with no permissions. `DocumentVisibility.CLIENT_VISIBLE`. `CaseNote.isClientVisible`. `CLIENT_FACING` filter in `ai.service.ts`. | P2 · B | 18, 25 | INT |
| 47 | Legal Hold Management | En | NOT_IMPLEMENTED | | `Organization.retentionDays` and `Document.retentionUntil` exist but no code uses them (RET-04/05/06). | **P1 (v1) · A** | — | FPR |
| 48 | Advanced Data Portability | En | PARTIALLY_IMPLEMENTED | | Owner JSON export: `GET /organizations/current/export`, `backend/src/modules/organizations/organizations.service.ts`, `real-use.test.ts`. No file bundle, no import. | P2 · B | job runner | FPR |
| 49 | Hybrid AI Infrastructure | In | PARTIALLY_IMPLEMENTED | | Provider interface and registry (`backend/src/shared/ai/provider.ts`, `registry.ts`, `anthropic-provider.ts`). `AI_PROVIDER` is `off` or `anthropic` (`backend/src/config/env.ts`). Fake provider in tests. **External for part:** GPU hosting for self-hosted models. | P2 · C | 29 | AI |
| 50 | Autonomous Workflow Agents | In | NOT_IMPLEMENTED | | None. | P3 · C | 10, 18, 31 | AI |

## Foundations already verified (reuse, do not rebuild)

| Foundation | Evidence | Reused by |
|---|---|---|
| Tenant isolation: RLS on all tenant tables, four DB roles, composite FKs | `database-security.test.ts`, `tenant-isolation.test.ts`, migrations `…184700`, `…090000`, `…180000`, `…180100` | all |
| Matter-scoped access helpers | `caseAccessWhere`, `documentAccessWhere`, `taskAccessWhere` (`matter-access.test.ts`) | 3–9, 13, 22, 41, 45, 46 |
| Privilege-escalation guard | `assertGrantable` (`privilege-escalation.test.ts`) | 23, 24, 39 |
| Append-only evidence tables | `audit_logs`, `case_events`, `document_access_logs` triggers | 9, 27, 47 |
| AI safety pipeline | pseudonymisation, record-key citation check, audit without text (`ai-assistant.test.ts`) | 1–10, 43, 50 |
| Upload hardening | signature, MIME and extension checks; ClamAV (`documents-tasks.test.ts`, `malware-scan.test.ts`) | 32, 34, 36, 46 |
| PII encryption | AES-256-GCM key ring (`pii-encryption.test.ts`) | 24, 25, connector credentials |
| Provider gating and health | `backend/src/config/integrations.ts`, `integrations-config.test.ts` | 32–40, 49 |
