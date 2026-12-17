# Product Requirements Document (PRD) — LEXFLOW

**Version**: 2.0 (Gate 2 Specification)  
**Target Domain**: India-first Multi-Tenant Legal Practice Management SaaS  
**Repository**: `https://github.com/abdulrahman471/legalcaseMnageemnt`

---

## 1. Product Overview, Vision & Objectives

**What LEXFLOW Is**: A multi-tenant, role-aware Legal Practice & Case Management SaaS platform built for Indian law firms, advocates, paralegals, administrative/billing staff, and clients.

**Problems Solved**:
1. Eliminates fragmented spreadsheets, WhatsApp threads, and paper diaries for court dates and filings.
2. Prevents missed statutory/limitation deadlines and advocate/courtroom double-bookings.
3. Enforces strict law-firm tenant isolation, document access control, and immutable audit trails.
4. Connects the full legal lifecycle: `Intake -> Conflict Check -> Client & Case -> Hearings & Deadlines -> Documents & Notes -> Tasks -> INR Billing -> Audit`.

**Objectives**:
- **O1**: Ship a reliable Release 1 Working MVP covering core identity, tenant isolation, CRM, cases, courts, hearings, private documents, tasks, notes, real-DB dashboard, and audit.
- **O2**: Add Release 2 legal operations (intake, conflict screening, deadlines, BullMQ notifications, INR billing/payments, exports).
- **O3**: Deliver Release 3 advanced SaaS capabilities (client portal, document versioning/approval, multi-branch ops, optional integrations, legal research, and human-verified AI assistance).

---

## 2. Target Users & Release Boundaries

- **Target Users**: Defined across 5 tiers (14 roles) in [USER_ROLES.md](USER_ROLES.md).
- **Priority Baseline**:
  - **P0 (Foundation)**: Auth, tenant isolation, RBAC, users/memberships, clients, lawyers/staff, cases & case parties, immutable audit logging.
  - **P1 (Core Legal Ops)**: Courts, hearings, deadlines, documents, tasks, search, notifications, real-DB dashboard.
  - **P2 (Complete Legal Ops)**: Intake, conflict checking, billing, invoices, payments/expenses, reports/exports, client communication.
  - **P3 (Advanced Ops)**: Client portal, document approval & versioning, multi-office branches, advanced analytics, external integrations, legal research, AI capabilities.
- **Priority Adjustments vs. Section 8**:
  - `Deadlines` (`REQ-DEADLINE-001`) is **P1** functionality scheduled in **Release 2** so its automated reminder engine can reuse BullMQ/Notifications (`REQ-NOTIFY-001`) cleanly without delaying Release 1 MVP.
  - `DocumentVersion` storage schema is introduced in Release 1 for single-version uploads, while multi-version history & partner approval (`REQ-DOC-002`) ship in **Release 3 (P3)**.

### Out-of-Scope Features (Explicitly Excluded)
1. Unofficial scraping of Indian eCourts/Supreme Court/High Court portals without official permitted APIs.
2. Automated legal advice, automated statutory limitation guarantees, or autonomous legal decisions by AI.
3. Client trust/escrow accounting (IOLTA-style client funds) — deferred until specialist legal/accounting review.
4. Full CMS/blogging platform (replaced by lightweight public landing + intake form).

---

## 3. Functional Requirements (`REQ-*` Catalog)

