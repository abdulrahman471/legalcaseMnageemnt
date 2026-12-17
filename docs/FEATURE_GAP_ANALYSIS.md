# Feature Gap Analysis & Real-World Product Discovery — LEXFLOW

This document identifies capabilities **missing or incomplete across all three reference repositories** (`JuridicAI`, `AnikaLegal Clerk`, `Court Case Management`) that are essential for an India-first multi-tenant law firm SaaS platform. Existing `GAP-01`–`GAP-07` identifiers are preserved; `GAP-08`–`GAP-11` are added without renumbering.

---

## 1. Cross-Repository Gap Overview

| Gap ID | Feature Name | JuridicAI | AnikaLegal Clerk | Court Case Mgmt | Release & Priority |
| --- | --- | --- | --- | --- | --- |
| `GAP-01` | Client Intake & Conflict-of-Interest Screening | None | Blacklist only | Write-only contact form | Release 2 (**P2**) |
| `GAP-02` | Legal Deadlines & Statutory Limitation Tracker | Publications only | Basic `IssueDate` | None | Release 2 (**P1**) |
| `GAP-03` | Document Approval Workflow | None | None | None | Release 3 (**P3**) |
| `GAP-04` | Legal Billing, Fee Agreements & INR Invoicing | Asset pricing only | None (free legal aid) | None | Release 2 (**P2**) |
| `GAP-05` | Restricted Client Portal | Internal ops only | Email/SMS only | Stub redirect (`clientcase.php`) | Release 3 (**P3**) |
| `GAP-06` | Legal Research & Knowledge Library | None | Doc templates only | None | Release 3 (**P3**) |
| `GAP-07` | Multi-Office / Branch Operations & Disaster Recovery | Flat tenant + retention | Single office + infra backup | None | Release 3 (**P3**) |
| `GAP-08` | Indian Court Hierarchy & Jurisdiction Workflows | Brazilian tribunals | Australian VCAT | Minimal (`fir_number`) | Release 1 (**P1**) |
| `GAP-09` | Hearing Conflict Detection & Courtroom Scheduling | None | Critical date list only | `next_hearing` field only | Release 1 (**P1**) |
| `GAP-10` | Document Versioning & Retention History | Raw source records | Flat uploads | None (roadmap) | Release 3 (**P3**) |
| `GAP-11` | Case Parties & Opposing Counsel Modeling | Debtors only | `Person` links | None | Release 1 (**P0**) |

---

## 2. Detailed 12-Point Gap Specifications

### `GAP-01`: Client Intake & Conflict-of-Interest Screening
1. **Gap ID**: `GAP-01`
2. **Feature Name**: Client Intake & Conflict-of-Interest Screening
3. **Reference Repository Coverage**: Partial in AnikaLegal Clerk (`Submission`, `blacklist`); write-only contact form in Court Mgmt (`contact_messages`); none in JuridicAI.
4. **Existing Implementation Evidence**: `clerk/app/core/models/submission.py`, `clerk/app/blacklist/`, `court-case-management/PHP/contact.php`.
5. **What Is Missing**: Cross-searching prospective clients, opposing parties, and opposing counsel against existing `clients` and `case_parties` with a formal auditable conflict-review decision before matter acceptance.
6. **Why Law Firms Need It**: Representing adverse parties violates Bar Council of India ethics rules and causes disqualification or malpractice liability.
7. **Target Users**: Receptionist/Intake Staff, Paralegals, Senior Advocates, Organization Owners/Admins.
8. **Proposed Solution**: Org-scoped intake queue + blacklist check + automated party/opposing-party conflict search -> `ConflictCheck` record -> atomic `$transaction` conversion into `Client` + `Case` + `CaseParty`.
9. **User Workflow**: Intake submitted -> duplicate & blacklist check -> run conflict search -> Senior Advocate records `CLEAR` / `POTENTIAL_CONFLICT` / `CONFIRMED` -> approved intake converts to Client & Case.
10. **Priority**: **P2** (Release 2).
11. **Dependencies**: `Clients`, `CaseParty` (`GAP-11`), `AuditLog`, `Organizations`.
12. **Acceptance Criteria**: Conflict search returns matching clients/case parties within the same `organizationId` only; decision is recorded in `AuditLog`; conversion creates Client, Case, and CaseParty atomically or rolls back cleanly on error.

