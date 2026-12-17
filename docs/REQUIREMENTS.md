# Requirements Specification — LEXFLOW (Phase 1 Baseline)

> **Note**: Detailed wireframes, edge-case rules, and final acceptance criteria will be expanded in **Phase 2 — Requirements and UI planning**.

## 1. Functional Requirements by Module

### 01. Dashboard
- Display summary metrics scoped to the active organization (and user permissions): total cases, active cases, upcoming hearings (today / next 7 days), pending tasks, and billing summary (invoiced vs. collected vs. overdue).
- Display chronological recent activity across cases, hearings, documents, and invoices.

### 02. Client Management
- Create, view, search, filter, and archive client profiles (Individual or Corporate/Organization client).
- Store contact details, address, primary point of contact, and optional PAN/GSTIN metadata (synthetic only in dev).
- View all linked cases, documents, and invoices from a client's profile.

### 03. Case Management
- Register cases with title, internal reference code, CNR/filing number, court level/name, bench/court hall, case category (Civil, Criminal, Writ, Commercial, Family, Arbitration, Tribunal, etc.), priority, stage, status, and filing/limitation dates.
- Link one primary client (and optional co-clients/parties), opposing party details, and one or more assigned lawyers.
- Maintain a chronological **Case Timeline** (`CaseEvent`) combining manual case notes, status transitions, hearings, documents, and billing milestones.
- Support pagination, multi-criteria filtering (status, court, category, assigned lawyer, priority), and keyword search.

### 04. Lawyer & Staff Management
- Manage firm member profiles (Managing Partner, Senior Advocate, Associate Lawyer, Paralegal/Clerk, Billing/Admin Staff).
- Track advocate bar council enrolment ID (optional metadata), specialization, active case count, and upcoming hearing workload.
- Assign or unassign lawyers to cases with role designation (Lead Counsel, Assisting Counsel).

### 05. Hearing Management
- Schedule hearings linked to a case (hearing date/time, court hall, judge/coram, purpose/stage, item/cause-list number).
- Record hearing outcomes, court directions, and **next hearing date** in a single workflow so case timelines stay current.
- Filter upcoming hearings by date range, court, or assigned lawyer.

### 06. Document Management
- Upload documents linked to a case (and optionally a client or hearing).
- Categorize documents (Pleading, Vakalatnama, Court Order, Evidence, Correspondence, Invoice/Receipt).
- Support metadata search, secure preview/download via authorized backend endpoints, and soft-delete/archival with audit trail.

### 07. Billing & Payments
- Create itemized invoices (professional fees, appearance fees, drafting fees, reimbursable court/filing expenses) in INR.
- Track invoice statuses (`DRAFT`, `ISSUED`, `PARTIALLY_PAID`, `PAID`, `OVERDUE`, `VOID`).
- Record partial or full payments with payment mode, reference number, and date; compute outstanding balances accurately.

### 08. Tasks & Notifications
- Create tasks linked to a case or hearing, assign to a firm member, set priority and due date, and track status (`TODO`, `IN_PROGRESS`, `BLOCKED`, `DONE`).
- Generate notifications for upcoming hearings, task assignments, overdue tasks, and case updates.

### 09. Security & Audit
- Authenticate users securely and isolate all tenant data by `organizationId`.
- Enforce Role-Based Access Control (RBAC) across every route and resource action.
- Record immutable audit log entries for sensitive mutations (login, role change, case creation/status update, document download/delete, invoice/payment actions).

---

## 2. Non-Functional Requirements

- **Data Integrity**: Relational constraints and transactions in PostgreSQL via Prisma ORM.
- **Validation**: Strict schema validation with Zod on all API inputs.
- **Auditability**: Every critical entity carries `createdAt`, `updatedAt`, and actor references; audit logs preserve who changed what and when.
- **Extensibility**: Clean `organizationId` multi-tenancy and extensible role definitions to support external counsel or court administration portals in future phases.
- **Testability**: Modular backend services and React features tested with Vitest and Playwright in Phase 7.