| ID | Name | Description & Business Justification | Target User | Priority & Release | Preconditions | Main & Alt Workflow | Validation & Security | Acceptance Criteria | Deps | Ref / Gap IDs |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `REQ-AUTH-001` | Registration, Login, Logout & Password Hash | Firm/user registration, bcrypt/argon2 login, logout. Prevents unauthorized access. | All Users | **P0** / R1 | Valid email not suspended | Register/Login -> issue short-lived JWT + hashed refresh session -> Logout revokes session. Alt: invalid creds -> `401`. | Email format, password `>= 8` chars; rate-limit `/auth/*`; never log passwords. | Returns `201`/`200` with tokens; bad password returns `401`; logout invalidates refresh token. | DB | `REF-004`, `REF-050` |
| `REQ-AUTH-002` | Email Verification & Password Recovery | Expiring single-use email verification and password reset tokens. | All Users | **P0** / R1 | Registered user | Request reset/verify -> token hashed in DB -> user submits token + new password -> all active sessions revoked. Alt: expired token -> `400`. | Single-use SHA-256 token hash; 1h expiry; generic response on unknown email (no enumeration). | Reset revokes all `user_sessions`; expired/reused token rejected with `400`. | `REQ-AUTH-001` | `REF-037`, `LEX-007` |
| `REQ-AUTH-003` | Session Management & Refresh Token Rotation | Active session list, device revocation, and JWT refresh-token rotation with reuse detection. | All Users | **P0** / R1 | Authenticated user | Refresh rotates token & invalidates previous hash; user views/revokes active sessions. Alt: reuse of rotated token revokes session family. | `HttpOnly`/`SameSite=Lax` cookie or Bearer; hashed refresh tokens in `user_sessions`. | Reused refresh token returns `401` and revokes session; `DELETE /sessions/:id` terminates target session. | `REQ-AUTH-001` | `REF-004`, `LEX-008` |
| `REQ-AUTH-004` | Optional TOTP Two-Factor Authentication (2FA) | Optional authenticator-app (TOTP) 2FA setup, verification & recovery codes for firm accounts. | All Users | **P2** / R2 | Authenticated user | User enables TOTP -> verifies code -> login requires TOTP challenge. Alt: invalid TOTP -> `401`. | Encrypt TOTP secret at rest; rate-limit 2FA verification. | Valid TOTP succeeds; invalid TOTP rejected (`401`); disabling requires password confirmation. | `REQ-AUTH-001` | `REF-044` |
| `REQ-ORG-001` | Multi-Tenant Org, Memberships & Invitations | Org creation, settings, member invitations, suspension & strict `organizationId` isolation. | `ORG_OWNER`, `ORG_ADMIN` | **P0** / R1 | Authenticated owner/admin | Invite email -> token -> user accepts & binds to org + role. Alt: suspended member blocked at auth middleware. | `organizationId` resolved server-side from membership; never trust client body `organizationId`. | Cross-tenant ID requests return `404`; suspended user gets `403`. | `REQ-AUTH-001` | `REF-001`, `REF-015`, `REF-040` |
| `REQ-ORG-002` | RBAC & Granular Permissions | Normalized `roles`, `permissions`, `role_permissions` enforced on every endpoint. | `ORG_OWNER`, `ORG_ADMIN` | **P0** / R1 | Org seeded with system roles | Middleware verifies `req.auth.permissions` includes route key. Alt: missing permission -> `403`. | Server-side enforcement only; privilege escalation fields stripped by Zod. | Automated matrix test across roles verifies `200` for permitted & `403` for restricted routes. | `REQ-ORG-001` | `REF-003` |
| `REQ-ORG-003` | Multi-Office Branches & Subscription Metadata | Multiple firm branches (`OrganizationBranch`) and subscription-ready org fields. | `ORG_OWNER`, `BRANCH_MANAGER` | **P3** / R3 | Active Org | Owner creates branch -> assigns members/cases -> Branch Manager filters by `branchId`. | Unique `(organizationId, code)`; branch access enforced when restricted. | Branch-scoped queries return only branch records when branch policy active. | `REQ-ORG-001` | `GAP-07` |
| `REQ-CLIENT-001` | Individual & Corporate Client CRM | Create, view, search, update, archive clients with multiple contacts & masked PII. | Advocates, Paralegals, Admin | **P0** / R1 | `clients:write` | Create client + contacts -> view linked cases -> soft-archive. Alt: PII reveal requires `clients:pii_reveal` + audit. | Mask PAN/sensitive IDs in list views; org-scoped. | Client CRUD persists to PG; soft-deleted clients excluded from active lists; PII reveal audited. | `REQ-ORG-001` | `REF-019`, `REF-005` |
| `REQ-LAWYER-001` | Lawyer & Staff Profiles | Manage advocate profiles (bar enrollment, qualifications, practice areas) and firm staff profiles. | `ORG_ADMIN`, `CASE_MANAGER`, `LAWYER` | **P0** / R1 | Org member exists | Create/update lawyer or staff profile -> link to case assignments. Alt: duplicate bar ID -> `409`. | Unique `(organizationId, barEnrollmentNo)` when provided; org-scoped. | Profile CRUD persists to PG; cross-org access returns `404`. | `REQ-ORG-001` | `REF-028` |
| `REQ-LAWYER-002` | Lawyer & Team Workload Management | Real-DB active cases, upcoming hearings & task capacity dashboard per lawyer/team. | `ORG_ADMIN`, `CASE_MANAGER`, `SENIOR_ADVOCATE` | **P2** / R2 | `REQ-LAWYER-001`, `REQ-CASE-001` | Query live SQL counts of active `case_lawyers`, `hearings`, and open `tasks` per member. | Read-only aggregate scoped by `organizationId`. | Workload metrics match actual DB counts for active matters and hearings. | `REQ-LAWYER-001`, `REQ-CASE-001` | `REF-028` |
| `REQ-CASE-001` | India-First Matter & Case Lifecycle | Register cases with unique `caseRef`, optional CNR/filing no., category, configurable stage/status, archive/restore. | Advocates, Paralegals, `CASE_MANAGER` | **P0** / R1 | Client exists in org | Create case -> assign lawyers -> transition stage/status/outcome -> archive/restore. Alt: invalid transition -> `422`. | Unique `(organizationId, caseRef)`; configurable lifecycle stages; soft delete. | Case CRUD, search/filter/sort/pagination & archive/restore persist and emit `CaseEvent`. | `REQ-CLIENT-001` | `REF-016`, `REF-032`, `LEX-002`, `LEX-003` |
| `REQ-CASE-002` | Case Parties & Opposing Counsel | Manage Petitioners, Respondents, Opposing Parties & Opposing Counsel per case. | Advocates, Paralegals | **P0** / R1 | Case exists in org | Add/remove `CaseParty` on case -> indexed for conflict screening. | Validate `partyRole` enum; org-scoped. | Multiple parties per case saved and searchable in conflict checks. | `REQ-CASE-001` | `GAP-11`, `LEX-004` |
| `REQ-COURT-001` | Indian Court Directory & Courtrooms | SC, High Courts, District/Subordinate Courts, Tribunals, benches & courtrooms. | Advocates, Paralegals, Admin | **P1** / R1 | Authenticated org | Browse/create Court, CourtLocation/Bench & Courtroom -> link to Cases & Hearings. | Validate `courtType` & jurisdiction; manual entry (no fabricated govt APIs). | Courts filterable by type/state; hearings link to court & courtroom. | `REQ-ORG-001` | `GAP-08`, `LEX-001` |
| `REQ-HEARING-001` | Hearing Scheduling, Calendar & Conflict Detection | Schedule hearings, daily/weekly/monthly calendars, advocate & courtroom conflict detection, outcomes & adjournments. | Advocates, Paralegals, `CASE_MANAGER` | **P1** / R1 | Case & Court exist | Check `/hearings/conflicts` -> schedule hearing -> record outcome, adjournment reason & `nextHearingDate` (updates `Case` in `$transaction`). | Warn/block overlapping advocate/courtroom slots; org-scoped. | Conflict endpoint detects overlap; outcome atomically updates `Case.nextHearingDate` & `CaseEvent`. | `REQ-CASE-001`, `REQ-COURT-001` | `REF-017`, `REF-036`, `REF-041`, `GAP-09`, `LEX-005`, `LEX-009` |
| `REQ-DOC-001` | Private Document Vault & Access Audit | Multipart upload, MIME/size validation, private local/S3 storage, permission-gated download & `DocumentAccessLog`. | Advocates, Paralegals, Admin | **P1** / R1 | Case/Client exists | Upload file -> store outside web root with UUID key + SHA-256 -> authorized download streams file & logs access. Alt: bad MIME/oversize -> `415`/`413`. | Never expose public URLs; allowlist MIME/extensions; check org + role + `isClientVisible`. | Unauthenticated/cross-tenant download returns `401`/`403`/`404`; `DocumentAccessLog` created. | `REQ-CASE-001` | `REF-029`, `REF-039`, `LEX-011` |
| `REQ-DOC-002` | Document Versioning & Partner Approval | Upload new revisions, compare history, restore version, `DRAFT -> IN_REVIEW -> APPROVED` workflow. | Associates (upload), `SENIOR_ADVOCATE` (approve) | **P3** / R3 | Document exists | Upload v2 -> submit `IN_REVIEW` -> partner approves/rejects -> restore previous version if needed. | Only `documents:approve` role can approve; previous binary objects immutable. | `versionNumber` increments cleanly; non-approver gets `403`. | `REQ-DOC-001` | `GAP-03`, `GAP-10`, `LEX-010` |
| `REQ-TASK-001` | Tasks, Kanban Board, Dependencies & Overdue Tracking | Create/assign tasks, priorities, Kanban columns, dependencies (`dependsOnTaskId`), and overdue tracking. | All Firm Staff | **P1** / R1 | Org member | Create task -> drag Kanban status -> track overdue -> complete. Alt: blocked by incomplete dependency. | Validate assignee belongs to same `organizationId`. | Kanban drag updates DB status; overdue query returns past-due incomplete tasks. | `REQ-ORG-001` | `REF-012`, `LEX-012` |
| `REQ-TASK-002` | Recurring Tasks & Workflow Templates | Reusable matter workflow templates and recurring task scheduling. | `CASE_MANAGER`, Advocates, Paralegals | **P2** / R2 | `REQ-TASK-001` | Apply workflow template to case -> generates linked tasks; completed recurring task schedules next instance. | Validate `recurrenceRule`; org-scoped templates. | Applying template creates expected tasks inside `$transaction`. | `REQ-TASK-001` | `LEX-012` |
| `REQ-NOTE-001` | Threaded Case Notes & Unified Timeline | Internal & explicitly `isClientVisible` threaded notes + automatic `CaseEvent` timeline. | Advocates, Paralegals | **P1** / R1 | Case exists | Post note (internal by default) -> optional reply (`parentNoteId`) -> `CaseEvent` records timeline entry. | Only `notes:publish_client` can set `isClientVisible = true`; XSS-safe rendering. | Internal notes never returned to `CLIENT_PORTAL_USER`. | `REQ-CASE-001` | `REF-018` |
| `REQ-DEADLINE-001` | Legal Deadlines & Limitation Tracker | Filing, limitation, appeal, written statement & compliance deadlines with advocate verification & reminders. | Advocates, Paralegals, `CASE_MANAGER` | **P1** / R2 | Case exists | Create deadline -> set reminder offsets -> Senior Advocate marks `verifiedByAdvocate` -> BullMQ sends reminders. | Configurable reminders; legal disclaimer against automated legal advice. | Overdue/unverified deadlines surfaced on dashboard & reminders fire on schedule. | `REQ-CASE-001`, `REQ-NOTIFY-001` | `REF-017`, `GAP-02`, `LEX-006` |
| `REQ-INTAKE-001` | Client Intake, Blacklist & Conflict Screening | Public/internal intake, duplicate & blacklist check, conflict search against `clients`/`case_parties`, atomic conversion. | `INTAKE_STAFF`, Paralegals, `SENIOR_ADVOCATE` | **P2** / R2 | Org active | Submit intake -> check blacklist & duplicates -> run conflict check -> approve -> convert to `Client` + `Case` in `$transaction`. | Rate-limit public intake; audit conflict decision. | Blacklisted contact blocked; conflict search finds matching opposing party; conversion is atomic. | `REQ-CLIENT-001`, `REQ-CASE-002` | `REF-020`, `REF-021`, `REF-034`, `GAP-01`, `LEX-016` |
| `REQ-NOTIFY-001` | Notifications & Reminders | In-app notifications, BullMQ 24h/48h hearing/deadline/task reminders, optional email adapter & preferences. | All Users | **P1** / R2 | User in org | Event/schedule triggers BullMQ job -> writes `Notification` -> optional SMTP send -> user marks read. | Scoped to `userId` + `organizationId`; graceful fallback if Redis/SMTP disabled. | Notifications list, unread count, mark-read & preferences persist. | `REQ-ORG-001` | `REF-007`, `REF-043`, `REF-048`, `LEX-013` |
| `REQ-BILLING-001` | Fee Agreements, INR Invoices, Expenses & Payments | Hourly/fixed/retainer agreements, expenses, org-numbered GST-ready invoices, partial payments, refunds, PDF. | `ACCOUNTANT`, `ORG_OWNER`, Lawyers (expenses) | **P2** / R2 | Client/Case exists | Create FeeAgreement -> log Expenses -> generate Invoice -> record Payments/Refunds in `$transaction` -> export PDF. | Reject negative amounts & overpayments; manual payment baseline (no fake gateway claims). | `paidAmount` & invoice `status` reconcile transactionally; PDF renders itemized INR totals. | `REQ-CLIENT-001`, `REQ-CASE-001` | `GAP-04`, `LEX-014` |
| `REQ-REPORT-001` | Real-DB Dashboard & Global Search | Live PostgreSQL KPIs (cases, hearings, overdue tasks, activity) and org-scoped global search. | Firm Roles | **P1** / R1 | Authenticated org | Query dashboard aggregates or run `/search?q=` across clients, cases, hearings & docs. | Zero hardcoded stats; strict `organizationId` + role filtering. | Dashboard counts match SQL rows; cross-org records never appear in search. | `REQ-CASE-001` | `REF-032`, `REF-033` |
| `REQ-REPORT-002` | Permission-Gated CSV/Excel/PDF Reports & Exports | Export case, hearing, billing, and audit reports to CSV, Excel, or PDF with export audit history. | `ORG_OWNER`, `ORG_ADMIN`, `ACCOUNTANT`, `CASE_MANAGER` | **P2** / R2 | `exports:run` | User requests export -> BullMQ job generates file -> download endpoint streams file & logs `AuditLog`. | `organizationId` + `exports:run` enforced; export logged in `AuditLog`. | Unauthorized role gets `403`; exported rows contain zero cross-tenant data. | `REQ-REPORT-001`, `REQ-AUDIT-001` | `REF-008`, `REF-042` |
| `REQ-AUDIT-001` | Immutable Audit Log & Security Governance | Append-only `AuditLog` with DB triggers (`BEFORE UPDATE`/`DELETE`), full actor/request metadata & read-only API. | `ORG_OWNER`, `ORG_ADMIN` | **P0** / R1 | Any sensitive mutation | Service emits `AuditLog` inside/alongside mutation; owner queries `GET /audit-logs`. | No `PATCH`/`DELETE` routes; PG triggers block `UPDATE`/`DELETE` on `audit_logs`. | DB rejects direct update/delete; sensitive doc downloads, PII reveals & role changes logged. | `REQ-ORG-001` | `REF-006` |
| `REQ-PORTAL-001` | Restricted Client Portal | Client login to view own linked cases, `isClientVisible` notes/docs, upcoming hearings & own invoices. | `CLIENT_PORTAL_USER` | **P3** / R3 | Client linked to portal user | Client logs in -> views scoped portal dashboard -> downloads shared approved docs & invoices. | Server enforces `clientId` + `isClientVisible = true`; `403` on internal endpoints. | Cross-client/internal access tests return `403`/`404`. | `REQ-CLIENT-001`, `REQ-DOC-002`, `REQ-BILLING-001` | `REF-038`, `GAP-05`, `LEX-015` |
| `REQ-RESEARCH-001` | Legal Research & Drafting Templates | Org-scoped research notes, citation folders & reusable legal drafting templates. | Advocates, Associates, Paralegals | **P3** / R3 | Org active | Create template/research note -> tag by court/category -> link to cases. | Org-scoped; no unauthorized scraping of proprietary legal databases. | Templates & notes searchable and linkable to cases. | `REQ-CASE-001` | `REF-024`, `GAP-06` |
| `REQ-AI-001` | AI Legal Assistance (OCR, Summarization, RAG, Hearing Prep) | Optional Phase 14 AI document OCR, summarization, org-isolated RAG search & hearing prep drafts. | Advocates, Associates | **P3** / R3 (Phase 14) | Core L1–L2 stable | User triggers AI summary/RAG on authorized case docs -> AI returns draft with source citations -> human advocate reviews. | Strict `organizationId` + doc permission filter on retrieval; mandatory human-review disclaimer. | AI never returns docs from other orgs or unauthorized cases; disclaimer rendered in UI. | `REQ-DOC-002`, `REQ-RESEARCH-001` | `REF-011` |

