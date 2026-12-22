# Database Schema Design — LEXFLOW

**Stage**: Stage 1 Technical Foundation (Implementation-Ready PostgreSQL + Prisma Design)  
**Target DBMS**: PostgreSQL 17 + Prisma ORM *(no migrations generated in this stage)*

---

## 1. Core Database & Integrity Rules

1. **UUID Primary Keys**: All tables use `UUID` (`@id @default(uuid())`) to prevent cross-tenant sequential ID enumeration.
2. **Organization Ownership**: Every tenant-owned entity carries `organizationId` directly (for fast indexed filtering and optional PG RLS) and/or enforces composite tenant-aware foreign keys `(organizationId, parentId)` -> `(organizationId, id)` to prevent cross-organization FK linking.
3. **Tenant-Scoped Uniqueness**: Business identifiers (`caseRef`, `invoiceNumber`, `barEnrollmentNo`, `role.key`, `branch.code`) are unique per `organizationId` (`@@unique([organizationId, ...])`).
4. **Timestamps & Soft Deletion**: All entities include `createdAt` and `updatedAt`. Soft deletion (`deletedAt DateTime?`) is applied only where legal/financial audit history must remain intact (`Organization`, `Branch`, `User`, `Client`, `LawyerProfile`, `Case`, `Hearing`, `Document`, `Task`, `CaseNote`, `Invoice`). Join/log tables (`RolePermission`, `AuditLog`, `DocumentAccessLog`, `CaseEvent`, `Payment`, `Refund`) are never soft-deleted.
5. **Financial Precision & Currency**: All monetary columns use `Decimal(14, 2)` (`NUMERIC(14,2)`), **never** floating-point (`Float`/`DOUBLE`). `currency` is stored explicitly (`VarChar(3)`, default `'INR'`).
6. **Invoice Numbering, GST & Reconciliation**: `OrganizationBillingSettings` stores per-org `invoicePrefix`, `nextInvoiceSeq`, and configurable GST (`gstin`, `defaultTaxRate`, `sacCode`, `isGstEnabled`). Invoices transition `DRAFT -> ISSUED -> PARTIALLY_PAID -> PAID` (or `OVERDUE` / `VOID`). Payments and `Refund`s execute inside `prisma.$transaction`, enforcing `paidAmount <= totalAmount` and `refundAmount <= paidAmount`.
7. **Hearing Conflicts & Courts**: `Courtroom` is a distinct entity linked to `CourtLocation`/`Court`. Hearing scheduling queries overlapping `(organizationId, assignedLawyerId, startAt..endAt)` and `(organizationId, courtroomId, startAt..endAt)` windows where `status != 'CANCELLED'`.
8. **Deadlines vs. Tasks**: `LegalDeadline` is distinct from `Task`, modeling statutory/limitation/filing/appeal deadlines with `verifiedByAdvocate` (`Boolean`, default `false`) and `DeadlineReminder`s. LEXFLOW never auto-computes binding limitation dates without advocate verification.

---

## 2. Complete Entity Inventory by Domain

### A. Authentication & Users
| Entity | Purpose | PK / Key Fields & PG Types | Relationships & Tenant Scope | Constraints, Indexes & Release |
| --- | --- | --- | --- | --- |
| `User` | Global user identity | `id UUID`, `email String`, `passwordHash String`, `fullName String`, `phone String?`, `emailVerifiedAt DateTime?`, `isSuspended Boolean`, `lastLoginAt DateTime?`, `createdAt`, `updatedAt`, `deletedAt DateTime?` | 1:N `OrganizationMembership`, `UserSession`, `EmailVerificationToken`, `PasswordResetToken`, 1:1 `UserTwoFactorAuth` | `Unique(email)`; Global identity; `passwordHash` defaults to `''` (pending invitation). **Privileges (migrations 20261222180000/180100):** the tenant runtime role `lexflow_app` may SELECT only profile columns (never `passwordHash`, `failedLoginCount`, `lockedUntil`), may INSERT only invitation columns, and cannot UPDATE/DELETE; a trigger refuses tenant-inserted rows carrying a password hash or account flags. `UserSession`, `EmailVerificationToken`, `PasswordResetToken` are not accessible to `lexflow_app` at all (identity flows use `lexflow_system`). **R1** |
| `UserSession` | Active refresh sessions & revocation | `id UUID`, `userId UUID`, `organizationId UUID?`, `refreshTokenHash String`, `tokenFamilyId UUID`, `ipAddress String?`, `userAgent String?`, `expiresAt DateTime`, `revokedAt DateTime?`, `createdAt` | FK `userId -> User` | `Unique(refreshTokenHash)`; `Index(userId, revokedAt)`; `Index(tokenFamilyId)`; **R1** |
| `EmailVerificationToken` | Single-use email verification | `id UUID`, `userId UUID`, `tokenHash String`, `expiresAt DateTime`, `usedAt DateTime?`, `createdAt` | FK `userId -> User` | `Unique(tokenHash)`; `Index(userId)`; **R1** |
| `PasswordResetToken` | Single-use password reset | `id UUID`, `userId UUID`, `tokenHash String`, `expiresAt DateTime`, `usedAt DateTime?`, `createdAt` | FK `userId -> User` | `Unique(tokenHash)`; `Index(userId)`; **R1** |
| `UserTwoFactorAuth` | Optional TOTP MFA | `id UUID`, `userId UUID`, `secretEncrypted String`, `recoveryCodesHashJson Json`, `isEnabled Boolean`, `verifiedAt DateTime?`, `updatedAt` | 1:1 FK `userId -> User` | `Unique(userId)`; **R2** |

