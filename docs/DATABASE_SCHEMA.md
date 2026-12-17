# Database Schema Design — LEXFLOW

> **Status**: Normalized Relational Architecture Blueprint (PostgreSQL 17 + Prisma ORM). No production migrations are generated during this audit phase.

---

## 1. Multi-Tenant & Integrity Rules

1. **Primary Keys**: UUID (`@id @default(uuid())`) across all entities to prevent sequential ID enumeration across tenants.
2. **Organization Ownership**: Every tenant-owned table has `organizationId` (FK -> `organizations.id`) and leading composite indexes `(organizationId, ...)` for fast tenant-scoped queries.
3. **Soft Deletion**: Legal entities (`organizations`, `clients`, `cases`, `documents`, `invoices`) include `deletedAt DateTime?` so litigation history and audit references remain intact.
4. **Transactions**: Multi-table workflows (`registerFirm`, `convertIntakeToCase`, `recordHearingOutcome`, `recordPayment`, `approveDocumentVersion`) execute inside `prisma.$transaction`.

---

## 2. Complete Entity Specification (42 Entities)

| Entity | PK | Foreign Keys | Key Columns | Unique Constraints & Key Indexes | Org Scope & Soft Delete |
| --- | --- | --- | --- | --- | --- |
| `organizations` | `id` | — | `name`, `slug`, `brandingJson`, `jurisdictionDefault`, `subscriptionTier`, `retentionDays`, `isActive` | Unique(`slug`); Index(`isActive`) | Root tenant; `deletedAt` |
| `organization_branches` | `id` | `organizationId` | `name`, `code`, `city`, `state`, `address`, `isPrimary` | Unique(`organizationId`, `code`) | Org-owned; `deletedAt` |
| `users` | `id` | — | `email`, `passwordHash`, `fullName`, `phone`, `emailVerifiedAt`, `twoFactorEnabled`, `twoFactorSecretEnc`, `lastLoginAt`, `isSuspended` | Unique(`email`) | Global identity; `deletedAt` |
| `user_sessions` | `id` | `userId`, `organizationId?` | `refreshTokenHash`, `ipAddress`, `userAgent`, `expiresAt`, `revokedAt` | Unique(`refreshTokenHash`); Index(`userId`, `revokedAt`) | Auth session; hard expire/revoke |
| `login_history` | `id` | `userId`, `organizationId?` | `status` (`SUCCESS`/`FAILED`), `ipAddress`, `userAgent`, `failureReason`, `createdAt` | Index(`userId`, `createdAt`) | Append-only |
| `roles` | `id` | `organizationId` | `key`, `name`, `description`, `isSystem` | Unique(`organizationId`, `key`) | Org-owned |
| `permissions` | `id` | — | `key` (e.g. `cases:write`), `module`, `description` | Unique(`key`) | Global catalog |
| `role_permissions` | `id` | `roleId`, `permissionId` | `createdAt` | Unique(`roleId`, `permissionId`) | Join table |
| `organization_members` | `id` | `organizationId`, `userId`, `roleId`, `branchId?` | `status` (`INVITED`/`ACTIVE`/`SUSPENDED`), `inviteTokenHash`, `inviteExpiresAt`, `joinedAt` | Unique(`organizationId`, `userId`); Index(`organizationId`, `status`) | Org-owned |
| `lawyers` | `id` | `organizationId`, `userId` | `barEnrollmentNo`, `barCouncilState`, `qualifications`, `practiceAreas[]`, `availabilityStatus`, `maxActiveCases` | Unique(`organizationId`, `userId`); Unique(`organizationId`, `barEnrollmentNo`) | Org-owned; `deletedAt` |
| `staff_profiles` | `id` | `organizationId`, `userId` | `designation`, `department`, `reportingToUserId` | Unique(`organizationId`, `userId`) | Org-owned; `deletedAt` |
| `clients` | `id` | `organizationId`, `portalUserId?` | `clientType` (`INDIVIDUAL`/`CORPORATE`), `name`, `email`, `phone`, `panMasked`, `gstin`, `verificationStatus`, `consentRecordedAt`, `status` | Index(`organizationId`, `name`); Index(`organizationId`, `status`) | Org-owned; `deletedAt` |
| `client_contacts` | `id` | `organizationId`, `clientId` | `name`, `designation`, `email`, `phone`, `isPrimary` | Index(`organizationId`, `clientId`) | Org-owned |
| `client_intakes` | `id` | `organizationId`, `assignedToId?`, `convertedClientId?`, `convertedCaseId?` | `source` (`PUBLIC_FORM`/`INTERNAL`/`WEBHOOK`), `applicantName`, `email`, `phone`, `matterSummary`, `opposingPartyName`, `payloadJson`, `status` | Index(`organizationId`, `status`, `createdAt`) | Org-owned |
| `contact_blacklist` | `id` | `organizationId`, `createdById` | `email`, `phone`, `reason`, `isActive` | Index(`organizationId`, `email`); Index(`organizationId`, `phone`) | Org-owned |
| `conflict_checks` | `id` | `organizationId`, `intakeId?`, `caseId?`, `checkedById`, `decidedById?` | `queryName`, `matchedEntitiesJson`, `result` (`CLEAR`/`POTENTIAL_CONFLICT`/`CONFIRMED`), `decisionNotes`, `decidedAt` | Index(`organizationId`, `result`) | Org-owned; immutable record |
| `courts` | `id` | `organizationId?` | `name`, `courtType` (`SUPREME`/`HIGH`/`DISTRICT`/`TRIBUNAL`/`ARBITRATION`), `jurisdiction`, `state`, `isGlobal` | Index(`organizationId`, `courtType`) | Global or Org-owned |
| `court_locations` | `id` | `courtId` | `benchName`, `city`, `address`, `courtComplex` | Index(`courtId`) | Linked to Court |
| `judges` | `id` | `organizationId`, `courtId?` | `name`, `designation`, `coramNotes` | Index(`organizationId`, `courtId`) | Org-owned |
| `cases` | `id` | `organizationId`, `branchId?`, `primaryClientId`, `courtId?`, `courtLocationId?`, `parentCaseId?` | `caseRef`, `courtCaseNumber`, `cnrNumber`, `title`, `description`, `category`, `caseType`, `jurisdiction`, `lifecycleConfigKey`, `stage`, `status`, `priority`, `outcome`, `filingDate`, `nextHearingDate`, `closedAt` | Unique(`organizationId`, `caseRef`); Index(`organizationId`, `status`, `priority`); Index(`organizationId`, `cnrNumber`) | Org-owned; `deletedAt` |
| `case_parties` | `id` | `organizationId`, `caseId`, `clientId?` | `partyRole` (`PETITIONER`/`RESPONDENT`/`APPELLANT`/`OPPOSING_PARTY`/`OPPOSING_COUNSEL`), `name`, `contactInfo`, `counselName` | Index(`organizationId`, `caseId`); Index(`organizationId`, `name`) | Org-owned |
| `case_lawyers` | `id` | `organizationId`, `caseId`, `lawyerId` | `assignmentRole` (`LEAD`/`ASSOCIATE`/`ASSISTING`), `assignedAt`, `unassignedAt` | Index(`organizationId`, `caseId`, `lawyerId`) | Org-owned |
| `case_events` | `id` | `organizationId`, `caseId`, `actorId?` | `eventType`, `title`, `metadataJson`, `occurredAt` | Index(`organizationId`, `caseId`, `occurredAt`) | Org-owned; append-only |
| `case_notes` | `id` | `organizationId`, `caseId`, `authorId`, `parentNoteId?` | `body`, `isClientVisible`, `mentionsJson` | Index(`organizationId`, `caseId`, `createdAt`) | Org-owned; `deletedAt` |
| `hearings` | `id` | `organizationId`, `caseId`, `courtId?`, `courtLocationId?`, `judgeId?`, `assignedLawyerId?` | `hearingDate`, `hearingType`, `purpose`, `courtroom`, `causeListItemNo`, `status`, `rescheduledFromId?` | Index(`organizationId`, `hearingDate`); Index(`organizationId`, `assignedLawyerId`, `hearingDate`) | Org-owned; `deletedAt` |
| `hearing_outcomes` | `id` | `organizationId`, `hearingId`, `recordedById` | `outcomeSummary`, `adjournmentReason`, `orderSummary`, `nextHearingDate`, `appearanceMarked` | Unique(`hearingId`) | Org-owned |
| `deadlines` | `id` | `organizationId`, `caseId`, `assignedToId` | `title`, `deadlineType` (`FILING`/`LIMITATION`/`APPEAL`/`COMPLIANCE`), `dueDate`, `status`, `verifiedByAdvocate`, `reminderOffsetsJson` | Index(`organizationId`, `dueDate`, `status`) | Org-owned |
| `documents` | `id` | `organizationId`, `caseId?`, `clientId?`, `hearingId?`, `uploadedById` | `title`, `category`, `approvalStatus` (`DRAFT`/`IN_REVIEW`/`APPROVED`/`REJECTED`), `isClientVisible`, `retentionUntil`, `currentVersion` | Index(`organizationId`, `caseId`, `category`) | Org-owned; `deletedAt` |
| `document_versions` | `id` | `organizationId`, `documentId`, `uploadedById`, `approvedById?` | `versionNumber`, `storageProvider`, `storageKey`, `originalFilename`, `mimeType`, `sizeBytes`, `sha256Checksum`, `ocrStatus`, `extractedText` | Unique(`documentId`, `versionNumber`) | Org-owned |
| `document_access_logs` | `id` | `organizationId`, `documentId`, `userId` | `action` (`PREVIEW`/`DOWNLOAD`), `ipAddress`, `createdAt` | Index(`organizationId`, `documentId`, `createdAt`) | Append-only |
| `workflow_templates` | `id` | `organizationId` | `name`, `caseCategory`, `stepsJson`, `isActive` | Unique(`organizationId`, `name`) | Org-owned |
| `tasks` | `id` | `organizationId`, `caseId?`, `assigneeId?`, `createdById`, `dependsOnTaskId?`, `workflowTemplateId?` | `title`, `description`, `status` (`TODO`/`IN_PROGRESS`/`IN_REVIEW`/`DONE`), `priority`, `dueDate`, `recurrenceRule`, `boardOrder` | Index(`organizationId`, `status`, `dueDate`); Index(`organizationId`, `assigneeId`) | Org-owned; `deletedAt` |
| `task_comments` | `id` | `organizationId`, `taskId`, `authorId` | `body` | Index(`organizationId`, `taskId`, `createdAt`) | Org-owned |
| `fee_agreements` | `id` | `organizationId`, `clientId`, `caseId?` | `billingModel` (`HOURLY`/`FIXED`/`RETAINER`), `retainerAmount`, `hourlyRate`, `currency` (`INR`), `termsSummary`, `isActive` | Index(`organizationId`, `clientId`) | Org-owned |
| `invoices` | `id` | `organizationId`, `clientId`, `caseId?`, `feeAgreementId?`, `approvedById?` | `invoiceNumber`, `issueDate`, `dueDate`, `subtotal`, `taxConfigJson`, `taxAmount`, `totalAmount`, `paidAmount`, `status` (`DRAFT`/`ISSUED`/`PARTIALLY_PAID`/`PAID`/`OVERDUE`/`VOID`) | Unique(`organizationId`, `invoiceNumber`); Index(`organizationId`, `status`, `dueDate`) | Org-owned; `deletedAt` |
| `invoice_items` | `id` | `invoiceId`, `expenseId?` | `description`, `itemType` (`FEE`/`EXPENSE`/`TAX`), `quantity`, `unitPrice`, `amount` | Index(`invoiceId`) | Child of Invoice |
| `payments` | `id` | `organizationId`, `invoiceId`, `recordedById` | `amount`, `method` (`BANK_TRANSFER`/`UPI`/`CHEQUE`/`CASH`/`GATEWAY`), `referenceNo`, `paidAt`, `isRefund`, `notes` | Index(`organizationId`, `invoiceId`) | Org-owned |
| `expenses` | `id` | `organizationId`, `caseId`, `incurredById` | `category` (`COURT_FEE`/`STAMP_DUTY`/`TRAVEL`/`COPYING`), `description`, `amount`, `incurredAt`, `isBillable`, `isBilled` | Index(`organizationId`, `caseId`) | Org-owned |
| `notifications` | `id` | `organizationId`, `userId` | `type`, `channel`, `title`, `body`, `payloadJson`, `readAt` | Index(`organizationId`, `userId`, `readAt`) | Org-owned |
| `notification_preferences` | `id` | `organizationId`, `userId` | `eventType`, `inAppEnabled`, `emailEnabled`, `smsEnabled` | Unique(`organizationId`, `userId`, `eventType`) | Org-owned |
| `integrations` | `id` | `organizationId` | `provider` (`SMTP`/`MS_GRAPH`/`SHAREPOINT`/`SLACK`/`TWILIO`), `isEnabled`, `configEncrypted`, `lastCheckedAt`, `status` | Unique(`organizationId`, `provider`) | Org-owned |
| `webhook_events` | `id` | `organizationId?` | `provider`, `direction` (`INBOUND`/`OUTBOUND`), `idempotencyKey`, `signatureValid`, `payloadJson`, `status`, `retryCount`, `errorMessage` | Unique(`provider`, `idempotencyKey`); Index(`organizationId`, `status`) | Org-scoped |
| `audit_logs` | `id` | `organizationId`, `actorUserId?` | `action`, `resourceType`, `resourceId`, `beforeJson`, `afterJson`, `ipAddress`, `userAgent`, `createdAt` | Index(`organizationId`, `createdAt`); Index(`organizationId`, `resourceType`, `resourceId`) | **Immutable (Append-only)** |