---

## 4. End-to-End User Journeys (19 Flows)

```mermaid
flowchart LR
    J1["1-3. Firm Reg, Admin Onboarding & Staff"] --> J2["4-7. Client, Case, Parties & Lawyers"]
    J2 --> J3["8-9. Hearings & Conflict Check"]
    J2 --> J4["10-13. Docs, Tasks, Notes & Deadlines"]
    J1 --> J5["14-15. Intake & Conflict Screening"] --> J2
    J2 --> J6["16-17. Invoices & Payments"]
    J3 --> J7["18. BullMQ Notifications"]
    J6 --> J8["19. Restricted Client Portal"]
```

1. **Law Firm Registration**: Owner signs up with org name -> `$transaction` creates `User`, `Organization`, default `Role`s/`Permission`s, `ORG_OWNER` membership -> verification email queued -> *Exception*: duplicate email returns `409`.
2. **Organization Admin Onboarding**: Owner/Admin configures org profile, branches, and tax/invoice settings -> *Exception*: non-owner/admin gets `403`.
3. **Adding Lawyers & Staff**: Admin invites user with role & optional branch -> invitee accepts token & sets password -> creates `LawyerProfile` or `StaffProfile` -> *Exception*: expired invite token returns `400`.
4. **Creating a Client**: Paralegal/Advocate creates Individual/Corporate client + contacts -> sensitive IDs masked -> *Exception*: duplicate/validation error returns `422`.
5. **Registering a New Case**: Advocate registers case with client, category, court, CNR/filing number -> `$transaction` creates `Case` + initial `CaseEvent` -> *Exception*: client from another org returns `404`.
6. **Adding Case Parties**: Paralegal adds Petitioners, Respondents & Opposing Counsel -> *Exception*: invalid role returns `422`.
7. **Assigning Lawyers**: `CASE_MANAGER`/`SENIOR_ADVOCATE` assigns Lead/Assisting Advocates -> `CaseEvent` logged -> *Exception*: `PARALEGAL` attempting assignment gets `403`.
8. **Scheduling Hearings**: Advocate selects case, court/courtroom, date/time -> saved to `hearings` -> *Exception*: past date warning or missing `hearings:write` returns `403`.
9. **Detecting Scheduling Conflicts**: System runs `/hearings/conflicts` for advocate & courtroom overlap -> surfaces conflicting hearing details before save -> *Exception*: override requires confirmation & audit note.
10. **Uploading Case Documents**: User uploads PDF/DOCX -> MIME/size validated -> stored in private vault with SHA-256 -> *Exception*: `.exe` or >limit rejected (`415`/`413`).
11. **Assigning Tasks**: Lawyer/Case Manager creates task with due date/dependency -> dragged across Kanban columns -> *Exception*: cross-org assignee rejected (`404`).
12. **Recording Case Notes**: Advocate posts internal note (`isClientVisible = false`) -> `CaseEvent` added -> *Exception*: `PARALEGAL` trying to set `isClientVisible = true` gets `403`.
13. **Tracking Deadlines**: Paralegal adds statutory/limitation deadline -> Senior Advocate verifies -> BullMQ schedules reminders -> *Exception*: unverified deadline flagged in UI.
14. **Creating an Intake Submission**: Public/intake staff submits inquiry -> blacklist & duplicate check runs -> *Exception*: blacklisted contact rejected/flagged; rate limit (`429`) on abuse.
15. **Performing Conflict Checks**: Senior Advocate runs conflict check across `clients` & `case_parties` -> records `CLEAR`/`CONFLICT` -> `CLEAR` converts atomically to Client + Case -> *Exception*: `CONFLICT` blocks conversion unless overridden with reason.
16. **Creating Invoices**: Accountant creates itemized INR invoice from `FeeAgreement` & unbilled `Expense`s -> *Exception*: non-billing role gets `403`.
17. **Recording Payments**: Accountant records partial/full payment -> `$transaction` updates `paidAmount` & `status` (`PARTIALLY_PAID`/`PAID`) -> *Exception*: overpayment (`> balance`) returns `422`.
18. **Sending Notifications**: Hearing/deadline/task triggers BullMQ job -> creates in-app `Notification` + optional email per user preferences -> *Exception*: SMTP failure retries with backoff without blocking core API.
19. **Client Accessing the Portal**: `CLIENT_PORTAL_USER` logs in -> views only own linked cases, `isClientVisible` approved docs/notes & own invoices -> *Exception*: accessing internal route or another client's ID returns `403`/`404`.

