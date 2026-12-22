# User Roles & Permissions Matrix — LEXFLOW

**Authorization Rule**: Frontend route/UI hiding is **never** a security boundary. Every permission, organization boundary (`organizationId`), branch boundary (where configured), and object-level restriction (e.g., `CLIENT_PORTAL` or assigned-matter rules) **must be enforced server-side**.

> **Release 1 implementation (verified 2026-12-22):** the enforced permission catalog (36 keys; 39 since the billing keys `time:write`, `billing:read` and `billing:manage` were added on 2026-12-23) and the grants of the 12 implemented system roles live in `packages/shared/src/permissions.ts`; they are seeded for every firm and enforced server-side. §3 lists them key by key and is authoritative where it differs from §1–§2, which also describe later releases. Not implemented in Release 1: `SUPER_ADMIN` (platform administration), `CLIENT` (a CRM record, not a login), branch scoping (`BRANCH_MANAGER` currently sees firm-wide data; branch scoping is Release 3), and every key marked *(planned)* in §2. `CLIENT_PORTAL_USER` exists with no permissions until the client portal (Release 3).

---

## 1. Complete Role Catalog (14 Roles Across 5 Tiers)

### A. SaaS Platform Administration
| Role Key | Display Name | Responsibilities | Accessible Modules | Permitted / Restricted Actions | Data Visibility & Boundaries |
| --- | --- | --- | --- | --- | --- |
| `SUPER_ADMIN` | Super Administrator | Platform operations, tenant provisioning, system health, suspension of abusive orgs | Platform Admin, Org Directory, Health/Jobs | **Permitted**: Manage org lifecycle, system templates, platform health. **Restricted**: Must not read confidential client documents/notes without explicit audited support consent. | Cross-org platform metadata only; tenant legal data isolated. |

### B. Law Firm Administration
| Role Key | Display Name | Responsibilities | Accessible Modules | Permitted / Restricted Actions | Data Visibility & Boundaries |
| --- | --- | --- | --- | --- | --- |
| `ORG_OWNER` | Organization Owner | Full legal firm governance, billing, roles, branches, audit logs, integrations | All Firm Modules (A–P, R, S) | **Permitted**: Full control within own org, delete/archive org settings, approve refunds/roles. **Restricted**: Cannot access other orgs; cannot alter/delete `AuditLog`. | Full firm-wide visibility within `organizationId`. |
| `ORG_ADMIN` | Organization Administrator | Daily firm operations, member invites, branch setup, intake, reports | B–P, R | **Permitted**: Manage users, branches, clients, cases, billing oversight, integrations. **Restricted**: Cannot remove `ORG_OWNER` or alter `AuditLog`. | Full firm-wide visibility within `organizationId`. |
| `BRANCH_MANAGER` | Office / Branch Manager | Oversee operations, staff, hearings & billing for assigned office/branch | B (Branch), C–O (Branch-scoped) | **Permitted**: Manage branch staff, cases, hearings, tasks, branch reports. **Restricted**: Cannot change org-wide billing/roles or view other branches if branch-restricted. | Scoped to `organizationId` + assigned `branchId`. |

### C. Legal Professionals
| Role Key | Display Name | Responsibilities | Accessible Modules | Permitted / Restricted Actions | Data Visibility & Boundaries |
| --- | --- | --- | --- | --- | --- |
| `SENIOR_ADVOCATE` | Senior Advocate / Partner | Lead litigation strategy, approve documents, decide conflict checks, mentor associates | C–K, M, O, R, S | **Permitted**: Full matter access, `documents:approve`, `conflicts:review`, assign lawyers, publish client-visible notes/docs. **Restricted**: Cannot manage org billing settings or delete `AuditLog`. | Firm-wide or assigned matters per org policy within `organizationId`. |
| `LAWYER` | Advocate / Lawyer | Handle assigned cases, court appearances, hearings, deadlines, drafting, notes | C–K, M, O, R, S | **Permitted**: Create/edit assigned cases, schedule hearings, upload docs, log expenses, manage tasks. **Restricted**: Cannot approve partner-gated docs, manage org roles, or view firm-wide financial reports. | Assigned matters (or firm-visible cases if org permits) within `organizationId`. |
| `ASSOCIATE` | Associate Lawyer | Assist lead advocates with drafting, research, hearings, deadlines & tasks | C–K, M, R, S | **Permitted**: Draft docs/versions, update case notes/hearings, log tasks/expenses. **Restricted**: Cannot archive cases, approve final docs, or reveal masked PII without permission. | Assigned matters within `organizationId`. |
| `PARALEGAL` | Paralegal | Case preparation, client intake, filing checklists, hearing diary, draft uploads | C, E–K, M, R | **Permitted**: Create/update intake & client profiles, upload draft docs, update hearing diary, complete tasks. **Restricted**: Cannot delete docs, approve docs, issue invoices, or access audit logs. | Assigned matters / branch within `organizationId` (design). **Release 1:** all firm matters (`cases:read_all`). |

