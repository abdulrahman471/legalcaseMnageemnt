# Project Overview — LEXFLOW

## 1. Vision & Scope

**LEXFLOW** is a full-stack Law Firm & Legal Case Management Platform designed primarily for **Indian law firms and courts**, serving **law firm owners, advocates/lawyers, and legal staff** today while maintaining clean role and tenant abstractions to support **external legal professionals and court administration workflows** in future iterations.

Instead of functioning as disconnected CRUD screens, LEXFLOW connects the complete legal lifecycle into one auditable workflow:

`Client Onboarding -> Case Registration -> Advocate Assignment -> Hearing Tracking -> Document Vault -> Task Execution -> Billing & Payments -> Audit Trail`

---

## 2. Architectural Inspirations

LEXFLOW is a clean, original codebase informed by studying three open-source reference projects for distinct engineering concerns:

| Reference | Primary Inspiration for LEXFLOW |
| --- | --- |
| **JuridicAI** (`gabrielmaialva33/juridicai`, MIT) | Multi-tenant law firm SaaS architecture, `organizationId` tenant isolation, RBAC, audit logging, PII awareness, PostgreSQL + Redis/BullMQ readiness. |
| **AnikaLegal Clerk** (`AnikaLegal/clerk`) | Real-world legal workflow separation, modular domain structure (accounts, cases, emails/notifications, intake), maintainable documentation and operations. |
| **Court Case Management** (`Sanjays2402/Court-Case-Management`, MIT) | End-to-end case lifecycle, hearing scheduling, case notes & timelines, dashboard metrics, search/filtering/pagination, baseline security hygiene. |

---

## 3. Target Legal Context (India-First)

LEXFLOW models Indian legal practice concepts cleanly:
- **Court Hierarchy**: District & Sessions Courts, High Courts, Supreme Court of India, and specialized Tribunals (NCLT, NCLAT, DRT, ITAT, Consumer Commissions, Arbitral Tribunals).
- **Case Identifiers**: CNR Number (16-char eCourts identifier where applicable), Case/Filing Number, Court Hall / Bench, Judge / Coram, Opposing Party & Opposing Counsel.
- **Legal Records**: Vakalatnama, Plaint / Petition, Written Statement / Counter-Affidavit, Interim Applications (IAs), Orders & Judgments, Evidence Exhibits.
- **Financials**: Indian Rupee (INR) fee structures, retainer/stage billing, court fees/stamp duty/clerkage expenses, and GST-ready invoice fields.

---

## 4. Connected Application Modules

1. **Dashboard** — Firm-wide KPIs (active cases, upcoming hearings, pending tasks, revenue/outstanding invoices, recent case activity).
2. **Client Management** — Individual & corporate client profiles, contact/KYC metadata, and full case/billing history.
3. **Case Management** — Case registration, court details, assigned advocates, categories, stages, priorities, status, and limitation/filing deadlines.
4. **Lawyer & Staff Management** — Advocate profiles, enrolment details, staff accounts, case assignments, and workload balancing.
5. **Hearing Management** — Scheduled hearings, court hall/item info, hearing outcomes, next hearing dates, and reminders.
6. **Document Management** — Secure upload, categorization, metadata tagging, preview, download, and case association.
7. **Billing & Payments** — Invoices, billable expenses, payment records, outstanding balances, and client billing history.
8. **Tasks & Notifications** — Assigned tasks, deadlines, hearing alerts, and activity feeds.
9. **Security & Audit** — RBAC permissions, organization-level isolation, controlled document access, and immutable audit logs.