---

## 5. Business Rules

1. **Tenant Ownership**: Every business record (`Client`, `Case`, `Hearing`, `Document`, `Task`, `Invoice`, `AuditLog`) belongs to exactly one `Organization` (`organizationId`).
2. **Client–Case Cardinality**: One `Client` may have many `Case`s; one `Case` may have multiple `CaseParty` records (Petitioners, Respondents, Opposing Counsel).
3. **Hearing Integrity**: Every `Hearing` belongs to a `Case` and `Court` (plus optional `Courtroom` and assigned `Lawyer`). Recording a hearing outcome with `nextHearingDate` atomically updates `Case.nextHearingDate`.
4. **Private Documents**: Documents must always have an authorized `organizationId` context and are never exposed via unauthenticated public URLs.
5. **Internal Notes Isolation**: `CaseNote.isClientVisible` defaults to `false`; internal notes must never become client-visible automatically.
6. **Auditable Conflicts & Finance**: Every `ConflictCheck` decision and financial `Invoice`/`Payment`/`Refund` mutation preserves full history (no silent overwrite/deletion of financial transactions).
7. **Append-Only Audit**: `AuditLog` records are append-only (`BEFORE UPDATE`/`DELETE` DB triggers + zero mutate endpoints).
8. **Server-Side Access Control**: Organization membership, RBAC permissions, and `CLIENT_PORTAL_USER` scoping are verified server-side on every protected operation.

