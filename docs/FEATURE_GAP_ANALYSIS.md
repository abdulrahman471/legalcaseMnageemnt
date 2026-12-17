# Feature Gap Analysis & Real-World Product Discovery — LEXFLOW

This document identifies capabilities **missing from all three reference repositories** that are essential for an India-first production law firm SaaS platform, separating **Level 1 MVP** essentials from **Level 2–4** operational and enterprise features.

---

## 1. Critical Real-World Gaps Across All Three Reference Repos

| Gap Area | JuridicAI | Clerk | Court Mgmt | Why Real Law Firms Need It |
| --- | --- | --- | --- | --- |
| **Indian Court & Case Workflow** | Brazilian tribunals | Australian VCAT | Generic/minimal (`fir_number`) | Indian courts need Supreme/High/District/Tribunal hierarchy, CNR numbers, court halls, cause-list item numbers, Vakalatnama, limitation tracking |
| **Conflict-of-Interest Screening** | None | Blacklist only | None | Law firms must check new clients, opposing parties, and opposing counsel against existing matters before onboarding |
| **Legal Billing, Retainers & INR Invoicing** | Asset pricing only | Free legal aid (no billing) | None | Law firms bill hourly, fixed-fee, or stage/appearance fees + court expenses, track partial payments, tax/GST fields, and refunds |
| **Document Versioning & Approval Workflow** | Raw evidence links | Flat uploads + templates | None | Associates draft pleadings, partners review/approve, revisions are preserved, and client visibility is controlled |
| **Hearing Conflict & Appearance Tracking** | Publications only | Critical date list | `next_hearing` field only | Prevents double-booking one advocate in two courtrooms at the same time; tracks adjournment reasons & court orders |
| **Client Self-Service Portal** | Internal ops only | Email/SMS only | Dead redirect (`clientcase.php`) | Clients expect secure visibility into authorized milestones, upcoming dates, shared docs, and invoices |
| **Multi-Office / Branch & Department Support** | Flat tenant | Single office | None | Larger firms operate across multiple cities/benches (e.g., Delhi HC, Mumbai HC, District units) |

---

## 2. Detailed Product Discovery Specifications (Additional Features)

### GAP-01: Client Intake & Conflict-of-Interest Screening (`Level 2`)
- **Problem Solved**: Prevents ethical conflicts (representing opposing parties) and duplicate client records before opening a matter.
- **Users**: Intake Staff, Paralegals, Advocates, Firm Owners.
- **Workflow**: Inquiry/intake created -> duplicate email/phone/ID check + party-name/opposing-party cross-search against `clients` and `case_parties` -> `ConflictCheck` record saved (`CLEAR`, `POTENTIAL_CONFLICT`, `CONFLICT_CONFIRMED`) with reviewer decision -> approved intake converts atomically (`$transaction`) into `Client` + `Case` + `CaseParty` + `CaseEvent`.
- **DB / API**: `client_intakes`, `conflict_checks`, `case_parties`; `POST /api/v1/intakes/:id/conflict-check`, `POST /api/v1/intakes/:id/convert`.
- **Security**: Org-scoped queries; intake form rate-limited; conflict decision immutable in `AuditLog`.

### GAP-02: Legal Deadline & Statutory Limitation Tracker (`Level 2`)
- **Problem Solved**: Missed limitation or filing deadlines cause irreparable dismissal of client claims.
- **Users**: Lawyers, Paralegals, Supervisors.
- **Workflow**: Case deadlines (`FILING`, `LIMITATION`, `WRITTEN_STATEMENT`, `APPEAL`, `COMPLIANCE`) carry due date, responsible owner, configurable reminder offsets, and verification status. *Disclaimer*: Configurable reminders assist teams; legal deadline rules require advocate verification.
- **DB / API**: `deadlines`; `GET/POST /api/v1/cases/:caseId/deadlines`, `PATCH /api/v1/deadlines/:id`.

