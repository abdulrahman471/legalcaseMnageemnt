# User Roles & Permissions Matrix — LEXFLOW

## 1. Role Architecture

LEXFLOW supports system-seeded default roles per organization plus custom organization roles via normalized `roles`, `permissions`, and `role_permissions` tables.

| Role Key | Display Name | Scope & Purpose |
| --- | --- | --- |
| `FIRM_OWNER` | Managing Partner / Firm Owner | Full firm governance, billing, user/role management, integrations, audit logs, and all matters. |
| `FIRM_ADMIN` | Law Firm Administrator | Manages branches, staff onboarding, intakes, settings, and operational reports (cannot remove `FIRM_OWNER`). |
| `SENIOR_ADVOCATE` | Senior Advocate / Partner | Full legal matter access, document approvals, conflict review decisions, team assignments, hearings, billing view. |
| `LAWYER` | Advocate / Associate | Manages assigned cases (and firm-visible matters per org policy), hearings, notes, documents, deadlines, tasks, expenses. |
| `PARALEGAL` | Paralegal / Legal Clerk | Assists with intake, client profiles, filing checklists, hearing diary updates, draft uploads, and assigned tasks. |
| `OFFICE_STAFF` | Office / Reception Staff | Handles public inquiries, intake triage, blacklist entries, general scheduling, and administrative tasks. |
| `ACCOUNTANT` | Billing & Finance Staff | Manages fee agreements, invoices, expenses, payments, refunds, and financial reports; limited case metadata read. |
| `CLIENT_PORTAL` | Client (Portal User) | Restricted read/comment access strictly to own linked cases, client-visible notes/documents, hearings, and invoices. |

---

## 2. Granular Permission Keys (Baseline Catalog)

- **Organizations & RBAC**: `org:read`, `org:manage`, `branches:manage`, `users:read`, `users:invite`, `users:manage`, `roles:read`, `roles:manage`
- **Clients & Intake**: `clients:read`, `clients:write`, `clients:pii_reveal`, `clients:archive`, `intakes:read`, `intakes:manage`, `conflicts:review`, `blacklist:manage`
- **Cases, Courts & Hearings**: `cases:read`, `cases:read_all`, `cases:write`, `cases:assign`, `cases:archive`, `courts:read`, `courts:manage`, `hearings:read`, `hearings:write`, `deadlines:read`, `deadlines:write`
- **Documents & Notes**: `documents:read`, `documents:write`, `documents:download`, `documents:approve`, `documents:delete`, `notes:read`, `notes:write`, `notes:publish_client`
- **Tasks & Workflows**: `tasks:read`, `tasks:write`, `workflows:manage`
- **Billing**: `billing:read`, `billing:write`, `payments:record`, `refunds:approve`, `reports:financial`
- **System, Integrations & Audit**: `reports:read`, `exports:run`, `integrations:manage`, `audit:read`

---

## 3. Role-to-Capability Summary

| Capability Area | `FIRM_OWNER` | `FIRM_ADMIN` | `SENIOR_ADVOCATE` | `LAWYER` | `PARALEGAL` | `OFFICE_STAFF` | `ACCOUNTANT` | `CLIENT_PORTAL` |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Org, Branches & Roles | Full | Users/Branches | Read | Read | — | — | — | — |
| Intake & Blacklist | Full | Full | Review | Read | Create/Triage | Create/Triage | — | — |
| Conflict Checks | Full | Full | Review/Decide | Run | Run | — | — | — |
| Clients & PII Reveal | Full | Full | Full | Read/Write (Masked) | Read/Write (Masked) | Contact Info | Billing Info | Own Profile |
| Cases & Parties | All Cases | All Cases | All / Assigned | Assigned / Firm Read | Assigned | — | Metadata | Own Linked Only |
| Hearings & Deadlines | Full | Read/Write | Full | Full | Update Diary | Read | — | Own Upcoming |
| Documents & Approval | Full + Approve | Read/Upload | Full + Approve | Upload/Download | Upload Drafts | — | Invoices | Client-Visible Only |
| Tasks & Kanban | Full | Full | Full | Full | Assigned/Case | Own/Admin | Own | — |
| Billing, Invoices & Refunds | Full | Read | Read Case | Log Expenses | Log Expenses | — | Full (Refunds gated) | Own Invoices |
| Audit Logs & Integrations | Full | Integrations | — | — | — | — | — | — |