---

## 6. Non-Functional Requirements (Proposed Targets)

| Category | Measurable Target |
| --- | --- |
| **Performance** | Target `< 300ms` p95 for paginated list/detail REST queries under normal dev/staging load; heavy exports & OCR offloaded to BullMQ. |
| **Availability & Reliability** | Target `99.5%` uptime in production hosting; BullMQ jobs configured with exponential backoff retries (3–5 attempts) and dead-letter logging. |
| **Security & Privacy** | `bcrypt`/`argon2id` (`>=12` rounds), TLS 1.2+ in transit, private encrypted storage at rest, PII masking, zero secrets in logs/repo, DPDP Act 2023 readiness. |
| **Accessibility** | Target WCAG 2.1 AA keyboard navigation, ARIA labels, focus management, and sufficient contrast in both Light and Dark themes. |
| **Scalability & Maintainability** | Stateless Express API horizontally scalable behind load balancer; strict 6-file modular monolith boundaries and TypeScript `strict: true`. |
| **Backup, DR & Retention** | Automated daily PostgreSQL backups (`pg_dump`), quarterly restore verification drills, and configurable per-org document retention (`retentionDays`). |
| **Logging & Monitoring** | Structured JSON logs (Pino) with `requestId` & PII redaction, `/api/v1/health` readiness endpoint, and optional Sentry error monitoring. |

