# LEXFLOW — Future Product Roadmap (Practice · Intelligence · Enterprise)

> **Status update, 2026-12-22 (later the same day).** The items marked IN_PROGRESS below were built and tested in the working tree: migrations `20261223090000`–`090300` (applied to `lexflow_test` and `lexflow_preview` only), TXT/DOCX extraction, page chunks and search, chronology, record check, document Q&A with page citations, and advocate approval of AI answers. PDF text and OCR remain **BLOCKED** on dependency approval. Current statuses: [ENTERPRISE_FEATURE_MATRIX.md](ENTERPRISE_FEATURE_MATRIX.md) (features 2, 3, 5, 6, 18, 36). Architecture: [DOCUMENT_INTELLIGENCE.md](../architecture/DOCUMENT_INTELLIGENCE.md). The text below is the original plan and is kept as written.

> **Status date:** 2026-12-22 · branch `feat/release-1-mvp` · repository-grounded.
>
> **Companion documents**
> - [ENTERPRISE_FEATURE_MATRIX.md](ENTERPRISE_FEATURE_MATRIX.md): status and evidence for all 50 capabilities.
> - [AI_INTELLIGENCE_ROADMAP.md](AI_INTELLIGENCE_ROADMAP.md): features 1–10, 36, 43, 45, 49, 50.
> - [INTEGRATION_ROADMAP.md](INTEGRATION_ROADMAP.md): features 31–40 and 46.
> - [TECHNICAL_DEBT_AND_GAPS.md](TECHNICAL_DEBT_AND_GAPS.md): open defects and debt.
> - [IMPLEMENTATION_BACKLOG.md](IMPLEMENTATION_BACKLOG.md): the existing, still-authoritative backlog with IDs `BL-*`.
>
> This document specifies the features not covered by the two specialist roadmaps: 11–30, 41, 42, 44, 47 and 48.
>
> **Ground rules**
> - **Statuses:** VERIFIED_COMPLETE · PARTIALLY_IMPLEMENTED · IMPLEMENTED_UNVERIFIED · NOT_IMPLEMENTED · BLOCKED_EXTERNAL.
> - **IN_PROGRESS** marks work being built in the working tree for the current release. It is not done.
> - No completion percentages are given.
> - Sizes (S ≤ ½ day, M 1–2 days, L 3–5 days, XL > 1 week) follow the backlog's convention.

---

## 1. Where LEXFLOW stands (one paragraph)

Release 1 is a working, tested legal practice core for Indian firms:

- **Modules and stack.** 17 backend modules in the 6-file pattern (`backend/src/modules/*`). PostgreSQL 17 with forced RLS and four separated database roles. Append-only audit, timeline and document-access logs. Matter-scoped RBAC with 36 permission keys and 12 system roles (`packages/shared/src/permissions.ts`).
- **Practice features.** Clients with encrypted PAN, cases with parties and CNR handling, courts, hearings with conflict detection, an adjournment workflow, a daily board and `.ics` export, a document vault with versions and ClamAV, tasks with dependencies, notes, in-app notifications, insights, a firm JSON export, and an opt-in AI matter assistant tested with a fake provider.
- **Evidence.** [LEXFLOW_REMAINING_GAPS.md](../audit/LEXFLOW_REMAINING_GAPS.md) reports 200 backend tests passing and 6 skipped, and 14/14 Playwright specs passing in the last recorded run. This roadmap did not re-run them.
- **Not built.** Billing, intake and conflicts, deadlines and reminders, the client portal, MFA, SSO, branches, background jobs and every external court or government integration.
- **In progress.** Document intelligence: extraction, chunks, Q&A, chronology, and stored AI outputs with approval.

---

## 2. Three product lines