*(Plus `legal_research_notes` & `legal_templates` in Level 3 for Knowledge Management.)*

---

## 3. Conceptual ER Diagram

```mermaid
erDiagram
    organizations ||--o{ organization_branches : "has"
    organizations ||--o{ organization_members : "employs"
    users ||--o{ organization_members : "belongs"
    roles ||--o{ organization_members : "grants"
    roles ||--o{ role_permissions : "maps"
    permissions ||--o{ role_permissions : "defines"

    organizations ||--o{ clients : "manages"
    clients ||--o{ client_contacts : "contacts"
    organizations ||--o{ client_intakes : "receives"
    client_intakes ||--o{ conflict_checks : "screens"
    organizations ||--o{ contact_blacklist : "blocks"

    users ||--o| lawyers : "advocate"
    users ||--o| staff_profiles : "staff"
    courts ||--o{ court_locations : "benches"
    courts ||--o{ judges : "coram"

    organizations ||--o{ cases : "owns"
    clients ||--o{ cases : "primary_client"
    courts ||--o{ cases : "forum"
    cases ||--o{ case_parties : "parties"
    cases ||--o{ case_lawyers : "team"
    lawyers ||--o{ case_lawyers : "assigned"
    cases ||--o{ case_events : "timeline"
    cases ||--o{ case_notes : "notes"
    cases ||--o{ hearings : "hearings"
    hearings ||--o| hearing_outcomes : "outcome"
    cases ||--o{ deadlines : "deadlines"
    cases ||--o{ documents : "docs"
    documents ||--o{ document_versions : "versions"
    documents ||--o{ document_access_logs : "access"
    cases ||--o{ tasks : "tasks"
    tasks ||--o{ task_comments : "comments"

    cases ||--o{ fee_agreements : "agreements"
    cases ||--o{ expenses : "expenses"
    cases ||--o{ invoices : "invoices"
    invoices ||--o{ invoice_items : "lines"
    invoices ||--o{ payments : "payments"

    organizations ||--o{ integrations : "adapters"
    organizations ||--o{ webhook_events : "webhooks"
    organizations ||--o{ audit_logs : "audits"
    users ||--o{ notifications : "alerts"
```

