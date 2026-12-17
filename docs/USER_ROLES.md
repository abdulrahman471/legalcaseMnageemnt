# User Roles & Permissions Matrix — LEXFLOW

**Authorization Rule**: Frontend route/UI hiding is **never** a security boundary. Every permission, organization boundary (`organizationId`), branch boundary (where configured), and object-level restriction (e.g., `CLIENT_PORTAL` or assigned-matter rules) **must be enforced server-side**.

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
| `PARALEGAL` | Paralegal | Case preparation, client intake, filing checklists, hearing diary, draft uploads | C, E–K, M, R | **Permitted**: Create/update intake & client profiles, upload draft docs, update hearing diary, complete tasks. **Restricted**: Cannot delete docs, approve docs, issue invoices, or access audit logs. | Assigned matters / branch within `organizationId`. |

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
| `org:manage`, `roles:manage` | Yes | Partial | — | — | — | — | — | — | — | — | — | — |
| `branches:manage` | Yes | Yes | Own | — | — | — | — | — | — | — | — | — |
| `users:invite`, `users:manage` | Yes | Yes | Branch | — | — | — | — | — | — | — | — | — |
| `clients:read`, `clients:write` | Yes | Yes | Branch | Yes | Yes | Assigned | Yes | Yes | Triage | Billing | — | Own |
| `clients:pii_reveal` | Yes | Yes | — | Yes | — | — | — | — | — | — | — | — |
| `intakes:manage`, `blacklist:manage` | Yes | Yes | Branch | Read | — | — | Yes | Yes | Yes | — | — | — |
| `conflicts:review` | Yes | Yes | — | Yes | Run | — | Run | — | — | — | — | — |
| `cases:read_all` / `cases:write` | Yes | Yes | Branch | Yes | Assigned | Assigned | Assist | Assign | — | Metadata | — | Own |
| `cases:archive` | Yes | Yes | — | Yes | — | — | — | — | — | — | — | — |
| `courts:manage`, `hearings:write` | Yes | Yes | Branch | Yes | Yes | Yes | Diary | Yes | — | — | — | Own Read |
| `deadlines:write`, `deadlines:verify` | Yes | Write | Write | Yes | Yes | Write | Write | Write | — | — | — | — |
| `documents:write`, `documents:download` | Yes | Yes | Branch | Yes | Yes | Yes | Drafts | — | — | Invoices | — | Shared |
| `documents:approve` | Yes | — | — | Yes | — | — | — | — | — | — | — | — |
| `notes:write`, `notes:publish_client` | Yes | Read | Read | Yes | Yes | Internal | Internal | — | — | — | — | — |
| `tasks:read`, `tasks:write` | Yes | Yes | Branch | Yes | Yes | Yes | Yes | Yes | Own | Own | Own | — |
| `billing:write`, `payments:record` | Yes | Read | Branch Read | Read | Expense | Expense | Expense | — | — | Yes | — | Own Read |
| `reports:read`, `exports:run` | Yes | Yes | Branch | Case | Own | — | — | Workload | — | Financial | — | — |
| `audit:read` | Yes | Limited | — | — | — | — | — | — | — | — | — | — |