### B. Organizations & Permissions
| Entity | Purpose | PK / Key Fields & PG Types | Relationships & Tenant Scope | Constraints, Indexes & Release |
| --- | --- | --- | --- | --- |
| `Organization` | Law firm / tenant root | `id UUID`, `name String`, `slug String`, `jurisdictionDefault String @default("IN")`, `brandingJson Json?`, `subscriptionTier String @default("FREE")`, `retentionDays Int @default(2555)`, `isActive Boolean`, `aiAssistantEnabled Boolean @default(false)`, `aiIncludePartyNames Boolean @default(false)`, `aiSettingsUpdatedAt DateTime?`, `aiSettingsUpdatedById UUID?`, `createdAt`, `updatedAt`, `deletedAt DateTime?` | Root for all tenant entities | `Unique(slug)`; `Index(isActive)`; AI columns added by migration `20261222140000_ai_assistant_settings` (owner-only switch, off by default; see `docs/security/AI_ASSISTANT.md`); **R1** |
| `Branch` | Multi-office / firm branch | `id UUID`, `organizationId UUID`, `name String`, `code String`, `city String`, `state String`, `address String?`, `isPrimary Boolean`, `createdAt`, `updatedAt`, `deletedAt DateTime?` | FK `organizationId -> Organization` | `Unique(organizationId, code)`; **R3** |
| `Role` | Org-scoped RBAC role | `id UUID`, `organizationId UUID`, `key String`, `name String`, `description String?`, `isSystem Boolean`, `createdAt`, `updatedAt` | FK `organizationId -> Organization`; 1:N `RolePermission`, `OrganizationMembership` | `Unique(organizationId, key)`; **R1** |
| `Permission` | Global granular permission catalog | `id UUID`, `key String`, `module String`, `description String` | 1:N `RolePermission` | `Unique(key)`; Global catalog; **R1** |
| `RolePermission` | Role-to-Permission mapping | `roleId UUID`, `permissionId UUID`, `createdAt` | Composite PK `(roleId, permissionId)` | Cascading delete on role; **R1** Forced RLS via the tenant-isolated role (migration 20261222180000). |
| `OrganizationMembership` | User membership & role in org | `id UUID`, `organizationId UUID`, `userId UUID`, `roleId UUID`, `branchId UUID?`, `status MembershipStatus`, `inviteTokenHash String?`, `inviteExpiresAt DateTime?`, `joinedAt DateTime?`, `createdAt`, `updatedAt` | FK `organizationId`, `userId`, `roleId`, `branchId?` | `Unique(organizationId, userId)`; `Index(organizationId, status)`; **R1** |