---

## 4. Proposed Prisma Schema Design (Vertical Slice 1 Core Excerpt)

```prisma
// Proposed design for Phase 5 Vertical Slice 1 (not yet migrated)
model Organization {
  id                  String   @id @default(uuid())
  name                String
  slug                String   @unique
  jurisdictionDefault String   @default("IN")
  isActive            Boolean  @default(true)
  createdAt           DateTime @default(now())
  updatedAt           DateTime @updatedAt
  deletedAt           DateTime?

  members    OrganizationMember[]
  roles      Role[]
  clients    Client[]
  cases      Case[]
  auditLogs  AuditLog[]

  @@map("organizations")
}

model User {
  id               String    @id @default(uuid())
  email            String    @unique
  passwordHash     String
  fullName         String
  phone            String?
  emailVerifiedAt  DateTime?
  twoFactorEnabled Boolean   @default(false)
  isSuspended      Boolean   @default(false)
  lastLoginAt      DateTime?
  createdAt        DateTime  @default(now())
  updatedAt        DateTime  @updatedAt
  deletedAt        DateTime?

  memberships OrganizationMember[]
  sessions    UserSession[]

  @@map("users")
}

model Client {
  id                 String    @id @default(uuid())
  organizationId     String
  clientType         String    @default("INDIVIDUAL")
  name               String
  email              String?
  phone              String?
  verificationStatus String    @default("PENDING")
  status             String    @default("ACTIVE")
  createdAt          DateTime  @default(now())
  updatedAt          DateTime  @updatedAt
  deletedAt          DateTime?

  organization Organization @relation(fields: [organizationId], references: [id])

  @@index([organizationId, name])
  @@index([organizationId, status])
  @@map("clients")
}
```
