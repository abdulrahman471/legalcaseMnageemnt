# Product Requirements Document (PRD) — LEXFLOW

## 1. Functional Domains (Modules 2.1 – 2.16)

1. **Identity & Access Management (2.1)**: Registration, login, logout, bcrypt/argon2 password hashing, email verification, forgot/reset password, refresh token rotation, session management/revocation, optional TOTP 2FA, RBAC + fine-grained permissions, user invitations, account suspension, profile management, login history.
2. **Organization & Firm Administration (2.2)**: Firm onboarding, org profiles & branding, multiple branches/offices, departments, team management, org settings, subscription-ready metadata, org-specific roles, strict `organizationId` tenant isolation, org audit logs.
3. **Client Relationship Management (2.3)**: Individual & corporate clients, multiple contacts & addresses, client history, structured intake, conflict-of-interest screening, duplicate detection, communication logs, client-linked cases, restricted client portal, client consent records, status & archival.
4. **Matter & Case Management (2.4)**: Matter registration, unique internal `caseRef`, court case number, category/type, jurisdiction, court/bench, filing details, `CaseParty` (petitioners, respondents, opposing counsel), assigned advocates/team, priority, **configurable lifecycles** (e.g., `Open -> In Progress -> Pending Hearing -> Adjourned -> Judgment Reserved -> Closed`, plus outcomes `Won`, `Lost`, `Dismissed`, `Settled`, `Withdrawn`), related cases, search/filter/sort/pagination, archive/restore/reopen, CSV/PDF exports.
5. **Indian Legal Practice Workflows (2.5)**: Configurable support for Supreme Court, High Courts, District Courts, Civil, Criminal, Consumer, Family, Corporate, Tribunal (NCLT/DRT/ITAT), Arbitration matters; court/bench/judge directory; advocate enrollment ID; CNR & filing numbers; cause-list references; orders/judgments; adjournment history; statutory limitation & filing deadlines; checklists. *External court integrations must only use official supported mechanisms; never fabricate APIs.*
6. **Lawyer & Staff Management (2.6)**: Advocate profiles (bar enrollment, qualifications, practice areas, specializations), associate/paralegal/staff profiles, case & team assignments, real-DB workload & availability, assignment history, performance reports.
7. **Court & Hearing Management (2.7)**: Hearing scheduling, daily/weekly/monthly calendar views, hearing types (In-Person/Virtual/Mentioning/Arguments/Evidence), courtroom/bench, assigned advocate, hearing outcomes, adjournment reasons, next hearing date sync, rescheduling, **advocate conflict detection**, reminders, appearance tracking.
8. **Document & Evidence Management (2.8)**: Multipart upload, private vault storage (never public URLs), categories, metadata, case/client attachments, **version control & partner approval workflow**, preview/download, document permissions, search, MIME/size validation, malware-scanning adapter readiness, retention policies, soft deletion, download audit logs, evidence provenance, OCR & digital signature readiness.
9. **Legal Research & Knowledge Management (2.9)**: Internal legal research library, precedent/judgment notes, drafting templates, matter knowledge folders, citation metadata (no unauthorized proprietary database scraping).
10. **Notes, Communication & Collaboration (2.10)**: Private internal notes, explicitly authorized client-visible notes, threaded comments, `@mentions`, unified `CaseEvent` timeline, communication/email logs, internal announcements.
11. **Tasks & Workflow Automation (2.11)**: Tasks, assignments, due dates, priorities, task dependencies, recurring tasks, reminders, overdue tracking, Kanban board, workflow templates, approval workflows, task comments.
12. **Billing & Financial Management (2.12)**: Fee agreements (hourly, fixed, retainer), itemized INR invoices, GST/tax configuration, reimbursable expenses, partial payments, outstanding balances, receipts, refunds/adjustments, financial reports, PDF invoice generation. *Do not claim live payment processing unless a real gateway is configured; trust accounting requires separate specialist review.*
13. **Intake & Lead Management (2.13)**: Public inquiry forms, intake questionnaires, lead assignment, duplicate & conflict screening, approval & atomic conversion to Client + Case, follow-up tasks, org-scoped contact blacklist.
14. **Email & External Integrations (2.14)**: Optional modular adapters for SMTP/transactional email, MS Graph, SharePoint, Slack, Twilio, Webhooks, Calendar, Payment Gateways, S3 Object Storage, Sentry. Core platform must run locally without any external API keys.
15. **Dashboard & Reporting (2.15)**: Role-tailored dashboards (Executive, Lawyer, Staff, Client) powered 100% by real PostgreSQL queries; CSV & PDF exports.
16. **Security & Governance (2.16)**: Multi-tenancy, RBAC + fine-grained permissions, immutable audit trails, encryption in transit, sensitive-field masking, rate limits, CSRF/XSS/SQLi protection, upload security, retention, export/deletion, session revocation.

---

## 2. Non-Functional Requirements

- **Correctness & Transactions**: Multi-table operations execute inside `prisma.$transaction`.
- **Verification**: No feature is marked complete without working UI, API, DB persistence, RBAC/tenant isolation, validation, and automated tests.
- **Synthetic Data**: Strictly fictional data in development, tests, and demos.