### C. Legal Practice
| Entity | Purpose | PK / Key Fields & PG Types | Relationships & Tenant Scope | Constraints, Indexes & Release |
| --- | --- | --- | --- | --- |
| `Client` | Individual or corporate client | `id UUID`, `organizationId UUID`, `portalUserId UUID?`, `clientType ClientType`, `name String`, `email String?`, `phone String?`, `address String?`, `panMasked String?`, `gstin String?`, `verificationStatus String`, `consentRecordedAt DateTime?`, `status String`, `createdAt`, `updatedAt`, `deletedAt DateTime?` | FK `organizationId`, `portalUserId -> User?`; 1:N `ClientContact`, `Case`, `Invoice` | `Index(organizationId, name)`; `Index(organizationId, status)`; **R1** |
| `ClientContact` | Secondary/corporate contacts | `id UUID`, `organizationId UUID`, `clientId UUID`, `name String`, `designation String?`, `email String?`, `phone String?`, `isPrimary Boolean`, `createdAt`, `updatedAt` | Composite FK `(organizationId, clientId) -> Client` | `Index(organizationId, clientId)`; **R1** |
| `LawyerProfile` | Advocate profile & bar metadata | `id UUID`, `organizationId UUID`, `userId UUID`, `barEnrollmentNo String?`, `barCouncilState String?`, `qualifications String?`, `practiceAreas String[]`, `availabilityStatus String`, `maxActiveCases Int?`, `createdAt`, `updatedAt`, `deletedAt DateTime?` | FK `organizationId`, `userId` | `Unique(organizationId, userId)`; `Unique(organizationId, barEnrollmentNo)`; **R1** |
| `StaffProfile` | Non-lawyer firm staff profile | `id UUID`, `organizationId UUID`, `userId UUID`, `designation String`, `department String?`, `createdAt`, `updatedAt`, `deletedAt DateTime?` | FK `organizationId`, `userId` | `Unique(organizationId, userId)`; **R1** |
| `Case` | Central legal matter | `id UUID`, `organizationId UUID`, `branchId UUID?`, `primaryClientId UUID`, `courtId UUID?`, `courtLocationId UUID?`, `caseRef String`, `courtCaseNumber String?`, `filingNumber String?`, `cnrNumber String?`, `title String`, `description String?`, `category CaseCategory`, `caseType String`, `jurisdiction String`, `lifecycleConfigKey String`, `stage String`, `status CaseStatus`, `priority Priority`, `outcome CaseOutcome?`, `filingDate DateTime?`, `nextHearingDate DateTime?`, `closedAt DateTime?`, `createdAt`, `updatedAt`, `deletedAt DateTime?` | Composite FKs `(organizationId, primaryClientId)`, `(organizationId, branchId?)`; 1:N `CaseParty`, `Hearing`, `Document`, `Task`, `CaseNote`, `CaseEvent`, `LegalDeadline` | `Unique(organizationId, caseRef)`; `Index(organizationId, status, priority)`; `Index(organizationId, cnrNumber)`; **R1** |
| `CaseParty` | Petitioners, Respondents, Opposing Counsel | `id UUID`, `organizationId UUID`, `caseId UUID`, `clientId UUID?`, `partyRole PartyRole`, `name String`, `counselName String?`, `contactInfo String?`, `createdAt`, `updatedAt` | Composite FK `(organizationId, caseId)` | `Index(organizationId, caseId)`; `Index(organizationId, name)` (for conflict search); **R1** |
| `CaseLawyer` | Assigned advocates on a case | `id UUID`, `organizationId UUID`, `caseId UUID`, `lawyerId UUID`, `assignmentRole AssignmentRole`, `assignedAt DateTime`, `unassignedAt DateTime?` | Composite FKs `(organizationId, caseId)`, `(organizationId, lawyerId)` | `Index(organizationId, caseId, lawyerId)`; **R1** |
| `CaseNote` | Threaded internal/client-visible notes | `id UUID`, `organizationId UUID`, `caseId UUID`, `authorId UUID`, `parentNoteId UUID?`, `body String`, `isClientVisible Boolean @default(false)`, `createdAt`, `updatedAt`, `deletedAt DateTime?` | Composite FK `(organizationId, caseId)`; self-FK `parentNoteId` | `Index(organizationId, caseId, createdAt)`; **R1** |
| `CaseEvent` | Chronological matter timeline | `id UUID`, `organizationId UUID`, `caseId UUID`, `actorId UUID?`, `eventType String`, `title String`, `metadataJson Json?`, `occurredAt DateTime @default(now())` | Composite FK `(organizationId, caseId)` | `Index(organizationId, caseId, occurredAt)`; Append-only; **R1** |