---

### `GAP-02`: Legal Deadlines & Statutory Limitation Tracker
1. **Gap ID**: `GAP-02`
2. **Feature Name**: Legal Deadlines & Statutory Limitation Tracker
3. **Reference Repository Coverage**: Partial in Clerk (`IssueDate` types `FILING_DEADLINE`, `LIMITATION`); none in JuridicAI or Court Mgmt.
4. **Existing Implementation Evidence**: `clerk/app/core/models/issue_date.py`.
5. **What Is Missing**: India-first deadline categories (`FILING`, `LIMITATION`, `APPEAL`, `WRITTEN_STATEMENT`, `COMPLIANCE`), advocate verification flag, configurable reminder offsets, and overdue escalation without fabricating statutory rules.
6. **Why Law Firms Need It**: Missing limitation or written-statement deadlines results in dismissal of suits or loss of appeal rights.
7. **Target Users**: Advocates, Associates, Paralegals, Case Managers.
8. **Proposed Solution**: Dedicated `Deadline` module linked to `Case` with owner assignment, `verifiedByAdvocate` flag, configurable reminders, and overdue dashboard alerts.
9. **User Workflow**: Advocate/Paralegal creates deadline on case -> sets due date & reminder offsets -> Senior Advocate verifies statutory accuracy -> BullMQ schedules reminders -> marked `COMPLETED` with timestamp.
10. **Priority**: **P1** (Release 2 — scheduled in Release 2 alongside BullMQ notifications, with basic case due dates available via Tasks in Release 1).
11. **Dependencies**: `Cases`, `Users`, `Notifications` (BullMQ).
12. **Acceptance Criteria**: Deadlines filterable by overdue/upcoming/unverified; reminders trigger at configured offsets; legal disclaimer displayed noting advocate verification is required.

---

### `GAP-03`: Document Approval Workflow
1. **Gap ID**: `GAP-03`
2. **Feature Name**: Document Approval Workflow
3. **Reference Repository Coverage**: None in any of the three reference repositories.
4. **Existing Implementation Evidence**: None.
5. **What Is Missing**: Multi-step draft -> review -> partner approval -> client-visibility gate before legal pleadings or client communications are finalized.
6. **Why Law Firms Need It**: Associates and paralegals draft petitions/notices that must be reviewed by a Senior Advocate before court filing or client sharing.
7. **Target Users**: Associates, Paralegals (submitters), Senior Advocates, Organization Owners (approvers).
8. **Proposed Solution**: `approvalStatus` state machine (`DRAFT` -> `IN_REVIEW` -> `APPROVED` / `CHANGES_REQUESTED`) on documents/versions with reviewer notes and `AuditLog` entries.
9. **User Workflow**: Associate uploads draft -> submits for review -> Senior Advocate reviews & approves or requests changes -> approved document eligible for filing/Client Portal sharing.
10. **Priority**: **P3** (Release 3).
11. **Dependencies**: `Documents`, `DocumentVersion` (`GAP-10`), `RBAC` (`documents:approve`), `AuditLog`.
12. **Acceptance Criteria**: Non-approvers receive `403` on `/approve`; unapproved documents cannot be marked `isClientVisible = true` when approval policy is enabled; every state change is audited.

---