| Line | Promise | Capabilities (feature #) |
|---|---|---|
| **LEXFLOW Practice** | Everyday firm and advocate operations, done reliably | 11 CRM · 12 Intake · 13 Conflicts · 14 Time · 15 Finance · 16 Workload · 17 Document automation · 18 Approvals · 20 Deadlines · 33 Calendar sync · 41 Command center · 42 Courtroom companion · 46 Client portal · 35 WhatsApp · 34 E-sign |
| **LEXFLOW Intelligence** | Source-grounded AI that a lawyer can check and approve | 1 Research · 2 Citation verification · 3 Matter memory · 4 Risk · 5 Chronology · 6 Hearing prep · 7 Comparison · 8 Contracts · 9 Evidence · 10 Agent workforce · 19 Knowledge library · 36 OCR · 43 Voice · 44 Predictive ops · 45 Knowledge graph · 49 Hybrid AI · 50 Workflow agents |
| **LEXFLOW Enterprise** | Multi-office governance, security, compliance and platform | 21 Branches · 22 Ethical walls · 23 Policies · 24 SSO · 25 MFA · 26 DLP · 27 Immutable audit · 28 Backup/DR · 29 Residency · 30 Subscriptions · 31 Workflow builder · 32 Email-to-matter · 37 Legal data connectors · 38 Accounting · 39 Public API · 40 Marketplace · 47 Legal hold · 48 Portability |

All three lines stay **one codebase and one deployment**: the Express 5 + Prisma modular monolith with React 19 feature folders. A product line is a packaging and entitlement concept, enforced by plan limits (F30). It is not a separate service. No line may introduce its own data store that bypasses `withTenant`, RLS, or the access helpers (`caseAccessWhere`, `documentAccessWhere`, `taskAccessWhere`, `can`).

### Premium experiences (how capabilities combine)

| Experience | Built from | Lives in | Earliest phase |
|---|---|---|---|
| **Matter Intelligence Workspace** | F36, F02, F05, F06, F03, F07, F09 + Q&A (IN_PROGRESS) | The **Assistant** tab of `frontend/src/features/cases/CaseDetailPage.tsx` grows into a workspace with four panes: Ask, Chronology, Prep, Memory | Phase A (first slice) |
| **Legal AI Agent Workforce** | F10, F50, F18, F49 | Matter "Agents" drawer plus a firm Approvals inbox | Phase C |
| **No-Code Workflow Studio** | F31, F17, F20, F18 | `frontend/src/features/workflows/` | Phase C |
| **Enterprise Legal Intelligence Center** | F41, F44, F16, F04, reports (BL-R2-06) | Evolves `frontend/src/features/dashboard/DashboardPage.tsx` + `insights/NeedsAttention.tsx` | Phase B (ops), Phase C (predictive) |
| **Courtroom Mode** | F42, F06, F43, daily board (`DailyBoardPage.tsx`) | An installable PWA view of today's board, offline-cached approved prep, quick outcome entry | Phase B |

---

## 3. Phases and the recommended next release

### Phase A: **Release 1.1 "Pilot: Secure Matter Intelligence"** (recommended next release)

**Rationale**

1. A controlled internal pilot needs the open P1 security findings closed first. A security fix outranks any feature.
2. Document intelligence is already IN_PROGRESS, and it is the foundation for 12 of the 50 capabilities: 2–9, 10, 36, 45 and 50. Finishing it properly gives the most leverage.
3. Pilot firms will ask for MFA and conflict checks before trusting the system with matters. Both can be built with **no new external dependency**:
   - TOTP can use Node `crypto` (INTEGRATION_AUDIT #12).
   - The conflict check uses only existing `clients` and `case_parties` data.
4. Billing (F15) is deliberately **not** in this release. It needs owner decisions (invoice numbering, GST fields, [IMPLEMENTATION_BACKLOG.md §7](IMPLEMENTATION_BACKLOG.md)) and is XL. A pilot can run without it.

| Track | Scope | Exit criteria |
|---|---|---|
| A1 Security blockers | <ul><li>TEAM-08 (revoked invite leaves a pending account)</li><li>AUTH-10/11 (email verification enforcement + resend UI)</li><li>RBAC-09 (`backend/scripts/sync-system-roles.ts`, working tree)</li><li>DOC-TX (storage outside the transaction; `assertNoOpenTransaction`, working tree)</li><li>HAND-02/03</li><li>AI-08 dedicated test</li><li>CE-TRUNC</li><li>DEF-PRIV discipline for every new table</li></ul> | Regression test per item; `tenant-isolation-reviewer` pass; suite green |
| A2 Matter Intelligence v1 (IN_PROGRESS) | <ul><li>F36 extraction worker (text first; OCR behind a flag)</li><li>`document_chunks` + PostgreSQL FTS</li><li>Source-grounded Q&A</li><li>F05 chronology</li><li>Missing-information list</li><li>F06 grounded prep</li><li>`AiOutput` approve/reject (first slice of F18)</li><li>F02 tier 2</li></ul> | `migration-reviewer`, `ai-safety-reviewer` and `tenant-isolation-reviewer` pass; synthetic fixtures for each file type; no document text in logs |
| A3 Pilot essentials | <ul><li>F25 TOTP MFA (per-user, with per-firm enforcement)</li><li>F13 conflict check v1</li><li>F47 legal hold v1 (blocks delete and purge)</li><li>Job runner interface (generalising the extraction lease worker)</li><li>F33 step 1 (personal calendar feed)</li></ul> | Tests for replay, rate limits and override audit; owner sign-off |
| A4 Release gate | <ul><li>DB-DEV-01 decision</li><li>CI's first GitHub run (BL-CI01)</li><li>Hosted staging decision</li><li>Provider data terms recorded</li><li>UAT script with practising advocates on synthetic data (BL-R4-08)</li></ul> | `release-readiness-checker` report on file |

### Phase B: **Release 2 "Practice Operations"**

| Scope | Notes |
|---|---|
| F12 Intake → F13 conflicts v2 → conversion | BL-R2-01, BL-R2-05 |
| F14 time + F15 billing (fee agreements, GST-ready invoices, manual payments, expenses) | BL-R2-02. Needs owner decisions; payment gateway is gated |
| F20 deadlines + reminders + court holidays | BL-R2-04, BL-R2-08. Limitation rules come only from firm-entered, cited sources |
| F18 approvals (general), F17 templates | DocumentApproval (designed) |
| Notification delivery (email go-live), preferences | BL-R2-03, BL-R2-10 |
| F16 workload v2, reports (BL-R2-06), F41 command center v1 | |
| F42 Courtroom Mode PWA | |
| F46 client portal (pulled forward from R3 because it has no external dependency) | BL-R3-01 |
| F48 portability v2 (async bundle with files) | |

### Phase C: **Release 3 "Intelligence & Automation"**

- F03 memory, F07 comparison, F09 exhibits, F04 operational risk, F49 routing and usage, F19 firm knowledge library.
- F31 workflow builder with F50 and F10 agent runtime.
- F08 contracts, F45 entity graph, F44 predictive operations.

### Phase D: **Release 4 "Enterprise"**

- F21 branches, F22 ethical walls, F23 policy conditions, F24 SSO, F26 DLP, F27 off-database audit, F28 hosted backup and DR, F29 residency.
- F30 subscriptions, F39 public API + webhooks, F40 marketplace, F38 accounting export.
- BL-R4-06/07 (production deployment and external penetration test).

### Gated (start only when the external dependency exists)

| Feature | What unblocks it |
|---|---|
| F01 research and F02 tier 3 | Law-report licence |
| F37 court data | Authorised access |
| F34 e-sign | ESP agreement |
| F35 WhatsApp | Meta verification |
| F32 email-to-matter (production) | Inbound provider or OAuth verification |
| F43 voice (production) | Speech provider |
| Payment gateway (F15/F30) | Merchant onboarding |

See [INTEGRATION_ROADMAP.md §1](INTEGRATION_ROADMAP.md).

---

## 4. Overlap resolution (one primitive, many features)

| Overlapping requests | Resolution | Shared primitive |
|---|---|---|
| 10 Multi-Agent Workforce · 50 Autonomous Workflow Agents · 31 Visual Workflow Builder | One automation runtime. Workflows are the trigger and graph; agents are AI steps inside it; all consequential actions go through approvals. | `shared/jobs`, `automation_rules`, `agent_runs`, `approval_requests` |
| 18 Approvals · AI output review · DocumentApproval (designed) · invoice approval · workflow actions | One generic approval request with a typed subject. `AiOutput.status` (IN_PROGRESS) becomes the first subject type; do not build a second AI-only approval table later. | `approval_requests` (F18) |
| 3 Matter Memory · 5 Chronology · 45 Knowledge Graph | Memory is a read model over approved outputs, pinned notes, events and chunks. The graph is relational entity links in PostgreSQL, not a graph DB. | `AiOutput`, `case_events`, `legal_entities` |
| 11 CRM · 12 Intake · 13 Conflicts · 46 Portal | One client lifecycle: enquiry, then conflict check, then engagement, then client + matter, then portal access. | `intake_requests`, `conflict_checks`, `client_portal_access` |
| 1 Research · 2 Citation verification · 19 Knowledge library | The library is the firm's own corpus. Research searches library + licensed sources. Verification is a gate used by every AI producer. | `shared/ai/citations.ts`, `knowledge_items` |
| 7 Comparison · 8 Contracts · 9 Evidence · 36 OCR | Every one consumes the extraction pipeline; none parses files itself. | `document_extractions`, `document_chunks` |
| 16 Workload · 41 Command Center · 44 Predictive Ops · 4 Risk | The insights module is the engine; the command center is the UI; prediction is a later analytic layer over snapshots. | `backend/src/modules/insights` |
| 22 Ethical Walls · 23 Policies · 26 DLP · 21 Branches | One policy layer inside the existing access helpers, not a parallel authorisation system. | `caseAccessWhere`, `documentAccessWhere`, `can()` |
| 27 Immutable Audit · 47 Legal Hold · 28 Backup/DR · 48 Portability | One data-governance area: retention, hold, export and WORM copies share configuration and runbooks. | `Organization.retentionDays`, `Document.retentionUntil` (both exist, unused) |
| 39 Public API · 40 Marketplace · 32–35 connectors | Connectors and partners use the same connection store, webhook inbox and outbound webhooks. | [INTEGRATION_ROADMAP.md §2](INTEGRATION_ROADMAP.md) |
| 42 Mobile Courtroom · 43 Voice · Courtroom Mode | One PWA view; voice is an input method inside it. | `DailyBoardPage.tsx` |
| Reminders (BL-R2-03/04) · extraction worker · BullMQ (ADR-010) | One job interface. Postgres lease first, BullMQ adapter when load requires it. Owner to confirm against ADR-010. | `shared/jobs` |

---

## 5. Cross-cutting rules for every feature

1. **Six-file modules.**
   - Tenant work in `withTenant(orgId, …)`.
   - No transaction held across a network call. This is enforced by `assertNoOpenTransaction`, in the working tree.
   - The organisation, user and role come only from `req.member`.
2. **New tables need:**
   - `organizationId`;
   - composite `(organizationId, id)` FKs;
   - `FORCE ROW LEVEL SECURITY`;
   - explicit grants (DEF-PRIV);
   - append-only triggers where the data is evidence;
   - a `migration-reviewer` pass.
3. **New permission keys:**
   - added to `packages/shared/src/permissions.ts` and `docs/USER_ROLES.md`;
   - covered by `assertGrantable`;
   - synced to existing firms with `backend/scripts/sync-system-roles.ts`.
4. **Audit.**
   - Every state change and every export is audited through `auditService`.
   - Metadata keys must not look like secrets: use `usageInput`, not `inputTokens`.
   - No document text, prompt or reply goes into audit records or logs.
5. **PII.**
   - Contact details are masked in audit.
   - PAN stays encrypted with an audited reveal.
   - New identifiers (Aadhaar, bank details) are **not** collected unless a feature truly needs them and the owner approves the lawful purpose.
6. **Tests.** Each feature ships with:
   - a cross-tenant 404 test;
   - an assigned-only access test;
   - a permission-denied test;
   - a validation test;
   - one Playwright path when there is UI.
7. **Docs.** Update `docs/api/openapi.json`, `DATABASE_SCHEMA.md`, `USER_ROLES.md` and this roadmap's status rows.

---

## 6. Feature specifications: Practice and Enterprise (11–30, 41, 42, 44, 47, 48)

Proposed permission keys are marked *(new)*.

### F11 · Advanced Legal CRM: **PARTIALLY_IMPLEMENTED**

| Aspect | Detail |
|---|---|
| Evidence | `backend/src/modules/clients/*`: CRUD, archive/restore, contacts, `POST /clients/duplicate-check`, `POST /clients/:id/pii-reveal`. `Client` has `gstin` and `consentRecordedAt`. UI in `frontend/src/features/clients/ClientsPages.tsx`. Tests: `real-use.test.ts`, `pii-encryption.test.ts`. |
| Value | Know every client relationship, referral source and matter history in one place, and bring in repeat work. |
| Personas | Owner, Senior Advocate, Intake Staff. |
| Functional | Organisation hierarchy (group companies), relationship owner, referral source, tags, a client-level activity timeline (matters, documents, messages), and segments for reports. **Not** a sales pipeline: that belongs with intake (F12). |
| Architecture | Extend the clients module. The client timeline is a read model over `case_events` + `correspondence` (F32). |
| DB | `clients.parentClientId` (composite FK), `relationshipOwnerId`, `referralSource`, `tags text[]`; `client_events` (append-only). |
| API | `PATCH /clients/:id` (fields); `GET /clients/:id/timeline`; `GET /clients?tag=` |
| Frontend | Client detail: relationships, timeline and tags. |
| Security | **CLI-SCOPE decision first.** Should the client list be firm-wide for every `clients:read` holder or scoped to matters? Group structures must not reveal walled clients (F22). |
| External | None. |
| Tests | Parent client in another firm is rejected; assigned-only member sees only permitted clients (once CLI-SCOPE is decided). |
| Priority · deps | P2 · M · F22 (for walls) |

### F12 · Intelligent Client Intake: **NOT_IMPLEMENTED**

| Aspect | Detail |
|---|---|
| Evidence | `INTAKE_STAFF` role exists (`permissions.ts`). `IntakeRequest` and `ContactBlacklist` are designed only. BL-R2-05, REQ-INTAKE-001. |
| Value | Every enquiry is captured, conflict-checked and converted, or declined with a record. |
| Personas | Intake Staff, Advocate, Owner. |
| Functional | <ul><li>Enquiry form: internal, and later a public firm link with CAPTCHA.</li><li>Triage and assignment.</li><li>Conflict check (F13) required before acceptance.</li><li>Transactional conversion into a client + case.</li><li>Decline with a reason.</li><li>An AI summary of the enquiry narrative as a draft (F18).</li></ul> |
| Architecture | New module `intake` (6 files). Conversion calls `clientsService` and `casesService` inside one `withTenant`. |
| DB | `intake_requests` (status, source, narrative, assignedTo, conflictCheckId, convertedClientId/CaseId); `contact_blacklist`. |
| API | CRUD `/intake`; `POST /intake/:id/convert`; `POST /intake/:id/decline` |
| Frontend | `frontend/src/features/intake/`: board and detail. |
| Security | `intake:read`, `intake:write` *(new)*. Enquiries contain sensitive narratives: restrict them to intake roles plus the assigned advocate. Public form needs rate limiting and CAPTCHA. |
| External | CAPTCHA provider for the public form (account needed). |
| Tests | Conversion is atomic (a failure leaves no partial client). Unconverted enquiries never appear in case search. |
| Priority · deps | P2 · M · F13 |

### F13 · Conflict of Interest Engine: **NOT_IMPLEMENTED**

| Aspect | Detail |
|---|---|
| Evidence | Only duplicate detection (`POST /clients/duplicate-check`, `POST /cases/duplicate-check`, BL-R1-01), which is not a conflict check. Building blocks: `CaseParty.name` is indexed (`@@index([organizationId, name])`), `partyRole`, `isOurClient`, `counselName`. BL-R2-01. |
| Value | A professional-conduct necessity: detect whether the firm acts, or acted, for the other side before accepting work. |
| Personas | Intake Staff, Senior Advocate (decider), Owner. |
| Functional | <ul><li>Search proposed client and opposing parties against `clients`, `case_parties` (all roles) and `client_contacts`, using normalised and fuzzy names plus identifiers (PAN only with `clients:pii_reveal`).</li><li>Results are graded: exact, probable, possible.</li><li>The decision (clear, waive with reason, decline) is recorded and audited.</li><li>The check is re-run when parties are added to a case.</li></ul> |
| Architecture | New module `conflicts`. Uses PostgreSQL trigram similarity (`pg_trgm`, a contrib extension: migration approval needed) or a normalised-token match first. Must search **firm-wide** regardless of the caller's matter scope, but return **counts and matter references only** for matters the caller cannot open (same rule as the case duplicate check). |
| DB | `conflict_checks` (subject, requestedBy, decision, reason, decidedBy); `conflict_check_results` (matched entity type/id, score, role). |
| API | `POST /conflicts/checks`; `GET /conflicts/checks/:id`; `POST /conflicts/checks/:id/decision` |
| Frontend | Intake and new-case dialogs show the results panel. Override needs a reason. |
| Security | `conflicts:run`, `conflicts:decide` *(new)*. The firm-wide search is a deliberate scope exception: document it in `USER_ROLES.md` and audit every search. Ethical walls (F22) must still hide walled matter details. |
| External | None. |
| Tests | Opposing party in another matter → hit. Another firm's identical name → no hit. Walled matter → counted, not described. Decision audited. |
| Priority · deps | **P1 (Phase A v1)** · M · F45 later improves matching |

### F14 · Legal Time Tracking: **NOT_IMPLEMENTED**

| Aspect | Detail |
|---|---|
| Evidence | None. |
| Value | Billable-hour firms and corporate retainers need accurate time; fixed-fee firms still need effort data for pricing. |
| Personas | Advocate, Associate, Paralegal, Accountant. |
| Functional | Timer and manual entries against a matter or task. Activity codes. Billable or non-billable. Rate resolved from the fee agreement (F15). Weekly timesheet submission and approval. Suggested entries from activity (hearing attended, document uploaded), which the user must confirm. |
| Architecture | New module `time` (6 files). Approval uses F18. |
| DB | `time_entries` (orgId, caseId, taskId?, userId, startedAt, minutes, activityCode, narrative, billable, status, invoiceItemId?); `activity_codes`. |
| API | CRUD `/time-entries`; `POST /time-entries/submit`; `POST /time-entries/:id/approve` |
| Frontend | Timer in the app shell; timesheet page; matter time tab. |
| Security | `time:write` (own), `time:read_all`, `time:approve` *(new)*. Entry needs matter access. Narratives are confidential (exclude them from client-facing AI). |
| External | None. |
| Tests | Cannot log time to an inaccessible matter. Approved entries are immutable except by reversal. Minutes stored as integers. |
| Priority · deps | P2 · L · F15 |

### F15 · Advanced Financial Management: **NOT_IMPLEMENTED**

| Aspect | Detail |
|---|---|
| Evidence | `frontend/src/features/billing/` is an empty folder. `ACCOUNTANT` role exists with case-metadata permissions only. `Client.gstin` exists. Designed only: `OrganizationBillingSettings`, `FeeAgreement`, `Invoice`, `InvoiceItem`, `Payment`, `Expense`, `Refund` (BL-R2-02). |
| Value | Cash flow: fee agreements, GST-ready invoices, part payments, expenses and outstanding reports in INR. |
| Personas | Accountant, Owner, Senior Advocate. |
| Functional | <ul><li>Fee agreements: fixed, per-appearance, hourly, milestone, retainer.</li><li>Invoices from time, expenses and milestones, with GST fields.</li><li>Per-financial-year numbering: an **owner decision** is pending.</li><li>Manual payments with an idempotency key.</li><li>Credit notes and refunds.</li><li>Ageing.</li><li>PDF invoice.</li><li>No client trust or escrow accounting: it is out of scope in the PRD.</li></ul> |
| Architecture | New module `billing` (6 files). Money stored in paise as integers. Invoice issue happens in one transaction with a sequence row lock. PDF generated by a job. |
| DB | The seven designed entities, plus `invoice_sequences` (orgId, fy, next). All with RLS. Issued invoices are immutable (corrections by credit note). |
| API | CRUD `/fee-agreements`, `/invoices`, `/payments`, `/expenses`; `POST /invoices/:id/issue`; `POST /invoices/:id/void` |
| Frontend | `frontend/src/features/billing/` (the folder already exists). |
| Security | `billing:read`, `billing:write`, `billing:approve`, `payments:record` *(new)*. Accountants get no notes or documents (keep). Bank details are not stored unless approved. |
| External | <ul><li>GST e-invoicing (IRN), only if applicable to a firm: needs a GSP. Confirm with a CA.</li><li>Payment gateway: merchant onboarding. Both are BLOCKED_EXTERNAL; manual payments are not.</li></ul> |
| Tests | Duplicate payment rejected. Totals in paise reconcile. Issued invoice cannot be edited. FY sequence has no gaps under concurrency. |
| Priority · deps | P2 · XL · owner decisions; F14 |

### F16 · Lawyer Workload Intelligence: **PARTIALLY_IMPLEMENTED**

| Aspect | Detail |
|---|---|
| Evidence | <ul><li>Live workload: active cases, upcoming hearings, open tasks (`lawyers.repository.ts` `workload`, REQ-LAWYER-002).</li><li>`LawyerProfile.maxActiveCases` and `availabilityStatus`.</li><li>Handover preview and move (`GET /lawyers/:id/handover-preview`, `POST /lawyers/:id/handover`; `handover.test.ts`). HAND-02/03 are open.</li><li>UI in `frontend/src/features/team/TeamPages.tsx`.</li></ul> |
| Value | Balance matters across advocates and spot overload before hearings are missed. |
| Personas | Case Manager, Branch Manager, Senior Advocate. |
| Functional | <ul><li>Capacity view: load against `maxActiveCases`.</li><li>Hearings per day per advocate, with clashes from the existing conflict detection.</li><li>Leave calendar (`ON_LEAVE` exists as a status, with no dates).</li><li>Reassignment suggestions that a person must confirm.</li><li>Time-based load once F14 exists.</li></ul> |
| Architecture | Extend the lawyers and insights modules. No new store until history is needed (F44 snapshots). |
| DB | `lawyer_leaves` (orgId, lawyerId, from, to, reason). |
| API | `GET /lawyers/workload?from=&to=`; CRUD `/lawyers/:id/leaves` |
| Frontend | Team workload heatmap; warnings in the hearing scheduling dialog. |
| Security | `lawyers:read`. Workload counts for matters outside the caller's scope stay counts only. |
| External | None. |
| Tests | Leave overlapping a hearing raises an insight. Counts match fixtures. |
| Priority · deps | P2 · M |

### F17 · Document Automation Studio: **NOT_IMPLEMENTED**

| Aspect | Detail |
|---|---|
| Evidence | None. The AI `client_update` draft is free text, not templating. |
| Value | Notices, vakalatnamas, engagement letters and adjournment applications generated from matter data in seconds. |
| Personas | Associate, Paralegal, Advocate. |
| Functional | Firm templates (DOCX) with merge fields from case, client, party, court and hearing; conditional sections; preview; generate as a new `Document` (version 1) with the template id recorded; optional AI fill of free-text sections as a draft. **Templates are authored by the firm.** LEXFLOW ships no statutory forms whose current wording has not been verified. |
| Architecture | Module `templates` (6 files). DOCX merge library needs dependency review. Generation goes through `documentsService` (validation, checksum, audit). |
| DB | `document_templates` (orgId, name, category, storageKey, fields JSON, version, isActive). |
| API | CRUD `/templates`; `POST /cases/:id/generate` (templateId) |
| Frontend | Settings → Templates; "Generate document" in the matter Documents tab. |
| Security | `templates:manage`, `documents:generate` *(new)*. Merge only fields the caller can read; PAN is never a merge field. |
| External | None. |
| Tests | Merge field for an inaccessible record → error. Generated doc has a checksum and audit. Malicious template (macros) rejected. |
| Priority · deps | P2 · L |

### F18 · Approval & Review System: **NOT_IMPLEMENTED** · IN_PROGRESS (AI outputs)

| Aspect | Detail |
|---|---|
| Evidence | IN_PROGRESS: `AiOutput.status` DRAFT/APPROVED/REJECTED with `reviewedById` (`schema.prisma`, working tree). `DocumentApproval` is designed only. AI drafts saved as notes name a reviewer (`MatterAssistant.tsx`), but that is not an approval workflow. |
| Value | Partner sign-off on filings, AI output, client communications, invoices and automated actions: the core control for safe AI and automation. |
| Personas | Senior Advocate, Owner (approvers); everyone (requesters). |
| Functional | Generic approval request: subject type (`ai_output`, `document_version`, `invoice`, `workflow_action`, `client_message`), approver rule (specific person, matter lead, role), due date, decision with comment, delegation, inbox. |
| Architecture | Module `approvals` (6 files). Subject modules register a handler: on approve, call that module's **service**. Do **not** keep a separate AI-only approval path after this lands; migrate `AiOutput` approvals into it. |
| DB | `approval_requests` (orgId, subjectType, subjectId, caseId?, requestedById, approverRule, status, decidedById, decidedAt, comment). Append-only `approval_events`. |
| API | `GET /approvals/inbox`; `POST /approvals/:id/approve`; `POST /approvals/:id/reject`; `POST /approvals/:id/delegate` |
| Frontend | Inbox page, badge in the shell, inline approve on subject pages. |
| Security | `approvals:decide` *(new)* plus subject access re-checked at decision time. A requester cannot approve their own request (configurable for small firms, audited). |
| External | None. |
| Tests | Self-approval blocked. Approver without matter access → 404. Decision audited. Approved subject executes once (idempotent). |
| Priority · deps | **P1 (AI slice in Phase A)**, general P2 · L |

### F19 · Legal Knowledge Library: **NOT_IMPLEMENTED**

| Aspect | Detail |
|---|---|
| Evidence | `ResearchMaterial` is designed only (BL-R3-05, REQ-RESEARCH-001). |
| Value | The firm's precedents, opinions, approved arguments and templates, findable and reusable. |
| Personas | All advocates; knowledge manager. |
| Functional | Firm-owned items (uploaded documents, approved AI outputs, notes promoted to knowledge) with tags, practice area, court, curation status and FTS. External law content only through F01 licences. |
| Architecture | Module `knowledge`. Items reference vault documents rather than copying them. Search reuses chunk FTS. |
| DB | `knowledge_items` (orgId, sourceType, sourceId, title, tags, practiceArea, curatedById, visibility). |
| API | CRUD `/knowledge`; `GET /knowledge/search` |
| Frontend | `frontend/src/features/knowledge/`. |
| Security | `knowledge:read`, `knowledge:manage` *(new)*. Promoting matter material into the library must strip or confirm client identifiers. Walled matters cannot be promoted. |
| External | None for firm content. |
| Tests | Promoted item from a private document requires `documents:read_private`. Cross-firm search returns nothing. |
| Priority · deps | P3 · L · F36 |

### F20 · Deadline Intelligence: **PARTIALLY_IMPLEMENTED**

| Aspect | Detail |
|---|---|
| Evidence | <ul><li>Insights `NEXT_DATE_MISSING`, `TASK_OVERDUE` and `HEARING_OUTCOME_MISSING` (`insights.service.ts`, `insights.test.ts`).</li><li>Task due dates.</li><li>Adjournment re-dating offer (BL-R1-03).</li><li>`LegalDeadline` and `DeadlineReminder` are designed only and listed in `DATABASE_SCHEMA.md` but absent from Prisma (doc gap E).</li><li>No court holidays (COURT-HOL).</li></ul> |
| Value | Missing a limitation or compliance date is the costliest practice error. |
| Personas | Advocate, Paralegal, Case Manager. |
| Functional | <ul><li>Deadlines per matter: type, due date, source (order, statute, agreement), responsible person, status.</li><li>Reminders at configurable lead times.</li><li>Working-day calculation using **firm-entered** court holiday calendars.</li><li>AI-suggested deadlines from orders (F05 / Q&A) as suggestions only.</li><li>**No automated statutory limitation guarantees** (PRD out-of-scope #2). Any rule library must cite its source and be firm-confirmed.</li></ul> |
| Architecture | Module `deadlines`. Reminders run on the job runner. Holidays live in the courts module. |
| DB | `legal_deadlines`, `deadline_reminders`, `court_holidays` (orgId or global, courtId?, date, description, source). |
| API | CRUD `/cases/:id/deadlines`; `GET /deadlines?due=`; CRUD `/courts/:id/holidays` |
| Frontend | Deadlines on the matter Overview, the calendar and the command center. |
| Security | `deadlines:read`, `deadlines:write` *(new)*. Reminder emails carry the case reference only. |
| External | None (no holiday data is shipped as fact). |
| Tests | Reminder sent once (idempotent). An AI suggestion never creates a deadline without confirmation. Holiday shifting is correct. |
| Priority · deps | P2 · L · job runner |

### F21 · Multi-Branch Management: **NOT_IMPLEMENTED**

| Aspect | Detail |
|---|---|
| Evidence | `BRANCH_MANAGER` role exists, but its description says "branch scoping arrives in Release 3" and today it has `cases:read_all` firm-wide (`permissions.ts`). `Branch` is designed only (BL-R4-02). |
| Value | Multi-city firms (e.g. a Delhi head office with High Court benches elsewhere) need office-level management and reporting. |
| Personas | Owner, Branch Manager. |
| Functional | Branches with addresses and courts served; membership home branch; matters assigned to a branch; branch-scoped "read all"; branch reports. |
| Architecture | `branchId` on `cases`, `organization_memberships` and `lawyer_profiles`. Extend `caseAccessWhere(auth)` so `cases:read_all` is limited to the member's branches when the role is branch-scoped. |
| DB | `branches` (orgId, name, city, state, isActive); `member_branches`; `cases.branchId` (composite FK). |
| API | CRUD `/branches`; `PATCH /cases/:id` (branchId) |
| Frontend | Settings → Branches; branch filter everywhere. |
| Security | `branches:manage` *(new)*. **Behaviour change** for existing Branch Managers: changing them from firm-wide to branch-scoped needs a sync and a release note. |
| External | None. |
| Tests | A branch manager cannot read another branch's matter (404). |
| Priority · deps | P3 · M · F23 |

### F22 · Ethical Walls: **NOT_IMPLEMENTED**

| Aspect | Detail |
|---|---|
| Evidence | Foundation only: assigned-only access (`cases:read` vs `cases:read_all`, `caseAccessWhere`; `matter-access.test.ts`, `tenant-isolation.test.ts`) and private documents (`documents:read_private`). |
| Value | Screen individuals off conflicted matters even when their role grants firm-wide access. Required by corporate clients. |
| Personas | Owner, compliance partner. |
| Functional | A wall on a matter or client excludes named members or groups, overriding `read_all`. It covers search, dashboard, insights, AI retrieval, export, notifications and calendar feeds. Walls are audited and reviewed periodically. |
| Architecture | One check inside `caseAccessWhere`, `documentAccessWhere` and `taskAccessWhere`, so every consumer inherits it. A DB-level RLS policy is optional defence in depth. |
| DB | `ethical_walls` (orgId, subjectType, subjectId, reason, createdBy); `ethical_wall_members` (excluded userId). |
| API | CRUD `/walls` |
| Frontend | Matter → Access: wall management (owner only). |
| Security | `walls:manage` *(new)*. Owner-only by default. A walled user must get 404, not 403, to avoid confirming the matter exists. |
| External | None. |
| Tests | A walled owner-level role sees nothing in search, insights, AI, `.ics` or export for that matter. |
| Priority · deps | P3 · L |

### F23 · Advanced Permission Policies: **PARTIALLY_IMPLEMENTED**

| Aspect | Detail |
|---|---|
| Evidence | <ul><li>Custom roles and the permission matrix (`backend/src/modules/roles/*`; `SettingsPage.tsx`).</li><li>`assertGrantable` subset rule (`privilege-escalation.test.ts`).</li><li>`GET /roles/assignable`.</li><li>System-role sync script (`backend/scripts/sync-system-roles.ts`, `role-sync.test.ts`, staged).</li><li>No conditions (time, IP, branch, matter attributes).</li></ul> |
| Value | Enterprise firms need rules such as "PII reveal only from office network" or "contractors expire on a date". |
| Personas | Owner, IT administrator. |
| Functional | Conditions on role grants: expiry date, IP allow-list, branch, matter category; temporary elevation with approval (F18); access reviews (quarterly report of who can see what). |
| Architecture | Conditions are evaluated in `can()` from `auth` context. Keep the condition set small and typed; no free-form policy language. |
| DB | `membership_grant_conditions` (membershipId, kind, value, expiresAt). |
| API | CRUD conditions under `/users/:id/conditions`; `GET /access-reviews` |
| Frontend | Member detail → Conditions; access review export. |
| Security | `policies:manage` *(new)*, owner only. Conditions only restrict, never grant. |
| External | None. |
| Tests | Expired grant → 403 on the next request. IP condition enforced behind the trusted proxy setting. |
| Priority · deps | P3 · M |

### F24 · Enterprise SSO: **NOT_IMPLEMENTED**

| Aspect | Detail |
|---|---|
| Evidence | Password auth with argon2 (`@node-rs/argon2`), lockout, refresh rotation with reuse detection, sessions (`backend/src/modules/auth/*`, `auth.test.ts`). No OIDC or SAML. |
| Value | Larger firms and corporate legal teams require login through their identity provider (Entra ID, Google Workspace, Okta). |
| Personas | IT administrator, all members of enterprise firms. |
| Functional | OIDC first (covers Entra ID and Google); SAML later. Per-firm IdP configuration, verified email domains, just-in-time membership with a default role, optional "SSO required", and break-glass owner login. |
| Architecture | New auth strategy in the auth module. Sessions stay LEXFLOW refresh-token sessions (`UserSession`). An OIDC library needs dependency review. |
| DB | `organization_sso_configs` (orgId, protocol, issuer, clientId, encrypted secret, domains[], enforce); `user_identities` (userId, provider, subject). |
| API | `GET /auth/sso/:orgSlug/start`; `GET /auth/sso/callback`; CRUD `/organizations/current/sso` |
| Frontend | Login "Continue with SSO"; Settings → Security. |
| Security | `security:manage` *(new)*. State and nonce, PKCE, issuer and audience validation. Domain verification before JIT. Never link accounts by email alone without verification. |
| External | Each customer's IdP app registration (customer-side). Free test IdPs exist for CI. |
| Tests | Wrong audience rejected. Replayed state rejected. Unverified domain cannot JIT-join. |
| Priority · deps | P3 · L · F25 |

### F25 · Advanced MFA: **NOT_IMPLEMENTED**

| Aspect | Detail |
|---|---|
| Evidence | None (AUTH-12). `UserTwoFactorAuth` is designed only (BL-R4-03). INTEGRATION_AUDIT #12 plans RFC 6238 with Node `crypto`, but no code exists. |
| Value | Client-confidential data behind passwords alone is not acceptable to most firms or their corporate clients. |
| Personas | All members; Owner enforces. |
| Functional | TOTP enrolment with a QR code, single-use recovery codes, per-firm enforcement (all members or selected roles), step-up for sensitive actions (PII reveal, export, role changes), remembered device (optional). Phase D: passkeys / WebAuthn (dependency review). |
| Architecture | Auth module. Login returns an `mfa_required` challenge token. The secret is encrypted with the existing AES-GCM key ring. Rate-limited verification feeds the existing lockout. |
| DB | `user_mfa_factors` (userId, kind, encrypted secret, confirmedAt, lastUsedStep); `user_recovery_codes` (hash, usedAt); `organizations.mfaPolicy`. Identity tables follow the RLS-01 grant pattern, not readable by `lexflow_app`. |
| API | `POST /auth/mfa/totp/enrol`; `POST /auth/mfa/totp/confirm`; `POST /auth/mfa/verify`; `POST /auth/mfa/recovery`; `DELETE /auth/mfa/:id` |
| Frontend | Profile → Security; login challenge step. |
| Security | Replay of the same time-step rejected. Verification attempts rate-limited and audited. Disabling MFA requires re-authentication. |
| External | None. |
| Tests | Correct code accepted, replayed code rejected, brute force locked, recovery code single-use, enforcement blocks API access until enrolled. |
| Priority · deps | **P1 (Phase A)** · M |

### F26 · Data Loss Prevention: **PARTIALLY_IMPLEMENTED**

| Aspect | Detail |
|---|---|
| Evidence | <ul><li>PAN encrypted with masked display and an audited, rate-limited reveal (60/15 min).</li><li>Downloads go through the API only, are logged and rate-limited (120/min).</li><li>`documents:download` is separate from `documents:read`.</li><li>`.ics` minimal by default.</li><li>Owner-only export (10/h).</li><li>Sentry scrubber (`monitoring-scrub.test.ts`).</li><li>Audit sanitizer.</li><li>Sources: `backend/src/middleware/security.ts`, `shared/security/pii.ts`, BL-SEC03.</li></ul> |
| Value | Show clients and regulators that confidential files cannot leave quietly. |
| Personas | Owner, compliance partner. |
| Functional | Download watermarking (user, time, matter ref) for PDFs; bulk-download anomaly alerts (N downloads in M minutes); external-share controls; DLP rules on outbound channels (F32/F35): no attachments marked PRIVATE. |
| Architecture | Watermark on download stream (PDF library: dependency review). Anomaly detection is an insights rule over `document_access_logs`. |
| DB | `dlp_alerts` (orgId, userId, kind, window, count, acknowledgedBy). |
| API | `GET /security/alerts`; `POST /security/alerts/:id/ack` |
| Frontend | Settings → Security → Alerts. |
| Security | `security:manage` *(new)*. Watermark text must not include client PII. |
| External | None. |
| Tests | Threshold breach raises one alert. Watermarked file still verifies against the stored original's checksum (the original is unchanged). |
| Priority · deps | P3 · M |

### F27 · Immutable Audit Architecture: **PARTIALLY_IMPLEMENTED**

| Aspect | Detail |
|---|---|
| Evidence | <ul><li>`audit_logs`, `case_events` and `document_access_logs` block UPDATE/DELETE by trigger (migration `20261221184700_security_rls_triggers_grants`); runtime has no grant to change them (`database-security.test.ts`).</li><li>Denied-access auditing (`backend/src/modules/audit/access-denied.ts`).</li><li>Audit UI (`frontend/src/features/audit/AuditPage.tsx`).</li><li>Gaps: CE-TRUNC (no TRUNCATE trigger on `case_events`), AUD-05 (org-less identity events unreadable), no off-database WORM copy, no tamper-evidence chain (INTEGRATION_AUDIT #20).</li></ul> |
| Value | Evidence that survives a database administrator, and proof of who saw what. |
| Personas | Owner, auditors, platform operations. |
| Functional | Hash chain per firm (each row stores the hash of the previous row), periodic signed export to object storage with Object Lock, verification tool, platform-ops view for identity events. |
| Architecture | Chain computed in a `BEFORE INSERT` trigger or in `auditService` under a per-org advisory lock. Export runs as a job. |
| DB | `audit_logs.prevHash`, `rowHash`; `audit_exports` (range, object key, digest). |
| API | `GET /audit-logs/verify?from=&to=`; platform-ops endpoints (needs a platform-admin design). |
| Frontend | Audit page: "Verify integrity". |
| Security | Chain verification must not require the runtime role to read other firms. |
| External | Object storage with Object Lock (S3-compatible account). |
| Tests | A modified row (as superuser in a test DB) breaks verification. TRUNCATE is blocked. |
| Priority · deps | P3 · M |

### F28 · Enterprise Backup & DR: **PARTIALLY_IMPLEMENTED**

| Aspect | Detail |
|---|---|
| Evidence | Runbook plus one recorded restore drill into a scratch DB (`docs/operations/BACKUP_AND_RESTORE_RUNBOOK.md`, BL-OPS-01). Production compose at `infra/docker-compose.prod.yml`. No hosted PITR, bucket versioning or cross-region copy (INTEGRATION_AUDIT #9, #10). |
| Value | Firms must trust that records outlive hardware failure, ransomware and mistakes. |
| Personas | Platform operations, Owner (assurance). |
| Functional | Scheduled snapshots and PITR; document bucket versioning; quarterly restore drills with row-count and checksum verification; written RPO/RTO; per-firm restore (logical) procedure. |
| Architecture | Infrastructure-as-code, outside the app. The app adds a `GET /health/backup` freshness signal for monitoring (internal only). |
| DB | None. |
| API | Internal health only. |
| Frontend | None (status may show on a platform-ops page). |
| Security | Backups encrypted (KMS); restore access is separate from production access. |
| External | Hosting account and region decision (INTEGRATION_AUDIT §H). |
| Tests | Drill record with timestamps and verification queries. |
| Priority · deps | P1 before any real data · M · F29 |

### F29 · Data Residency Controls: **BLOCKED_EXTERNAL**

| Aspect | Detail |
|---|---|
| Evidence | Assessment only: INTEGRATION_AUDIT §H recommends Hyderabad (primary) and Mumbai (DR), and lists Sentry, Resend and the Claude API as processing outside India. AI is off by default, with an opt-in per firm. |
| Value | PSU, government-panel and regulated clients may require India-only storage and processing. |
| Personas | Owner, enterprise client procurement. |
| Functional | A per-firm residency policy (`INDIA_ONLY` / `STANDARD`) enforced by the integration router: India-only firms cannot enable processors outside India (AI, Sentry events, email provider choice). The data-location statement is shown in Settings. |
| Architecture | Policy checked in `config/integrations.ts` consumers and in the AI provider router (F49). |
| DB | `organizations.residencyPolicy`. |
| API | `PATCH /organizations/current` (owner). |
| Frontend | Settings → Organization → Data location. |
| Security | Changing policy is audited. Owner only. |
| External | Hosting account in India; India-region options from each processor (or their absence); legal confirmation of DPDP and CERT-In obligations (INTEGRATION_AUDIT §H2 says "confirm"). |
| Tests | India-only firm: AI status shows unavailable when only a non-India provider is configured. |
| Priority · deps | P2 · S (app part) · hosting decision |

### F30 · Enterprise Subscription Management: **NOT_IMPLEMENTED**

| Aspect | Detail |
|---|---|
| Evidence | `Organization.subscriptionTier` (default `FREE`) is displayed in `SettingsPage.tsx` but enforces nothing. BL-R4-01. |
| Value | Revenue: plans per product line, seat and storage limits, AI usage allowances. |
| Personas | Owner, platform operations. |
| Functional | Plans with entitlements (modules, seats, storage GB, AI usage), trial, upgrade and downgrade, usage metering, invoices for LEXFLOW's own fees, grace periods, read-only mode on lapse (never data deletion). |
| Architecture | An `entitlements` check in the router (`createModuleRouter` option `entitlement: 'intelligence'`). Usage from `ai_usage` and storage sums. |
| DB | `plans`, `organization_subscriptions`, `usage_counters`. Platform-level tables need a platform-admin role design (AUD-05 overlaps). |
| API | `GET /organizations/current/subscription`; platform admin endpoints. |
| Frontend | Settings → Plan & usage. |
| Security | Entitlement denial must be distinguishable from permission denial (402-style error code). Platform admin is a separate identity, not a firm role. |
| External | Payment gateway for card or UPI collection (merchant onboarding). GST on LEXFLOW's own invoices (CA advice). |
| Tests | Over-limit seat invite refused. Lapsed plan → read-only, export still allowed. |
| Priority · deps | P3 · XL · F15 patterns, F49 usage |

### F41 · Legal Command Center: **PARTIALLY_IMPLEMENTED**

| Aspect | Detail |
|---|---|
| Evidence | <ul><li>Permission-aware dashboard: KPIs, charts, upcoming hearings, my tasks, activity (`backend/src/modules/dashboard/*`, `DashboardPage.tsx`).</li><li>"Needs attention" (`insights`, `NeedsAttention.tsx`).</li><li>Global search (`GET /search`, `GlobalSearch.tsx`).</li><li>Daily board (`/hearings/board`, `DailyBoardPage.tsx`).</li><li>`reports:read` is dead (GAP-PERM-03).</li></ul> |
| Value | One screen that tells a partner what needs action today across the firm. |
| Personas | Owner, Senior Advocate, Case Manager, Branch Manager. |
| Functional | Role-specific boards (partner, advocate, operations); drill-down from every tile; deadlines (F20), approvals (F18), workload (F16), risk (F04) and finance (F15) tiles as those features land; saved views (BL-R2-07). |
| Architecture | Compose existing service calls in the dashboard module. No separate analytics store until F44. |
| DB | `saved_views` (BL-R2-07). |
| API | `GET /dashboard?board=` |
| Frontend | Dashboard tabs per board. |
| Security | Wire `reports:read` to firm-wide analytics (decision PERM-D3). Every tile is computed under the caller's access helpers. |
| External | None. |
| Tests | Assigned-only member's counts exclude unassigned matters. |
| Priority · deps | P2 · M |

### F42 · Mobile Courtroom Companion: **PARTIALLY_IMPLEMENTED**

| Aspect | Detail |
|---|---|
| Evidence | Responsive layout (0 px overflow measured, backlog §6b); daily board phone layout and print stylesheet (BL-R1-11, `e2e/real-use.spec.ts`). No PWA manifest or service worker (`frontend/public/` holds only `favicon.svg`). No offline mode. |
| Value | The advocate's day happens in court corridors with poor connectivity. |
| Personas | Advocate, Associate, clerk. |
| Functional | Installable PWA "Courtroom Mode": today's board; approved prep sheets (F06) cached offline; quick outcome and next-date entry queued offline and submitted with conflict checks when online; voice dictation later (F43). |
| Architecture | Vite PWA setup (dependency review). The offline cache holds **only** the day's minimal data, is encrypted at rest where the platform allows, and is cleared on logout. Queued writes replay through normal endpoints with idempotency keys. |
| DB | `idempotency_keys` (orgId, key, route, response hash, expiresAt). |
| API | Existing hearing endpoints accept an `Idempotency-Key` header. |
| Frontend | `frontend/src/features/courtroom/`. |
| Security | Offline data is client-confidential: minimal fields, short TTL, wipe on logout or suspension (checked at next sync). |
| External | None for a PWA. App-store distribution needs developer accounts. |
| Tests | Replayed queued outcome applied once. Logout wipes the cache (Playwright). |
| Priority · deps | P2 · L · F06 |

### F44 · Predictive Operational Intelligence: **NOT_IMPLEMENTED**

| Aspect | Detail |
|---|---|
| Evidence | Only rule-based insights (`insights.service.ts`). |
| Value | Forecast hearing load, ageing and collections to staff and price correctly. |
| Personas | Owner, Branch Manager. |
| Functional | Trends and simple forecasts (hearing volume per week, stage durations, adjournment rates by court as **descriptive** statistics of the firm's own data); explainable, no judge-level outcome prediction. |
| Architecture | Nightly snapshot job writes aggregates; forecasts are simple statistical methods in TypeScript first. |
| DB | `metric_snapshots` (orgId, metric, dimension, period, value). |
| API | `GET /analytics/:metric?from=&to=&by=` |
| Frontend | Intelligence Center charts. |
| Security | `reports:read`. Aggregates computed per firm only; no cross-firm benchmarking without an explicit opt-in and legal review. |
| External | None. |
| Tests | Snapshot totals equal live counts on fixture day. |
| Priority · deps | P3 · M · F41 |

### F47 · Legal Hold Management: **NOT_IMPLEMENTED**

| Aspect | Detail |
|---|---|
| Evidence | `Organization.retentionDays` and `Document.retentionUntil` exist in `schema.prisma` but no code uses them (RET-04/05/06). Soft delete with a restore window exists (`DOCUMENT_RESTORE_WINDOW_DAYS`, BL-R1-05). |
| Value | Prevent destruction of material relevant to litigation or investigation; meet retention obligations. |
| Personas | Owner, compliance partner. |
| Functional | Holds on matter, client or document; a held item cannot be deleted, purged or archived-and-purged. Retention schedules by category. Purge job respects holds. Hold release audited. Erasure requests (DPDP) are evaluated against holds. |
| Architecture | A check in the documents, cases and clients services before delete or purge. The purge runs as a job. |
| DB | `legal_holds` (orgId, subjectType, subjectId, reason, placedBy, releasedAt); `retention_rules`. |
| API | CRUD `/legal-holds`; `GET /retention/preview` |
| Frontend | Matter and Client → Hold banner; Settings → Retention. |
| Security | `legal_hold:manage` *(new)*. Owner by default. Holds are visible to admins only. |
| External | None (retention periods need legal advice per firm). |
| Tests | Delete on held document → 409. Purge job skips held items. Release audited. |
| Priority · deps | **P1 (v1 in Phase A)** · M |

### F48 · Advanced Data Portability: **PARTIALLY_IMPLEMENTED**

| Aspect | Detail |
|---|---|
| Evidence | Owner-only firm export as one JSON file; tables discovered from the Prisma schema; secrets, hashes and ciphertext excluded; files listed with checksums but not embedded (`organizations.service.ts` `export`, `GET /organizations/current/export`, `real-use.test.ts`). |
| Value | Firms must be able to leave, and to bring data in, which is a sales requirement and a DPDP expectation. |
| Personas | Owner, migration consultant. |
| Functional | Async export bundle (ZIP: JSON + CSV per table + document files + manifest with SHA-256), per-matter export for client handover, importers (CSV clients, cases, hearings) with dry-run and error report. |
| Architecture | Export and import run as jobs. The bundle goes to storage with an expiring authenticated download. The importer calls services, not repositories. |
| DB | `data_exports`, `data_imports` (status, counts, error report key). |
| API | `POST /organizations/current/exports`; `GET /exports/:id`; `POST /imports` (dry-run flag) |
| Frontend | Settings → Data. |
| Security | Owner-only (keep). Per-matter export needs `cases:read` + `documents:download`. Downloads audited. Bundle expires. |
| External | None. |
| Tests | Bundle checksums match. Import dry-run writes nothing. Cross-firm ids in an import are rejected. |
| Priority · deps | P2 · L · job runner |

---

## 7. Decisions needed from the product owner

1. Confirm **Release 1.1 "Pilot: Secure Matter Intelligence"** scope (§3, Phase A).
2. **Job runner:** generalise the Postgres lease worker now, or introduce BullMQ (ADR-010)?
3. **CLI-SCOPE:** firm-wide or matter-scoped client list. This blocks F11 and F13 design details.
4. **AI permission keys:** whether to introduce `ai:use` / `ai:approve` (a behaviour change from `cases:read`).
5. Billing decisions: invoice numbering, GST fields, payment provider (backlog §7).
6. Hosting region and account (blocks F28 hosted and F29).
7. Which external agreements to pursue first. Suggested order: email domain, then e-sign, then WhatsApp, then a law-report licence.