### D. Indian Courts & Hearings
| Entity | Purpose | PK / Key Fields & PG Types | Relationships & Tenant Scope | Constraints, Indexes & Release |
| --- | --- | --- | --- | --- |
| `CourtType` | Configurable court hierarchy lookup | `id UUID`, `code String` (`SUPREME`, `HIGH`, `DISTRICT`, `SUBORDINATE`, `TRIBUNAL`, `ARBITRATION`), `name String`, `sortOrder Int` | 1:N `Court` | `Unique(code)`; Global seeded; **R1** |
| `Court` | Court directory | `id UUID`, `organizationId UUID?`, `courtTypeId UUID`, `name String`, `state String?`, `jurisdiction String?`, `isGlobal Boolean @default(false)`, `createdAt`, `updatedAt` | FK `courtTypeId -> CourtType`, `organizationId?` | `Index(organizationId, courtTypeId)`; **R1** |
| `CourtLocation` | Court complex / bench | `id UUID`, `organizationId UUID?`, `courtId UUID`, `benchName String`, `city String`, `complexName String?`, `address String?` | FK `courtId -> Court` | `Index(courtId)`; **R1** |
| `Courtroom` | Distinct courtroom / hall | `id UUID`, `organizationId UUID?`, `courtLocationId UUID`, `roomNumber String`, `floor String?`, `notes String?` | FK `courtLocationId -> CourtLocation` | `Unique(courtLocationId, roomNumber)`; **R1** |
| `CourtCaseReference` | External/court ref numbers per matter | `id UUID`, `organizationId UUID`, `caseId UUID`, `courtId UUID`, `referenceType String` (`CNR`/`FILING`/`REG`/`APPEAL`), `referenceNumber String`, `createdAt` | Composite FK `(organizationId, caseId)` | `Unique(organizationId, referenceType, referenceNumber)`; **R1** |
| `Hearing` | Scheduled court appearances | `id UUID`, `organizationId UUID`, `caseId UUID`, `courtId UUID?`, `courtLocationId UUID?`, `courtroomId UUID?`, `assignedLawyerId UUID?`, `startAt DateTime`, `endAt DateTime?`, `hearingType HearingType`, `purpose String?`, `causeListItemNo String?`, `judgeName String?`, `status HearingStatus`, `outcomeSummary String?`, `adjournmentReason String?`, `orderSummary String?`, `nextHearingDate DateTime?`, `rescheduledFromId UUID?`, `createdAt`, `updatedAt`, `deletedAt DateTime?` | Composite FK `(organizationId, caseId)`; FKs `courtId?`, `courtroomId?`, `assignedLawyerId?` | `Index(organizationId, startAt)`; `Index(organizationId, assignedLawyerId, startAt)`; `Index(organizationId, courtroomId, startAt)`; **R1** |
| `HearingParticipant` | Advocates/parties attending a hearing | `id UUID`, `organizationId UUID`, `hearingId UUID`, `userId UUID?`, `casePartyId UUID?`, `role String`, `attended Boolean @default(false)` | Composite FK `(organizationId, hearingId)` | `Index(organizationId, hearingId)`; **R1** |
| `HearingDocument` | Documents linked to a hearing | `id UUID`, `organizationId UUID`, `hearingId UUID`, `documentId UUID`, `createdAt` | Composite FKs `(organizationId, hearingId)`, `(organizationId, documentId)` | `Unique(hearingId, documentId)`; **R1** |

### E. Documents
| Entity | Purpose | PK / Key Fields & PG Types | Relationships & Tenant Scope | Constraints, Indexes & Release |
| --- | --- | --- | --- | --- |
| `Document` | Logical confidential document | `id UUID`, `organizationId UUID`, `caseId UUID?`, `clientId UUID?`, `uploadedById UUID`, `title String`, `category DocumentCategory`, `visibility DocumentVisibility` (`PRIVATE`/`TEAM`/`CLIENT_VISIBLE`/`RESTRICTED`), `approvalStatus ApprovalStatus`, `currentVersion Int @default(1)`, `retentionUntil DateTime?`, `createdAt`, `updatedAt`, `deletedAt DateTime?` | Composite FK `(organizationId, caseId?)`; 1:N `DocumentVersion`, `DocumentApproval`, `DocumentAccessLog` | `Index(organizationId, caseId, category)`; **R1** |
| `DocumentVersion` | Immutable binary file revisions | `id UUID`, `organizationId UUID`, `documentId UUID`, `uploadedById UUID`, `versionNumber Int`, `storageProvider String`, `storageKey String`, `originalFilename String`, `mimeType String`, `sizeBytes BigInt`, `sha256Checksum String`, `createdAt` | Composite FK `(organizationId, documentId)` | `Unique(documentId, versionNumber)`; `Unique(storageKey)`; **R1** (v1) / **R3** (multi-version) |
| `DocumentApproval` | Partner review & approval records | `id UUID`, `organizationId UUID`, `documentId UUID`, `versionNumber Int`, `reviewerId UUID`, `decision ApprovalDecision`, `comments String?`, `decidedAt DateTime` | Composite FK `(organizationId, documentId)` | `Index(organizationId, documentId)`; **R3** |
| `DocumentAccessLog` | Download & preview audit trail | `id UUID`, `organizationId UUID`, `documentId UUID`, `versionNumber Int`, `userId UUID`, `action String` (`PREVIEW`/`DOWNLOAD`), `ipAddress String?`, `createdAt` | Composite FK `(organizationId, documentId)` | `Index(organizationId, documentId, createdAt)`; Append-only; **R1** |