### `GAP-04`: Legal Billing, Fee Agreements & INR Invoicing
1. **Gap ID**: `GAP-04`
2. **Feature Name**: Legal Billing, Fee Agreements & INR Invoicing
3. **Reference Repository Coverage**: None for law firm client billing (JuridicAI models precatório asset pricing; Clerk is free legal aid; Court Mgmt has no billing).
4. **Existing Implementation Evidence**: None.
5. **What Is Missing**: Fee agreements (fixed, hourly, retainer), reimbursable court/clerkage expenses, org-specific invoice numbering, configurable GST fields, partial payments, refunds, and PDF invoice generation.
6. **Why Law Firms Need It**: Firms need accurate matter-linked INR billing, outstanding balance tracking, and tax-compliant invoices.
7. **Target Users**: Organization Owners, Accountants, Advocates (log expenses), Clients (view invoices).
8. **Proposed Solution**: Transactional billing module (`FeeAgreement`, `Expense`, `Invoice`, `InvoiceItem`, `Payment`) with manual payment recording as baseline and optional payment gateway adapter later.
9. **User Workflow**: Create FeeAgreement -> log billable expenses/fees -> generate itemized INR Invoice -> issue invoice -> record partial/full Payments or Refunds -> system recalculates `paidAmount` & `status` atomically.
10. **Priority**: **P2** (Release 2).
11. **Dependencies**: `Clients`, `Cases`, `Organizations`, `AuditLog`, PDF generator.
12. **Acceptance Criteria**: `totalAmount = subtotal + taxAmount`; overpayment rejected (`422`); payment updates invoice status (`PARTIALLY_PAID`/`PAID`) inside `$transaction`; negative/unauthorized billing calls return `403`/`422`.

---

### `GAP-05`: Restricted Client Portal
1. **Gap ID**: `GAP-05`
2. **Feature Name**: Restricted Client Portal
3. **Reference Repository Coverage**: Stub redirects only in Court Mgmt (`clientlogin.php`, `clientcase.php`); none in JuridicAI or Clerk.
4. **Existing Implementation Evidence**: `court-case-management/PHP/clientlogin.php`, `clientcase.php`.
5. **What Is Missing**: Authenticated `CLIENT_PORTAL` experience exposing only linked cases, upcoming hearings, `isClientVisible` notes/documents, and client's own invoices.
6. **Why Law Firms Need It**: Improves client transparency while strictly isolating internal legal strategy, staff notes, and other clients' records.
7. **Target Users**: Client, Client Portal User, Advocates (control visibility).
8. **Proposed Solution**: Dedicated `/portal/*` routes + backend server-side `clientId` + `isClientVisible = true` enforcement on all portal queries.
9. **User Workflow**: Client receives portal invite -> logs in -> views own case stage, upcoming hearing dates, shared documents, and invoices -> downloads authorized files.
10. **Priority**: **P3** (Release 3).
11. **Dependencies**: `Auth`, `Clients`, `Cases`, `Documents`, `Notes`, `Billing`.
12. **Acceptance Criteria**: Client Portal user receives `403` on internal endpoints (`/audit-logs`, `/intakes`, `/users`) and `404` on unlinked cases/documents; non-client-visible notes/docs are never returned.

---

### `GAP-06`: Legal Research & Knowledge Library
1. **Gap ID**: `GAP-06`
2. **Feature Name**: Legal Research & Knowledge Library
3. **Reference Repository Coverage**: Basic document templates in Clerk (`DocumentTemplate`); none in JuridicAI or Court Mgmt.
4. **Existing Implementation Evidence**: `clerk/app/core/models/document_template.py`.
5. **What Is Missing**: Org-owned precedent notes, citation metadata, matter-linked research folders, and reusable drafting templates (without unauthorized proprietary DB scraping).
6. **Why Law Firms Need It**: Retains institutional legal knowledge across associates and prepares structured corpora for Phase 14 RAG search.
7. **Target Users**: Senior Advocates, Advocates, Associates, Paralegals.
8. **Proposed Solution**: Org-scoped `LegalTemplate` & `ResearchNote` module with tags, court/category metadata, and case linking.
9. **User Workflow**: Lawyer saves precedent summary/citation or drafting template -> tags by court/matter category -> links to active cases -> searchable across the firm.
10. **Priority**: **P3** (Release 3).
11. **Dependencies**: `Organizations`, `Cases`, `Documents`, `Search`.
12. **Acceptance Criteria**: Templates/research notes scoped by `organizationId`, searchable by keyword/tag, and linkable to cases without exposing external proprietary databases.