---

## 7. Open Product Decisions (Gate 2 Review)

| # | Decision | Options | Pros / Cons | Recommendation | Dependencies | Approval Needed? |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | **Org-Specific Invoice Numbering** | A) Per-org configurable prefix + sequence (`INV-FY26-0001`) vs. B) Global UUID/serial | A) Matches Indian GST invoicing standards; B) Simpler but unprofessional | **Option A** | `Organization` settings, `Invoice` | Yes (before Phase 9) |
| 2 | **Configurable GST Settings** | A) Org-level GSTIN + default SAC/CGST/SGST/IGST rates vs. B) Flat tax % per line item | A) Accurate Indian tax invoices; B) Easier MVP | **Option A** (with optional GST toggle for unregistered small chambers) | `Organization`, `Invoice` | Yes (before Phase 9) |
| 3 | **Manual Payment Recording Baseline** | A) Manual recording (`UPI`/`NEFT`/`CHEQUE`/`CASH`) first vs. B) Require gateway on day 1 | A) Works 100% locally without merchant KYC; B) Blocks local dev | **Option A** | `Payment` | Confirm |
| 4 | **Optional Payment Gateway** | A) Razorpay/Stripe adapter in Release 2/3 vs. B) Manual only | A) Enables online portal payments later; B) Adds webhook complexity | **Option A (Optional)** | `Webhooks`, `Payment` | Yes (before Phase 10) |
| 5 | **AI Provider Selection** | A) Defer provider choice to Phase 14 vs. B) Lock vendor now | A) Avoids premature lock-in & keeps core focus; B) No benefit now | **Option A (Defer)** | Phase 14 RAG | Confirm |
| 6 | **Client Portal Auth Model** | A) Same `users` table with `CLIENT_PORTAL_USER` org membership vs. B) Separate auth table | A) Unified auth/2FA/session security; B) Duplicate auth code | **Option A** | `Users`, `OrganizationMember`, `Client` | Yes (before Phase 5) |
| 7 | **Subscription & SaaS Billing Scope** | A) Schema-ready `subscriptionTier` field now, billing UI later vs. B) Full Stripe SaaS billing in MVP | A) Keeps MVP focused on legal ops; B) Delays legal MVP | **Option A** | `Organization` | Confirm |
| 8 | **Branch-Level Authorization** | A) Optional `branchId` scoping enforced when org enables branch isolation vs. B) Always strict | A) Supports both single-office & multi-city firms cleanly; B) Rigid for small firms | **Option A** | `OrganizationBranch`, `RBAC` | Yes (before Phase 6) |
| 9 | **External Indian Court Data Integration** | A) Manual entry + configurable adapter interface (only official/permitted APIs later) vs. B) Unofficial scraping | A) Legally compliant & reliable; B) Violates ToS & breaks | **Option A** | `Court`, `Case`, `Hearing` | Confirm |

---

## 8. Success Metrics (Target KPIs Post-Launch)

- **Core Verification**: 100% of `P0` and `P1` requirements pass automated API, RBAC, tenant-isolation, and E2E tests before Release 1 sign-off.
- **Operational Adoption**: Zero missed hearing conflict warnings; `< 5` minutes to onboard a new firm and register a first client and matter.
- **Data Integrity**: `0` cross-tenant data leaks in security test suites; `100%` of sensitive mutations recorded in `AuditLog`.
