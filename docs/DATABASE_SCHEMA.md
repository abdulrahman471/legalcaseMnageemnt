# Database Schema Design — LEXFLOW

> **Status**: Phase 2/5 Relational Schema Design (Normalized PostgreSQL + Prisma ORM). Exact Prisma schema (`backend/prisma/schema.prisma`) and initial migrations will be generated in **Phase 5**.

---

## 1. Design Principles

1. **Normalized Relational Schema**: Foreign keys, composite indexes, unique constraints, and `createdAt`/`updatedAt` timestamps on all core tables.
2. **Organization Ownership**: Every tenant-owned record includes `organizationId` (with compound indexes like `(organizationId, status)` and `(organizationId, createdAt)`).
3. **Transactions**: Multi-record operations (firm registration + owner membership + default roles; intake conversion -> client + case + event; payment recording -> invoice balance recalculation; hearing outcome -> next hearing date + case event) execute inside `prisma.$transaction(...)`.
4. **Immutable Audit Trail**: `audit_logs` has no update/delete APIs.

---

## 2. Evaluated Entity Inventory (32 Entities)

### Identity, Tenancy & RBAC
- `organizations` — Firm/tenant root, branding, settings, subscription-ready fields.
- `organization_members` — Links `users` <-> `organizations` with `roleId`, status (`ACTIVE`, `INVITED`, `SUSPENDED`), and branch/office metadata.
- `users` — Global identity (email, `passwordHash`, 2FA secret/enabled, `emailVerifiedAt`, `lastLoginAt`).
- `roles` — Organization-scoped or system-template roles (`FIRM_OWNER`, `ADMIN`, `LAWYER`, `STAFF`, `ACCOUNTANT`, `CLIENT_PORTAL`).
- `permissions` — Granular capability keys (e.g., `cases:read`, `cases:write`, `documents:download`, `audit:read`).
- `role_permissions` — Join table linking `roles` <-> `permissions`.

### Clients, Intake & Blacklist
- `clients` — Individual or corporate clients, type, KYC/ID metadata, verification status, soft delete (`deletedAt`).
- `client_contacts` — Secondary contacts/authorized representatives for corporate or individual clients.
- `client_intakes` — Public/internal matter intake submissions, review status, conversion tracking (`convertedClientId`, `convertedCaseId`).
- `contact_blacklist` — Blocked emails/phones/domains per organization to prevent spam or conflicted intake.

### Lawyers, Courts & Cases
- `lawyers` — Advocate profile (`userId`, bar enrollment ID, qualifications, practice areas, availability).
- `courts` — Court directory (name, type: Supreme Court / High Court / District Court / Tribunal, jurisdiction).
- `court_locations` — Physical court complex/bench locations linked to `courts`.
- `cases` — Central matter (`caseRef`, `courtCaseNumber`, `cnrNumber`, title, description, category, status, priority, outcome, `filingDate`, `closedAt`, `deletedAt`).
- `case_parties` — Clients, petitioners, respondents, opposing parties, and opposing counsel linked to `cases` (supports conflict-of-interest checks).
- `case_lawyers` — Join table linking `cases` <-> `lawyers` with assignment role (`LEAD`, `ASSOCIATE`, `ASSISTING`) and assignment timestamps.
- `case_events` — Unified chronological case timeline (status changes, hearings, documents, assignments, notes).
- `case_notes` — Threaded internal or explicitly client-visible notes (`parentNoteId` for threading, `isClientVisible`).

### Hearings, Documents & Tasks
- `hearings` — Scheduled court hearings (`hearingDate`, `courtId`, `courtroom`, `judgeName`, `purpose`, `hearingType`, `outcome`, `adjournmentReason`, `nextHearingDate`, `assignedLawyerId`).
- `documents` — Document metadata (`caseId`, `clientId`, `category`, `title`, `isClientVisible`, `retentionUntil`, `deletedAt`).
- `document_versions` — Versioned file records (`documentId`, `versionNumber`, `storageKey`, `mimeType`, `sizeBytes`, `checksum`, `uploadedById`).
- `tasks` — Case or personal tasks (`title`, `status`, `priority`, `dueDate`, `assigneeId`, `recurrenceRule`, `boardOrder`).
- `task_comments` — Threaded comments and updates on tasks.

### Billing & Finance
- `invoices` — Client/case invoices (`invoiceNumber`, `billingType`: HOURLY/FIXED/RETAINER, `subtotal`, `taxAmount`, `totalAmount`, `paidAmount`, `status`, `dueDate`).
- `invoice_items` — Line items (description, quantity/hours, unit rate, tax rate, amount).
- `payments` — Payment records against `invoices` (`amount`, `method`, `referenceNo`, `paidAt`, `isRefund`, `notes`).
- `expenses` — Billable/non-billable case expenses (court fees, stamp duty, clerkage, travel).

### Notifications, Integrations & Governance
- `notifications` — In-app/email notification records (`userId`, `type`, `title`, `payload`, `readAt`).
- `notification_preferences` — Per-user channel/event preferences.
- `integrations` — Organization-scoped integration configs (SMTP, MS Graph, SharePoint, Slack, Twilio) with encrypted/masked config metadata and connection status.
- `webhook_events` — Inbound/outbound webhook delivery logs, idempotency keys, signature status, retry count.
- `audit_logs` — Immutable actor, `organizationId`, action, resource type/id, `beforeJson`, `afterJson`, IP/user-agent, timestamp.

---

## 3. Conceptual ER Diagram

```mermaid
erDiagram
    Organization ||--o{ OrganizationMember : "has"
    User ||--o{ OrganizationMember : "joins"
    Role ||--o{ OrganizationMember : "assigned"
    Role ||--o{ RolePermission : "grants"
    Permission ||--o{ RolePermission : "mapped"

    Organization ||--o{ Client : "owns"
    Client ||--o{ ClientContact : "has"
    Organization ||--o{ ClientIntake : "receives"
    Organization ||--o{ ContactBlacklist : "blocks"

    User ||--o| Lawyer : "profile"
    Court ||--o{ CourtLocation : "branches"

    Organization ||--o{ Case : "owns"
    Court ||--o{ Case : "hears"
    Case ||--o{ CaseParty : "involves"
    Client ||--o{ CaseParty : "participates"
    Case ||--o{ CaseLawyer : "assigns"
    Lawyer ||--o{ CaseLawyer : "handles"
    Case ||--o{ CaseEvent : "logs"
    Case ||--o{ CaseNote : "annotates"
    Case ||--o{ Hearing : "schedules"
    Case ||--o{ Document : "stores"
    Document ||--o{ DocumentVersion : "versions"
    Case ||--o{ Task : "tracks"
    Task ||--o{ TaskComment : "discusses"

    Case ||--o{ Invoice : "bills"
    Client ||--o{ Invoice : "billed"
    Invoice ||--o{ InvoiceItem : "items"
    Invoice ||--o{ Payment : "payments"
    Case ||--o{ Expense : "incurs"

    Organization ||--o{ Integration : "configures"
    Organization ||--o{ WebhookEvent : "logs"
    Organization ||--o{ AuditLog : "audits"
    User ||--o{ Notification : "receives"
```