---

### `GAP-07`: Multi-Office / Branch Operations & Disaster Recovery
1. **Gap ID**: `GAP-07`
2. **Feature Name**: Multi-Office / Branch Operations & Disaster Recovery
3. **Reference Repository Coverage**: Backup/restore infra exists in Clerk (`infra/tofu/backup/`); flat single-office in all three repos.
4. **Existing Implementation Evidence**: `clerk/infra/tofu/backup/`, `juridicai/database/migrations/0010_create_tenants_table.ts`.
5. **What Is Missing**: Multi-branch firm structure (`OrganizationBranch`), optional branch-scoped membership/filtering, automated PostgreSQL backup scripts, and documented restore verification drills.
6. **Why Law Firms Need It**: Indian law firms frequently operate across multiple cities/benches (e.g., Delhi, Mumbai, Bengaluru) and require verified disaster recovery for client records.
7. **Target Users**: Super Admin, Organization Owner, Organization Admin, Office/Branch Manager.
8. **Proposed Solution**: `OrganizationBranch` entity + optional `branchId` on `OrganizationMember` and `Case` + `infra/` backup/restore scripts & runbook.
9. **User Workflow**: Owner creates branches -> assigns members/cases to branches -> Branch Manager views branch operations; Ops runs scheduled `pg_dump` + restore verification.
10. **Priority**: **P3** (Release 3).
11. **Dependencies**: `Organizations`, `Users`, `Cases`, `Infra`.
12. **Acceptance Criteria**: Cases/members can be filtered by branch; backup script creates restorable PostgreSQL dump and passes restore test in staging/CI.

---

### `GAP-08`: Indian Court Hierarchy & Jurisdiction Workflows
1. **Gap ID**: `GAP-08`
2. **Feature Name**: Indian Court Hierarchy & Jurisdiction Workflows
3. **Reference Repository Coverage**: Brazilian courts in JuridicAI; Australian VCAT in Clerk; single `fir_number` string in Court Mgmt.
4. **Existing Implementation Evidence**: `court-case-management/schema.sql`, `juridicai/app/modules/reference/`.
5. **What Is Missing**: Structured directory for Supreme Court, High Courts, District & Subordinate Courts, and Tribunals (NCLT, DRT, ITAT, Consumer, Arbitration), court complexes, benches, courtrooms, CNR numbers, and Vakalatnama tracking.
6. **Why Law Firms Need It**: Accurate forum, bench, courtroom, and CNR tracking is mandatory for daily Indian litigation practice.
7. **Target Users**: Advocates, Associates, Paralegals, Case Managers.
8. **Proposed Solution**: `Court`, `CourtLocation` (complex/bench), `Courtroom`, and `Judge` directory + India-first `Case` fields (`cnrNumber`, `filingNumber`, `filingDate`, `caseCategory`) via manual entry and configurable adapter interfaces.
9. **User Workflow**: Select/create Court & Bench -> register Case with category (Civil/Criminal/Family/Consumer/Corporate/Arbitration), filing/CNR number -> upload Vakalatnama.
10. **Priority**: **P1** (Release 1 — `Cases` P0 + `Courts` P1).
11. **Dependencies**: `Organizations`, `Cases`.
12. **Acceptance Criteria**: Courts filterable by type/state/jurisdiction; Cases validate optional 16-char CNR format without blocking manual non-CNR tribunal matters.

---