### D. Operations
| Role Key | Display Name | Responsibilities | Accessible Modules | Permitted / Restricted Actions | Data Visibility & Boundaries |
| --- | --- | --- | --- | --- | --- |
| `CASE_MANAGER` | Case Manager | Coordinate matter assignments, deadlines, hearing conflicts, workload balancing | C–G, I–M, O | **Permitted**: Assign lawyers/tasks, resolve scheduling conflicts, track deadlines, view workload reports. **Restricted**: Cannot alter legal notes as counsel, approve docs, or manage RBAC. | Firm/branch matters within `organizationId`. |
| `INTAKE_STAFF` | Receptionist / Intake Staff | Handle public inquiries, client intake questionnaires, blacklist checks | C, L, M | **Permitted**: Create/triage intakes, check duplicates/blacklist, update contact info. **Restricted**: Cannot decide ethical conflict checks, view case strategy notes, or access billing/docs. | Intake queue & basic client contact records within `organizationId`. |
| `ACCOUNTANT` | Accountant | Manage fee agreements, INR invoices, expenses, payments, refunds & financial reports | C (Billing), N (Billing), O (Financial) | **Permitted**: Create/issue invoices, record payments, process refunds (if approved), export financial reports. **Restricted**: Cannot view confidential case notes, legal strategy docs, or audit logs. | Billing/client financial records within `organizationId`. |
| `GENERAL_STAFF` | General Staff | Clerical support, scanning/filing logistics, assigned administrative tasks | I (Tasks), M (Own), F (Read) | **Permitted**: View/update assigned tasks and own notifications. **Restricted**: No access to client PII, case documents, billing, or admin settings. | Own assigned tasks only within `organizationId`. |

### E. External Users
| Role Key | Display Name | Responsibilities | Accessible Modules | Permitted / Restricted Actions | Data Visibility & Boundaries |
| --- | --- | --- | --- | --- | --- |
| `CLIENT` | Client (Non-Portal Record) | Represented individual or corporate entity tracked in CRM | None (unless granted portal access) | **Permitted**: Submits public intake/inquiry forms. **Restricted**: No authenticated app login unless provisioned as `CLIENT_PORTAL_USER`. | N/A |
| `CLIENT_PORTAL_USER` | Client Portal User | View authorized matter progress, shared documents, upcoming hearings & own invoices | Q (Client Portal) | **Permitted**: Read linked cases, download `isClientVisible` approved docs, read `isClientVisible` notes, view/download own invoices. **Restricted**: `403` on all internal firm modules, notes, conflict checks, and other clients. | Strictly `organizationId` + own `clientId` + `isClientVisible = true`. |

---

## 2. Granular Permission Matrix

