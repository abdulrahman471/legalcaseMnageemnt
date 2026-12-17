# Project Overview — LEXFLOW

## 1. Vision & Scope

**LEXFLOW** is a multi-tenant **Enterprise Legal Practice & Case Management SaaS Platform** engineered with an **India-first** legal workflow (Supreme Court, High Courts, District & Sessions Courts, Tribunals, CNR/filing numbers, cause-list references, Vakalatnama, INR billing) while keeping jurisdiction-specific rules configurable for future international expansion.

LEXFLOW serves:
- **Primary Firm Users**: Law firm owners/managing partners, firm administrators, advocates/lawyers, associates, paralegals, office staff, and billing/accounts staff.
- **Client Users**: Clients accessing a restricted self-service portal for authorized updates, shared documents, and invoices.
- **Future Extensibility**: Designed cleanly for external counsel collaboration and court-liaison workflows in later phases.

---

## 2. End-to-End Legal Operations Flow

LEXFLOW unifies the entire matter lifecycle instead of offering isolated CRUD pages:

`Public Inquiry / Client Intake -> Duplicate & Conflict-of-Interest Screening -> Atomic Client & Matter Conversion -> Advocate & Team Assignment -> Court Directory & Hearing Calendar (Conflict Check) -> Document Vault (Versioning & Approval) -> Statutory Deadlines & Kanban Tasks -> Fee Agreements, Expenses & INR Invoicing -> Notifications & Immutable Audit Trail`

---

## 3. Product Delivery Levels

- **Level 1 — Essential Working MVP**: Auth, multi-tenant organizations, RBAC permissions, clients, lawyers/staff, cases (configurable lifecycle), courts & hearings, private documents, tasks/Kanban, real-DB dashboard.
- **Level 2 — Complete Legal Operations**: Client intake, conflict screening, case timelines/notes, deadlines & limitation tracker, fee agreements, invoices/payments/expenses, BullMQ notifications, CSV/PDF reports, audit center.
- **Level 3 — Advanced Firm Operations**: Multi-office branches, workflow/approval templates, client portal, document versioning & partner approval, global search, legal research library, optional integrations (SMTP, MS Graph, SharePoint, Slack, Twilio, Webhooks).
- **Level 4 — AI Capabilities**: Document summarization, OCR pipeline, org-scoped RAG search, drafting assistance, hearing prep assistant (all gated by mandatory human legal review).