### F. Tasks & Deadlines
| Entity | Purpose | PK / Key Fields & PG Types | Relationships & Tenant Scope | Constraints, Indexes & Release |
| --- | --- | --- | --- | --- |
| `Task` | Actionable work item & Kanban card | `id UUID`, `organizationId UUID`, `caseId UUID?`, `assigneeId UUID?`, `createdById UUID`, `title String`, `description String?`, `status TaskStatus`, `priority Priority`, `dueDate DateTime?`, `recurrenceRule String?`, `boardOrder Int @default(0)`, `createdAt`, `updatedAt`, `deletedAt DateTime?` | Composite FK `(organizationId, caseId?)`; 1:N `TaskDependency`, `TaskComment` | `Index(organizationId, status, dueDate)`; `Index(organizationId, assigneeId)`; **R1** (`recurrenceRule` **R2**) |
| `TaskDependency` | Explicit task blocking graph | `id UUID`, `organizationId UUID`, `taskId UUID`, `dependsOnTaskId UUID`, `createdAt` | Composite FKs `(organizationId, taskId)`, `(organizationId, dependsOnTaskId)` | `Unique(taskId, dependsOnTaskId)`; Check `taskId != dependsOnTaskId`; **R1** |
| `TaskComment` | Task discussion comments | `id UUID`, `organizationId UUID`, `taskId UUID`, `authorId UUID`, `body String`, `createdAt` | Composite FK `(organizationId, taskId)` | `Index(organizationId, taskId, createdAt)`; **R1** |
| `LegalDeadline` | Statutory/limitation/filing deadline | `id UUID`, `organizationId UUID`, `caseId UUID`, `ownerId UUID`, `title String`, `deadlineType DeadlineType`, `dueDate DateTime`, `status DeadlineStatus`, `verifiedByAdvocate Boolean @default(false)`, `verifiedById UUID?`, `verifiedAt DateTime?`, `notes String?`, `createdAt`, `updatedAt` | Composite FK `(organizationId, caseId)`; 1:N `DeadlineReminder` | `Index(organizationId, dueDate, status)`; **R2** |
| `DeadlineReminder` | Configurable reminder offsets | `id UUID`, `organizationId UUID`, `deadlineId UUID`, `offsetHours Int`, `channel String`, `scheduledFor DateTime`, `sentAt DateTime?` | Composite FK `(organizationId, deadlineId)` | `Index(organizationId, scheduledFor, sentAt)`; **R2** |

### G. Intake, Conflicts & Notifications
| Entity | Purpose | PK / Key Fields & PG Types | Relationships & Tenant Scope | Constraints, Indexes & Release |
| --- | --- | --- | --- | --- |
| `IntakeRequest` | Public/internal matter inquiry | `id UUID`, `organizationId UUID`, `assignedToId UUID?`, `convertedClientId UUID?`, `convertedCaseId UUID?`, `source String`, `applicantName String`, `email String?`, `phone String?`, `matterSummary String`, `opposingPartyName String?`, `payloadJson Json?`, `status IntakeStatus`, `createdAt`, `updatedAt` | FK `organizationId`; 1:N `ConflictCheck` | `Index(organizationId, status, createdAt)`; **R2** |
| `ContactBlacklist` | Blocked abusive/spam contacts | `id UUID`, `organizationId UUID`, `createdById UUID`, `email String?`, `phone String?`, `reason String`, `isActive Boolean @default(true)`, `createdAt` | FK `organizationId` | `Index(organizationId, email)`; `Index(organizationId, phone)`; **R2** |
| `ConflictCheck` | Conflict screening request & decision | `id UUID`, `organizationId UUID`, `intakeRequestId UUID?`, `caseId UUID?`, `checkedById UUID`, `decidedById UUID?`, `queryName String`, `status ConflictStatus`, `decisionNotes String?`, `decidedAt DateTime?`, `createdAt` | FK `organizationId`; 1:N `ConflictCheckResult` | `Index(organizationId, status)`; **R2** |
| `ConflictCheckResult` | Matched entities found in check | `id UUID`, `organizationId UUID`, `conflictCheckId UUID`, `matchedEntityType String`, `matchedEntityId UUID`, `matchedName String`, `matchScore Decimal(5,2)?` | Composite FK `(organizationId, conflictCheckId)` | `Index(organizationId, conflictCheckId)`; **R2** |
| `Notification` | User notifications | `id UUID`, `organizationId UUID`, `userId UUID`, `type String`, `title String`, `body String`, `payloadJson Json?`, `readAt DateTime?`, `createdAt` | FK `organizationId`, `userId`; 1:N `NotificationDelivery` | `Index(organizationId, userId, readAt)`; **R2** |
| `NotificationPreference` | Per-user channel preferences | `id UUID`, `organizationId UUID`, `userId UUID`, `eventType String`, `inAppEnabled Boolean`, `emailEnabled Boolean` | FK `organizationId`, `userId` | `Unique(organizationId, userId, eventType)`; **R2** |
| `NotificationDelivery` | Channel delivery & retry log | `id UUID`, `organizationId UUID`, `notificationId UUID`, `channel String`, `status String`, `attempts Int @default(0)`, `lastError String?`, `deliveredAt DateTime?` | Composite FK `(organizationId, notificationId)` | `Index(organizationId, status)`; **R2** |

