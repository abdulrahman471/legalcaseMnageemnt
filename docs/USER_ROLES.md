# User Roles & Permissions Matrix — LEXFLOW

## 1. Confirmed Target User Strategy

- **Primary Users (Phases 1–7)**: **Law firm owners, advocates/lawyers, and legal staff** operating within an `Organization` (law firm).
- **Future Extensibility ("Both, eventually")**: Role and `CaseParticipant` abstractions are designed so **external legal professionals** (briefing/arguing counsel, client representatives) and **court administration workflows** can be onboarded in later phases without breaking firm tenant boundaries.

---

## 2. Primary Law Firm Roles

| Role Key | Display Name | Scope & Responsibilities |
| --- | --- | --- |
| `FIRM_OWNER` | Managing Partner / Firm Owner | Full control over firm settings, user invitations, roles, all cases, billing, and audit logs. |
| `ADMIN` | Firm Administrator / Office Manager | Manages staff onboarding, non-restricted firm operations, billing oversight, and general scheduling (cannot override owner-only governance). |
| `LAWYER` | Advocate / Lawyer | Manages assigned (and firm-visible) cases, hearings, case notes, documents, and tasks; views case billing status. |
| `STAFF` | Paralegal / Court Clerk | Assists with client intake, filing/hearing diary updates, document uploads, and assigned tasks; restricted from sensitive financial/audit admin actions. |
| `ACCOUNTANT` | Billing & Accounts Staff | Manages invoices, expenses, payments, and financial reports; read-only access to basic client/case billing metadata. |

---

## 3. Future Extensible Roles (Planned Design Hooks)

| Role Key (Future) | Display Name | Intended Purpose |
| --- | --- | --- |
| `EXTERNAL_COUNSEL` | External / Senior Counsel | Scoped read/comment access to explicitly shared cases and hearing briefs. |
| `CLIENT_PORTAL` | Client User | Read-only portal for own case milestones, upcoming hearings, shared documents, and invoices. |
| `COURT_ADMIN` | Court / Registry Liaison | Structured cause-list & hearing status integration workflows in future court-facing expansions. |

---

## 4. High-Level Permission Matrix (Firm Roles)

| Capability | `FIRM_OWNER` | `ADMIN` | `LAWYER` | `STAFF` | `ACCOUNTANT` |
| --- | --- | --- | --- | --- | --- |
| Organization & Role Management | Full | Manage Staff | — | — | — |
| Client Profiles | Full | Full | Create / Read / Update | Create / Read / Update | Read (Billing) |
| Cases (Firm-wide vs. Assigned) | Full | Full | Full on Assigned / Read Firm | Assist Assigned | Read Metadata |
| Hearings & Cause List | Full | Full | Full | Create / Update | — |
| Documents | Full | Full | Upload / Read / Archive | Upload / Read | Invoices Only |
| Invoices & Payments | Full | Read / Issue | Read Case Billing | Log Expenses | Full |
| Tasks & Reminders | Full | Full | Full | Own / Assigned | Own |
| Audit Logs | Read | Read (Limited) | — | — | — |

*(Exact per-endpoint permissions will be finalized in Phase 2 and enforced in Phase 4.)*