### `GAP-09`: Hearing Conflict Detection & Courtroom Scheduling
1. **Gap ID**: `GAP-09`
2. **Feature Name**: Hearing Conflict Detection & Courtroom Scheduling
3. **Reference Repository Coverage**: `hearings` table is unused in Court Mgmt; Clerk tracks `IssueDate` without conflict checks.
4. **Existing Implementation Evidence**: `court-case-management/schema.sql` lines 57–67; `clerk/app/core/models/issue_date.py`.
5. **What Is Missing**: Full hearing lifecycle (schedule, cause-list item no., outcome, adjournment reason, court orders, next hearing sync) plus **advocate and courtroom overlap detection** across daily/weekly/monthly calendars.
6. **Why Law Firms Need It**: Prevents double-booking an advocate in two distant courtrooms at the same time.
7. **Target Users**: Advocates, Paralegals, Case Managers.
8. **Proposed Solution**: `Hearing` + `HearingOutcome` entities + conflict-check query (`GET /api/v1/hearings/conflicts`) comparing overlapping `hearingDate`/time windows for `assignedLawyerId` and `courtroomId`.
9. **User Workflow**: User selects case, date/time, advocate, courtroom -> system checks overlaps and warns/blocks on conflict -> saves hearing -> after court, records outcome, adjournment reason & next hearing date (atomically updating `Case.nextHearingDate`).
10. **Priority**: **P1** (Release 1).
11. **Dependencies**: `Cases`, `Courts`, `Lawyers`.
12. **Acceptance Criteria**: Overlapping advocate/courtroom slots return structured conflict warnings; recording outcome with `nextHearingDate` updates `Case` & appends `CaseEvent` inside `$transaction`.

---

### `GAP-10`: Document Versioning & Retention History
1. **Gap ID**: `GAP-10`
2. **Feature Name**: Document Versioning & Retention History
3. **Reference Repository Coverage**: Flat file uploads in Clerk (`Upload`); source-record snapshots in JuridicAI; unimplemented roadmap in Court Mgmt.
4. **Existing Implementation Evidence**: `clerk/app/core/models/upload.py`.
5. **What Is Missing**: Immutable `DocumentVersion` records (v1, v2, ...), SHA-256 checksums, version comparison metadata, restore-previous-version action, and retention metadata.
6. **Why Law Firms Need It**: Legal pleadings undergo multiple revisions; overwriting files destroys prior filing history.
7. **Target Users**: Advocates, Associates, Paralegals, Organization Admins.
8. **Proposed Solution**: `Document` (logical file) + `DocumentVersion` (immutable binary revision) stored in private object/disk storage.
9. **User Workflow**: Upload initial document (v1) -> upload revised draft (v2) -> view version history -> restore prior version as new latest version or download specific version.
10. **Priority**: **P3** (Release 3 for full versioning/restore; Release 1 stores v1 cleanly via `Document` + `DocumentVersion`).
11. **Dependencies**: `Documents`, `Storage`, `AuditLog`.
12. **Acceptance Criteria**: Uploading new version increments `versionNumber` monotonically without overwriting v1 storage object; every version download logs `DocumentAccessLog`.

---

### `GAP-11`: Case Parties & Opposing Counsel Modeling
1. **Gap ID**: `GAP-11`
2. **Feature Name**: Case Parties & Opposing Counsel Modeling
3. **Reference Repository Coverage**: Separate `debtors` in JuridicAI; `landlord`/`agent` on `Tenancy` in Clerk; none in Court Mgmt.
4. **Existing Implementation Evidence**: `juridicai/app/modules/debtors/`, `clerk/app/core/models/tenancy.py`.
5. **What Is Missing**: Normalized `CaseParty` entity supporting Petitioners, Appellants, Respondents, Opposing Parties, Opposing Counsel, and Authorized Representatives per case.
6. **Why Law Firms Need It**: Essential for court cause-lists, Vakalatnama/pleading headers, and conflict-of-interest screening.
7. **Target Users**: Advocates, Associates, Paralegals, Intake Staff.
8. **Proposed Solution**: `CaseParty` table linked to `Case` (and optionally `Client`) with `partyRole`, `name`, `counselName`, `contactInfo`.
9. **User Workflow**: Create case -> add Petitioners, Respondents, Opposing Counsel -> searchable in conflict screening (`GAP-01`).
10. **Priority**: **P0** (Release 1).
11. **Dependencies**: `Cases`, `Clients`, `Organizations`.
12. **Acceptance Criteria**: Case supports multiple parties across roles; `CaseParty.name` is indexed and included in conflict-check queries.