### H. Billing & Finance
| Entity | Purpose | PK / Key Fields & PG Types | Relationships & Tenant Scope | Constraints, Indexes & Release |
| --- | --- | --- | --- | --- |
| `OrganizationBillingSettings` | Org-specific invoice & GST config | `id UUID`, `organizationId UUID`, `invoicePrefix String @default("INV")`, `nextInvoiceSeq Int @default(1)`, `currency String @default("INR")`, `gstin String?`, `isGstEnabled Boolean @default(false)`, `defaultGstRate Decimal(5,2) @default(18.00)`, `sacCode String?`, `updatedAt` | 1:1 FK `organizationId` | `Unique(organizationId)`; **R2** |
| `FeeAgreement` | Retainer / hourly / fixed fee terms | `id UUID`, `organizationId UUID`, `clientId UUID`, `caseId UUID?`, `billingModel BillingModel`, `currency String @default("INR")`, `fixedAmount Decimal(14,2)?`, `hourlyRate Decimal(14,2)?`, `retainerAmount Decimal(14,2)?`, `termsSummary String?`, `isActive Boolean`, `createdAt`, `updatedAt` | Composite FK `(organizationId, clientId)` | `Index(organizationId, clientId)`; **R2** |
| `Invoice` | Itemized INR client/case invoice | `id UUID`, `organizationId UUID`, `clientId UUID`, `caseId UUID?`, `feeAgreementId UUID?`, `invoiceNumber String`, `currency String @default("INR")`, `issueDate DateTime`, `dueDate DateTime`, `subtotal Decimal(14,2)`, `taxAmount Decimal(14,2)`, `totalAmount Decimal(14,2)`, `paidAmount Decimal(14,2) @default(0)`, `taxSnapshotJson Json?`, `status InvoiceStatus`, `createdAt`, `updatedAt`, `deletedAt DateTime?` | Composite FK `(organizationId, clientId)`; 1:N `InvoiceItem`, `Payment`, `Refund` | `Unique(organizationId, invoiceNumber)`; `Index(organizationId, status, dueDate)`; **R2** |
| `InvoiceItem` | Invoice fee/expense line items | `id UUID`, `organizationId UUID`, `invoiceId UUID`, `expenseId UUID?`, `description String`, `quantity Decimal(10,2)`, `unitPrice Decimal(14,2)`, `taxRate Decimal(5,2)`, `amount Decimal(14,2)` | Composite FK `(organizationId, invoiceId)` | `Index(organizationId, invoiceId)`; **R2** |
| `Payment` | Partial or full invoice payment | `id UUID`, `organizationId UUID`, `invoiceId UUID`, `recordedById UUID`, `currency String @default("INR")`, `amount Decimal(14,2)`, `method PaymentMethod`, `referenceNo String?`, `idempotencyKey String?`, `paidAt DateTime`, `notes String?`, `createdAt` | Composite FK `(organizationId, invoiceId)` | `Unique(organizationId, idempotencyKey)`; `Index(organizationId, invoiceId)`; **R2** |
| `Expense` | Billable/non-billable case expenses | `id UUID`, `organizationId UUID`, `caseId UUID`, `incurredById UUID`, `category String`, `description String`, `currency String @default("INR")`, `amount Decimal(14,2)`, `incurredAt DateTime`, `isBillable Boolean`, `isBilled Boolean @default(false)` | Composite FK `(organizationId, caseId)` | `Index(organizationId, caseId)`; **R2** |
| `Refund` | Payment refund / credit adjustment | `id UUID`, `organizationId UUID`, `invoiceId UUID`, `paymentId UUID?`, `approvedById UUID`, `currency String @default("INR")`, `amount Decimal(14,2)`, `reason String`, `refundedAt DateTime`, `createdAt` | Composite FK `(organizationId, invoiceId)` | `Index(organizationId, invoiceId)`; **R2** |