| Permission Key | `ORG_OWNER` | `ORG_ADMIN` | `BRANCH_MGR` | `SR_ADVOCATE` | `LAWYER` | `ASSOCIATE` | `PARALEGAL` | `CASE_MANAGER` | `INTAKE` | `ACCOUNTANT` | `STAFF` | `CLIENT_PORTAL` |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `org:manage`, `roles:manage` | Yes | `org:manage` only | — | — | — | — | — | — | — | — | — | — |
| `branches:manage` *(planned)* | Yes | Yes | Own | — | — | — | — | — | — | — | — | — |
| `users:invite`, `users:manage` | Yes | Yes | Branch | — | — | — | — | — | — | — | — | — |
| `clients:read`, `clients:write` | Yes | Yes | Branch | Yes | Yes | Read | Yes | Yes | Yes | Read | — | Own *(planned)* |
| `clients:pii_reveal` | Yes | Yes | — | Yes | — | — | — | — | — | — | — | — |
| `intakes:manage`, `blacklist:manage` *(planned)* | Yes | Yes | Branch | Read | — | — | Yes | Yes | Yes | — | — | — |
| `conflicts:review` *(planned; the built conflict search `POST /conflicts/check` needs only `clients:read`, see §6)* | Yes | Yes | — | Yes | Run | — | Run | — | — | — | — | — |
| `cases:read_all` / `cases:write` | Yes | Yes | Branch | Yes | Assigned | Assigned | Yes | Yes | — | Metadata (read all, no write) | — | Own *(planned)* |
| `cases:archive` | Yes | Yes | — | Yes | — | — | — | — | — | — | — | — |
| `courts:manage`, `hearings:write` | Yes | Yes | Branch | Yes | Yes | `hearings:write` only | `hearings:write` only | Yes | — | — | — | Own Read *(planned)* |
| `deadlines:write`, `deadlines:verify` *(planned)* | Yes | Write | Write | Yes | Yes | Write | Write | Write | — | — | — | — |
| `documents:write`, `documents:download` | Yes | Yes | Branch | Yes | Yes | Yes | Yes | — | — | — | — | Shared *(planned)* |
| `documents:approve` *(planned)* | Yes | — | — | Yes | — | — | — | — | — | — | — | — |
| `notes:write`, `notes:publish_client` | Yes | Read | Read | Yes | Yes | Internal | Internal | — | — | — | — | — |
| `tasks:read`, `tasks:write` | Yes | Yes | Branch | Yes | Yes | Yes | Yes | Yes | Own | Own | Own | — |
| `time:write` (log time & expenses) | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes | — | — | — | — |
| `billing:read` (invoices, payments, statements, firm's time) | Yes | Yes | Yes | Yes | — | — | — | — | — | Yes | — | — *(portal invoices planned, R3)* |
| `billing:manage` (draft/issue/cancel invoices, payments, settings) | Yes | Yes | — | — | — | — | — | — | — | Yes | — | — |
| `reports:read`, `exports:run` *(exports planned)* | Yes | Yes | Branch | Case | Own | `reports:read` | `reports:read` | Workload | — | Financial | — | — |
| `audit:read` | Yes | Yes | — | — | — | — | — | — | — | — | — | — |

---

## 3. Release 1 Permission Keys (implemented)

Generated from `packages/shared/src/permissions.ts` (2026-12-22). `cases:read` without `cases:read_all` means assigned matters only; `tasks:read` without `tasks:read_all` means own tasks only. Custom roles created by a firm can combine any of these keys.

| Permission key | Held by (system roles) |
| --- | --- |
| `org:read` | `ORG_OWNER`, `ORG_ADMIN`, `BRANCH_MANAGER`, `SENIOR_ADVOCATE`, `LAWYER`, `ASSOCIATE`, `PARALEGAL`, `CASE_MANAGER`, `INTAKE_STAFF`, `ACCOUNTANT`, `GENERAL_STAFF` |
| `org:manage` | `ORG_OWNER`, `ORG_ADMIN` |
| `users:read` | `ORG_OWNER`, `ORG_ADMIN`, `BRANCH_MANAGER`, `SENIOR_ADVOCATE`, `LAWYER`, `ASSOCIATE`, `PARALEGAL`, `CASE_MANAGER`, `INTAKE_STAFF`, `ACCOUNTANT` |
| `users:invite` | `ORG_OWNER`, `ORG_ADMIN`, `BRANCH_MANAGER` |
| `users:manage` | `ORG_OWNER`, `ORG_ADMIN` |
| `roles:read` | `ORG_OWNER`, `ORG_ADMIN` |
| `roles:manage` | `ORG_OWNER` only |
| `clients:read` | `ORG_OWNER`, `ORG_ADMIN`, `BRANCH_MANAGER`, `SENIOR_ADVOCATE`, `LAWYER`, `ASSOCIATE`, `PARALEGAL`, `CASE_MANAGER`, `INTAKE_STAFF`, `ACCOUNTANT` |
| `clients:write` | `ORG_OWNER`, `ORG_ADMIN`, `BRANCH_MANAGER`, `SENIOR_ADVOCATE`, `LAWYER`, `PARALEGAL`, `CASE_MANAGER`, `INTAKE_STAFF` |
| `clients:archive` | `ORG_OWNER`, `ORG_ADMIN`, `SENIOR_ADVOCATE` |
| `clients:pii_reveal` | `ORG_OWNER`, `ORG_ADMIN`, `SENIOR_ADVOCATE` |
| `lawyers:read` | `ORG_OWNER`, `ORG_ADMIN`, `BRANCH_MANAGER`, `SENIOR_ADVOCATE`, `LAWYER`, `ASSOCIATE`, `PARALEGAL`, `CASE_MANAGER` |
| `lawyers:manage` | `ORG_OWNER`, `ORG_ADMIN`, `SENIOR_ADVOCATE` |
| `cases:read` | `ORG_OWNER`, `ORG_ADMIN`, `BRANCH_MANAGER`, `SENIOR_ADVOCATE`, `LAWYER`, `ASSOCIATE`, `PARALEGAL`, `CASE_MANAGER`, `ACCOUNTANT` |
| `cases:read_all` | `ORG_OWNER`, `ORG_ADMIN`, `BRANCH_MANAGER`, `SENIOR_ADVOCATE`, `PARALEGAL`, `CASE_MANAGER`, `ACCOUNTANT` |
| `cases:write` | `ORG_OWNER`, `ORG_ADMIN`, `BRANCH_MANAGER`, `SENIOR_ADVOCATE`, `LAWYER`, `ASSOCIATE`, `PARALEGAL`, `CASE_MANAGER` |
| `cases:assign` | `ORG_OWNER`, `ORG_ADMIN`, `BRANCH_MANAGER`, `SENIOR_ADVOCATE`, `CASE_MANAGER` |
| `cases:archive` | `ORG_OWNER`, `ORG_ADMIN`, `SENIOR_ADVOCATE` |
| `courts:read` | `ORG_OWNER`, `ORG_ADMIN`, `BRANCH_MANAGER`, `SENIOR_ADVOCATE`, `LAWYER`, `ASSOCIATE`, `PARALEGAL`, `CASE_MANAGER` |
| `courts:manage` | `ORG_OWNER`, `ORG_ADMIN`, `BRANCH_MANAGER`, `SENIOR_ADVOCATE`, `LAWYER`, `CASE_MANAGER` |
| `hearings:read` | `ORG_OWNER`, `ORG_ADMIN`, `BRANCH_MANAGER`, `SENIOR_ADVOCATE`, `LAWYER`, `ASSOCIATE`, `PARALEGAL`, `CASE_MANAGER` |
| `hearings:write` | `ORG_OWNER`, `ORG_ADMIN`, `BRANCH_MANAGER`, `SENIOR_ADVOCATE`, `LAWYER`, `ASSOCIATE`, `PARALEGAL`, `CASE_MANAGER` |
| `documents:read` | `ORG_OWNER`, `ORG_ADMIN`, `BRANCH_MANAGER`, `SENIOR_ADVOCATE`, `LAWYER`, `ASSOCIATE`, `PARALEGAL` |
| `documents:write` | `ORG_OWNER`, `ORG_ADMIN`, `BRANCH_MANAGER`, `SENIOR_ADVOCATE`, `LAWYER`, `ASSOCIATE`, `PARALEGAL` |
| `documents:download` | `ORG_OWNER`, `ORG_ADMIN`, `BRANCH_MANAGER`, `SENIOR_ADVOCATE`, `LAWYER`, `ASSOCIATE`, `PARALEGAL` |
| `documents:delete` | `ORG_OWNER`, `ORG_ADMIN`, `SENIOR_ADVOCATE` |
| `documents:read_private` | `ORG_OWNER`, `ORG_ADMIN`, `SENIOR_ADVOCATE` |
| `documents:publish_client` | `ORG_OWNER`, `SENIOR_ADVOCATE` |
| `notes:read` | `ORG_OWNER`, `ORG_ADMIN`, `BRANCH_MANAGER`, `SENIOR_ADVOCATE`, `LAWYER`, `ASSOCIATE`, `PARALEGAL` |
| `notes:write` | `ORG_OWNER`, `SENIOR_ADVOCATE`, `LAWYER`, `ASSOCIATE`, `PARALEGAL` |
| `notes:publish_client` | `ORG_OWNER`, `SENIOR_ADVOCATE`, `LAWYER` |
| `tasks:read` | `ORG_OWNER`, `ORG_ADMIN`, `BRANCH_MANAGER`, `SENIOR_ADVOCATE`, `LAWYER`, `ASSOCIATE`, `PARALEGAL`, `CASE_MANAGER`, `INTAKE_STAFF`, `ACCOUNTANT`, `GENERAL_STAFF` |
| `tasks:read_all` | `ORG_OWNER`, `ORG_ADMIN`, `BRANCH_MANAGER`, `SENIOR_ADVOCATE`, `CASE_MANAGER` |
| `tasks:write` | `ORG_OWNER`, `ORG_ADMIN`, `BRANCH_MANAGER`, `SENIOR_ADVOCATE`, `LAWYER`, `ASSOCIATE`, `PARALEGAL`, `CASE_MANAGER`, `INTAKE_STAFF`, `ACCOUNTANT`, `GENERAL_STAFF` |
| `time:write` *(2026-12-23)* | `ORG_OWNER`, `ORG_ADMIN`, `BRANCH_MANAGER`, `SENIOR_ADVOCATE`, `LAWYER`, `ASSOCIATE`, `PARALEGAL`, `CASE_MANAGER` |
| `billing:read` *(2026-12-23)* | `ORG_OWNER`, `ORG_ADMIN`, `BRANCH_MANAGER`, `SENIOR_ADVOCATE`, `ACCOUNTANT` |
| `billing:manage` *(2026-12-23)* | `ORG_OWNER`, `ORG_ADMIN`, `ACCOUNTANT` |
| `reports:read` | `ORG_OWNER`, `ORG_ADMIN`, `BRANCH_MANAGER`, `SENIOR_ADVOCATE`, `LAWYER`, `ASSOCIATE`, `PARALEGAL`, `CASE_MANAGER`, `ACCOUNTANT` |
| `audit:read` | `ORG_OWNER`, `ORG_ADMIN` |

## 4. Granting rule (enforced 2026-12-22)

A member can hand out only what they hold themselves. `assertGrantable` in `backend/src/modules/roles/roles.service.ts` applies this to inviting, changing a member's role, suspending or reactivating a member, resending or revoking an invitation, and creating or editing a custom role:

- every permission of the target role (and, for changes to an existing member, of the member's current role) must be held by the actor;
- the `ORG_OWNER` role can be given only by an Owner;
- authoring permissions (`notes:write`, `notes:publish_client`, `documents:publish_client`) are exempt only for actors holding `users:manage`, so an Org Admin can invite advocates although admins do not author notes. A Branch Manager has no such exemption, so a Branch Manager can invite Case Managers and Intake Staff but not Lawyers, Associates or Paralegals (decisions PERM-D1 and PERM-D2 in `docs/audit/LEXFLOW_PERMISSION_MATRIX.md`, awaiting owner confirmation);
- custom roles get no exemption: whoever creates or edits one must hold every key in it.

Tests: `backend/test/privilege-escalation.test.ts`. The full role × permission matrix is in `docs/audit/LEXFLOW_PERMISSION_MATRIX.md`.

## 5. Document intelligence and AI answers (2026-12-22)

No new permission keys. Existing keys apply, plus one rule that is not a permission:

| Action | Needs |
|---|---|
| See reading status, search document text, list or open stored AI answers | `cases:read` + `documents:read`, and access to the matter |
| Chronology, record check | `cases:read`, and access to the matter |
| Ask a question of the documents | `cases:read` + `documents:read`, matter access, and both firm opt-ins (assistant + document text) |
| Ask for a document to be read again | `documents:read` + `documents:write`, and access to the document |
| Approve or reject an AI answer | `cases:write`, write access to the matter, **and an active advocate profile** (a Paralegal or Case Manager with `cases:write` cannot) |

Text is drawn only from documents the member may open, so PRIVATE files stay with their uploader and holders of `documents:read_private`. A stored answer is shown only to members who can open every document it quotes.

## 6. Billing and conflict search (backend built 2026-12-23, not yet committed; UI in progress)

Three keys were added (`packages/shared/src/permissions.ts`, migration `20261224090000_billing`). Existing firms receive them on their system roles only after an operator runs `backend/scripts/sync-system-roles.ts`.

| Action | Needs |
|---|---|
| Log time or an expense | `time:write`, plus write access to the matter (archived matters take no new time) |
| See time and expenses | Own rows: `time:write` or `billing:read`. Colleagues' rows: `billing:read`, and only on matters the member can open unless they also hold `cases:read_all` |
| Edit or delete time or an expense | The author with `time:write`, or a holder of `billing:manage`; never once it is on an invoice. Setting a rate on an entry needs `billing:manage` |
| See invoices, receipts, the client statement, the CSV register, billing settings | `billing:read`. Without `cases:read_all`: only invoices on matters the member is assigned to, plus client-level invoices (no matter); the statement is marked `partial: true` |
| Firm billing summary (`GET /billing/summary`) | `billing:read`. It is a firm-wide aggregate (totals, ageing, top debtors by name), not filtered by matter access |
| Draft, edit, issue or cancel invoices, record or void payments, change billing settings | `billing:read` + `billing:manage` |
| Conflict-of-interest search (`POST /conflicts/check`) | `clients:read`. Matches on matters the member cannot open are shown as restricted, with no matter or client detail |

`billing:read` is a finance permission, not a licence to read every matter. Every built-in role that holds it also holds `cases:read_all`, so the matter filter matters only for custom roles. Bank details are kept out of the audit trail: `billing.settings_update` records `'(set)'` in their place.

Effect of the grant rule (§4): a Branch Manager does not hold `billing:manage`, so they can no longer invite or assign the Accountant role.
