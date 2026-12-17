# Database Schema Design — LEXFLOW (Phase 1 Conceptual Model)

> **Status**: Conceptual Entity-Relationship design. Exact column types, indexes, unique constraints, and `ON DELETE` rules will be finalized in **Phase 2** and implemented in `backend/prisma/schema.prisma` in **Phase 3**.

---

## 1. Core Design Principles

1. **Relational Integrity**: PostgreSQL + Prisma ORM with foreign keys and transactional writes for multi-step operations (e.g., recording a payment and updating invoice balance, or logging a hearing outcome and updating a case's next hearing date).
2. **Tenant Isolation**: Every domain entity includes `organizationId` referencing `Organization.id`.
3. **Soft Deletes & Traceability**: Critical legal entities (`Client`, `Case`, `Document`, `Invoice`) prefer `deletedAt` / status archival over hard deletion to preserve legal audit history.
4. **Chronological Case Timeline**: `CaseEvent` captures a unified timeline across hearings, filings, notes, document uploads, and status changes.

---

## 2. Conceptual Entity-Relationship Diagram

```mermaid
erDiagram
    Organization ||--o{ User : "employs"
    Organization ||--o{ Client : "manages"
    Organization ||--o{ Case : "owns"
    Organization ||--o{ AuditLog : "records"

    User ||--o| LawyerProfile : "has optional"
    User ||--o{ CaseAssignment : "assigned via"
    User ||--o{ Task : "assigned to"
    User ||--o{ Notification : "receives"
    User ||--o{ AuditLog : "acts in"

    Client ||--o{ Case : "files / defends"
    Client ||--o{ Invoice : "billed via"

    Case ||--o{ CaseAssignment : "has lawyers"
    Case ||--o{ Hearing : "schedules"
    Case ||--o{ Document : "attaches"
    Case ||--o{ Task : "tracks"
    Case ||--o{ Invoice : "generates"
    Case ||--o{ CaseEvent : "logs timeline"

    Invoice ||--o{ InvoiceItem : "contains"
    Invoice ||--o{ Payment : "receives"
```

---

## 3. Core Entities Summary

| Entity | Purpose | Key Relationships |
| --- | --- | --- |
| **Organization** | Law firm / tenant root | Has many Users, Clients, Cases, AuditLogs |
| **User** | Authenticated account with role & status | Belongs to Organization; optional LawyerProfile |
| **LawyerProfile** | Advocate-specific metadata (bar council ID, specialization) | 1:1 with User |
| **Client** | Individual or corporate client profile | Belongs to Organization; has many Cases, Invoices |
| **Case** | Central legal matter (CNR, court, stage, status, deadlines) | Belongs to Organization & Client; has Assignments, Hearings, Documents, Tasks, Invoices, Events |
| **CaseAssignment** | Join table linking Cases and Lawyers with assignment role | Belongs to Case & User |
| **Hearing** | Court appearance date, bench/hall, outcome, next date | Belongs to Organization & Case |
| **Document** | File metadata, storage key, category, uploader | Belongs to Organization & Case (optional Hearing) |
| **Task** | Actionable deadline assigned to a firm member | Belongs to Organization, optional Case, Assignee |
| **Invoice / InvoiceItem / Payment** | INR billing, line items, and payment receipts | Belongs to Organization, Client, optional Case |
| **CaseEvent** | Unified chronological case timeline entry | Belongs to Organization & Case |
| **Notification** | In-app alerts for hearings, tasks, and updates | Belongs to Organization & User |
| **AuditLog** | Immutable actor/action/resource/diff log | Belongs to Organization & User |