### I. Audit & Future Capabilities
| Entity | Purpose | PK / Key Fields & PG Types | Relationships & Tenant Scope | Constraints, Indexes & Release |
| --- | --- | --- | --- | --- |
| `AuditLog` | Immutable compliance & security log | `id UUID`, `organizationId UUID`, `actorUserId UUID?`, `action String`, `resourceType String`, `resourceId UUID?`, `beforeJson Json?`, `afterJson Json?`, `requestId String?`, `ipAddress String?`, `userAgent String?`, `createdAt DateTime @default(now())` | FK `organizationId` | `Index(organizationId, createdAt)`; `Index(organizationId, resourceType, resourceId)`; **PG `BEFORE UPDATE`/`DELETE` triggers**; **R1** |
| `ResearchMaterial` | Org legal templates & precedent notes | `id UUID`, `organizationId UUID`, `caseId UUID?`, `createdById UUID`, `materialType String` (`TEMPLATE`/`PRECEDENT`/`NOTE`), `title String`, `citation String?`, `tags String[]`, `content String`, `createdAt`, `updatedAt` | FK `organizationId` | `Index(organizationId, materialType)`; **R3** |
| `AIProcessingJob` | Async OCR/RAG/summary tracking | `id UUID`, `organizationId UUID`, `documentId UUID?`, `requestedById UUID`, `jobType String`, `status String`, `outputJson Json?`, `humanReviewed Boolean @default(false)`, `createdAt`, `completedAt DateTime?` | FK `organizationId` | `Index(organizationId, status)`; **R3** |

---

### J. Document Intelligence (built 2026-12-22; migrations `20261223090000`, `090100`, `090200`, `090300`)

| Table | Purpose | Key rules |
|---|---|---|
| `document_extractions` | One text-extraction job per document version (index `(organizationId, startedAt)` for fair claiming): status (`QUEUED`, `PROCESSING`, `COMPLETED`, `FAILED`, `UNSUPPORTED`), method, page/character counts, fixed `errorCode`, attempts, lock, `claimToken`, `isPending` | Unique `(organizationId, versionId)`. Composite FK `(organizationId, documentId, versionId, versionNumber)` → `document_versions`, so the job's document, version id and number must be one real version. `isPending` is set by trigger `document_extractions_pending` from `status` (boolean, so the `(isPending, queuedAt)` index works under RLS). Runtime roles cannot DELETE. |
| `document_chunks` | Extracted text, ≤1400 characters per row, with `pageNumber` (page, or section when `pageIsSection`), `chunkIndex`, `versionNumber` | Composite FK `(organizationId, documentId, extractionId, versionNumber)` → `document_extractions` `ON DELETE CASCADE`, so a chunk cannot sit under another document's access rules. Index `(organizationId, documentId, versionNumber)`. Deleted (and any running job closed) when the document is soft-deleted. Runtime roles cannot UPDATE. **Plaintext** (see note). |
| `ai_outputs` | Stored AI answers on a matter: kind, question, title, `contentJson` (checked answer + sources with document, page, version), provider, model, creator; review status (`DRAFT`, `APPROVED`, `REJECTED`), reviewer, time, note | FK `(organizationId, caseId)` → `cases`. Trigger `ai_outputs_write_once` (INSERT and UPDATE): a row is created only as an unreviewed DRAFT; content and authorship never change; a decision is written once (only the reviewer FK may be cleared by `ON DELETE SET NULL`). CHECKs: a reviewed row has `reviewedAt`; a DRAFT has no review fields. Because of the trigger, the `ON UPDATE CASCADE` of its case/organization FKs behaves as RESTRICT (ids are never changed). Runtime roles cannot DELETE; `lexflow_system` can only read. |
| `organizations.aiDocumentTextEnabled` | Firm owner's opt-in to send document passages to the AI provider | Default `false`; cleared whenever the assistant is switched off |

All three tables have `ENABLE` + `FORCE ROW LEVEL SECURITY` with the standard `tenant_isolation` policy, explicit grants to `lexflow_app` / `lexflow_system` (no TRUNCATE), and CHECK constraints on counts, page and version numbers. Enums: `ExtractionStatus`, `ExtractionMethod`, `AiOutputStatus`.

Note on plaintext: `document_chunks.text` and `ai_outputs` hold document content in clear text in the database and its backups, like the stored files themselves. PAN and other identifiers are removed only from what is sent to an AI provider, not from stored text. Encrypting chunks would rule out in-database search. This is recorded as an owner decision in `docs/audit/LEXFLOW_REMAINING_GAPS.md`.

### K. Compliance Obligations (built 2026-12-22; migrations `20261223120000_obligations`, `20261223120100_obligations_hardening`)

| Table | Purpose | Key rules |
|---|---|---|
| `obligations` | Something a matter must do, with an owner and a due date: a court direction, registry objection, service of process, certified-copy request, filing or other item. Fields: kind, title, details, reference (order or diary number), `directedOn`, `dueDate` (dates), owner, status (`OPEN`, `IN_PROGRESS`, `COMPLIED`, `WAIVED`), `resolutionNote`, `evidenceDocumentId`, `resolvedAt`/`resolvedById`, creator | Composite FKs `(organizationId, caseId)` → `cases`, `(organizationId, hearingId)` → `hearings`, `(organizationId, evidenceDocumentId)` → `documents` (all RESTRICT), so a hearing or proof document can never come from another firm. CHECKs: `obligations_resolution_consistent` (resolved ⇔ `resolvedAt` and `resolvedById` set), `obligations_waiver_has_reason`, `obligations_compliance_recorded` (complied needs a note or a proof document), `obligations_due_after_order`, `obligations_title_not_blank`. Indexes `(organizationId, dueDate)`, `(organizationId, caseId)`, `(organizationId, ownerId)`; there is no status index because enum comparison is not leakproof under RLS. `ENABLE` + `FORCE ROW LEVEL SECURITY` with `tenant_isolation`. Grants: `lexflow_app` SELECT, INSERT, UPDATE (no DELETE or TRUNCATE: an obligation is closed by waiving it, never deleted); `lexflow_system` SELECT only. |