### GAP-03: Document Approval & Version Control (`Level 3`)
- **Problem Solved**: Ensures drafts aren't filed or shared with clients before partner review and preserves full revision history.
- **Users**: Associates (upload draft), Senior Advocates / Partners (review/approve/reject).
- **Workflow**: Document created -> `DocumentVersion` v1 (`DRAFT`) -> submit for review (`IN_REVIEW`) -> partner approves (`APPROVED`) or requests changes (`CHANGES_REQUESTED`) -> v2 uploaded -> approved version optionally shared to Client Portal.
- **DB / API**: `documents`, `document_versions`, `document_access_logs`; `POST /api/v1/documents/:id/versions`, `POST /api/v1/documents/:id/approve`.

### GAP-04: Legal Billing, Fee Agreements & INR Finance (`Level 2`)
- **Problem Solved**: Replaces disconnected Excel billing with matter-linked retainers, hourly/fixed fee agreements, expense recovery, and partial payment reconciliation.
- **Users**: Firm Owners, Accountants, Lawyers (log time/expenses), Clients (view invoices).
- **Workflow**: Optional `FeeAgreement` (Hourly / Fixed / Retainer) -> log `Expense`s -> generate `Invoice` + `InvoiceItem`s (with tax config) -> issue invoice -> record `Payment`s (or `Refund`/adjustment) inside DB transaction updating `paidAmount` & `status` -> generate PDF invoice. *Note*: Does not claim online card/UPI settlement unless a real payment gateway is configured.
- **DB / API**: `fee_agreements`, `invoices`, `invoice_items`, `payments`, `expenses`.

### GAP-05: Restricted Client Portal (`Level 3`)
- **Problem Solved**: Reduces status-update phone calls while protecting internal strategy notes and work product.
- **Users**: `CLIENT_PORTAL` role linked to a specific `Client` record.
- **Workflow**: Client logs in -> sees **only** cases where they are linked, `CaseNote`s with `isClientVisible = true`, `Document`s with `isClientVisible = true`, upcoming hearings, and their invoices/receipts.
- **Security**: Strict `clientId` + `organizationId` row filtering; internal notes, conflict checks, and staff analytics strictly forbidden (`403`).

### GAP-06: Legal Research & Precedent Library (`Level 3/4`)
- **Problem Solved**: Captures reusable legal templates, internal research notes, and matter-specific citation folders without claiming unauthorized access to proprietary databases.
- **Users**: Lawyers, Paralegals.
- **Workflow**: Org-owned `LegalTemplate`s and matter research notes with tags/citations, ready for Phase 14 RAG indexing.

### GAP-07: Multi-Office Management, Retention & Disaster Recovery (`Level 3`)
- **Problem Solved**: Supports firms with multiple branches/offices, scheduled PG backups, and document retention controls.
- **DB / API**: `branches` / `organization_members` branch assignment, retention metadata on `documents`, documented backup/restore runbooks in `infra/`.

---

## 3. MVP vs. Advanced Scope Split

- **Level 1 (Essential Working MVP)**: Auth, Org isolation, RBAC, Clients, Lawyers/Staff, Cases (configurable lifecycle + parties), Courts & Hearings (conflict detection), Private Documents (upload/download/audit), Tasks (Kanban), Real-DB Dashboard.
- **Level 2 (Complete Legal Operations)**: Intake + Conflict Screening, Deadlines/Limitation Tracker, Case Notes & Event Timeline, Fee Agreements + Invoices/Payments/Expenses, Notifications (BullMQ), CSV/PDF Reports, Audit Log Center.
- **Level 3 (Advanced Firm Operations)**: Client Portal, Document Versioning & Approval, Multi-Office Branches, Optional Integrations (SMTP, MS Graph, SharePoint, Slack, Twilio, Webhooks), Retention Policies, Global Search, Research Library.
- **Level 4 (AI Capabilities)**: Document Summarization, OCR pipeline, Org-scoped RAG Search, Hearing Prep Assistant (human-review gated).