Enums: `ObligationKind`, `ObligationStatus` (labels in `packages/shared/src/enums.ts`). The API also checks that the hearing and proof document belong to the same matter, that the owner can open the matter and holds `cases:write`, and it stamps `resolvedAt`/`resolvedById` itself.

## 3. Conceptual Entity-Relationship Diagram

```mermaid
erDiagram
    Organization ||--o{ Branch : "operates"
    Organization ||--o{ Role : "defines"
    Role ||--o{ RolePermission : "grants"
    Permission ||--o{ RolePermission : "maps"
    Organization ||--o{ OrganizationMembership : "has"
    User ||--o{ OrganizationMembership : "joins"
    User ||--o{ UserSession : "sessions"

    Organization ||--o{ Client : "manages"
    Client ||--o{ ClientContact : "contacts"
    Organization ||--o{ LawyerProfile : "advocates"
    Organization ||--o{ Case : "owns"
    Client ||--o{ Case : "primary_client"
    Case ||--o{ CaseParty : "parties"
    Case ||--o{ CaseLawyer : "assigned"
    Case ||--o{ CaseNote : "notes"
    Case ||--o{ CaseEvent : "timeline"

    CourtType ||--o{ Court : "classifies"
    Court ||--o{ CourtLocation : "benches"
    CourtLocation ||--o{ Courtroom : "rooms"
    Case ||--o{ Hearing : "hearings"
    Courtroom ||--o{ Hearing : "hosts"
    Hearing ||--o{ HearingParticipant : "attendees"

    Case ||--o{ Document : "attaches"
    Document ||--o{ DocumentVersion : "revisions"
    Document ||--o{ DocumentApproval : "approvals"
    Document ||--o{ DocumentAccessLog : "access_logs"

    Case ||--o{ Task : "tracks"
    Task ||--o{ TaskDependency : "depends_on"
    Case ||--o{ LegalDeadline : "deadlines"
    LegalDeadline ||--o{ DeadlineReminder : "reminders"

    Organization ||--o{ IntakeRequest : "intakes"
    IntakeRequest ||--o{ ConflictCheck : "screens"
    ConflictCheck ||--o{ ConflictCheckResult : "matches"

    Client ||--o{ FeeAgreement : "agreements"
    Client ||--o{ Invoice : "billed"
    Invoice ||--o{ InvoiceItem : "items"
    Invoice ||--o{ Payment : "payments"
    Invoice ||--o{ Refund : "refunds"
    Case ||--o{ Expense : "expenses"
    Organization ||--o{ AuditLog : "audits"
```

---

## 4. Multi-Tenant DB Protection & Prisma Strategy

- **Defense in Depth**: Application-level filtering alone is insufficient. LEXFLOW combines:
  1. **Composite Tenant Foreign Keys**: `(organizationId, childTargetId)` guarantees PostgreSQL rejects any cross-tenant FK insert/update at the DB engine level.
  2. **Mandatory Repository Context**: Every repository method requires `organizationId` from `req.auth`.
  3. **Optional PostgreSQL RLS (R2/R3)**: Inside `prisma.$transaction`, set `SET LOCAL app.tenant_id = '<orgId>'` (transaction-scoped so PgBouncer/connection pooling never leaks tenant state across requests).
  4. **Background Workers & Super-Admin**: BullMQ payloads always carry `organizationId` and are validated before running queries. `SUPER_ADMIN` queries platform metadata only without tenant bypass on legal documents.
- **Prisma & Raw SQL Migrations**:
  - Prisma generates standard tables, enums, indexes, and composite FKs.
  - Custom SQL migration files (`prisma migrate dev --create-only`) add PostgreSQL `BEFORE UPDATE` and `BEFORE DELETE` triggers on `audit_logs` and `document_access_logs` (`RAISE EXCEPTION 'append-only'`).
  - **Seed Strategy**: Idempotent `prisma/seed.ts` seeds global `Permission`s, `CourtType`s, sample Indian courts, and **strictly synthetic** demo firm/client/case data for development and test suites.
