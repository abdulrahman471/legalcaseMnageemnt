# Prioritized Implementation Roadmap — LEXFLOW

> **2026-12-22 reconciliation:** The prioritized, dependency-ordered work list now lives in [roadmap/IMPLEMENTATION_BACKLOG.md](roadmap/IMPLEMENTATION_BACKLOG.md).
> - That backlog maps the Master Product Vision's Phases 0–10 and Releases 1–4 onto the levels below.
> - Release 4 (production SaaS: subscriptions, metering, webhooks, production gate) is split out of Level 3.
> - Phase 12's "PII Reveal" and "Audit UI" already exist in Release 1 and need no further work there.
> - Pulled forward into Release 1 from Level 3 / Phase 13: Playwright E2E specs (`frontend/e2e/`) and the CI workflow (`.github/workflows/ci.yml`) were written 2026-12-22 (CI has not yet run on GitHub), and the first backup-and-restore drill was done 2026-12-22 ([operations/BACKUP_AND_RESTORE_RUNBOOK.md](operations/BACKUP_AND_RESTORE_RUNBOOK.md)). Hosted DR remains a later item.

> **2026-12-23 update (uncommitted working tree):** parts of Level 2 / Phase 9 were pulled forward as Stage 4 of the master execution programme.
> - **Billing backend built and tested:** time entries, expenses and disbursements, GST invoices (CGST+SGST, IGST, reverse charge, no GST) numbered `PREFIX/FY/NNNN` per April–March year, payments with `RCPT/FY/NNNN` receipts and voids, client statements, a firm summary and a CSV invoice register. Migration `20261224090000_billing`; modules `time` and `billing`; permissions `time:write`, `billing:read`, `billing:manage`.
> - **Conflict-of-interest search built and tested:** `POST /conflicts/check`, without stored decisions.
> - **Still open:** the web UI for both is in progress. Fee agreements, retainers, refunds, PDF invoices, payment gateways, intake, and stored conflict decisions are not built.

## 1. Product Levels & Definition of Done

### LEVEL 1 — Release 1: Working Legal Management MVP *(Phases 4–8 Core)*
- **Scope**: Authentication (register, login, logout, email verification, password reset, sessions), organization isolation, RBAC & memberships, clients, lawyers/staff, cases (configurable lifecycle & `CaseParty`), court directory, hearings & calendar (with conflict detection), private document uploads & permissions, tasks/Kanban, notes & timeline, real-DB dashboard, immutable audit logging, search & pagination.
- **DB**: `organizations`, `organization_memberships`, `users`, `user_sessions`, `roles`, `permissions`, `role_permissions`, `clients`, `lawyer_profiles`, `courts`, `cases`, `case_parties`, `case_lawyers`, `case_notes`, `case_events`, `hearings`, `documents`, `document_versions`, `document_access_logs`, `tasks`, `audit_logs`.
- **DoD**: Backend starts, migrations run, frontend builds & connects to `/api/v1/`, auth/RBAC/tenant isolation/CRUD Vitest + Supertest suites pass.

### LEVEL 2 — Release 2: Complete Legal Operations *(Phases 7–11 Core)*
- **Scope**: Client intake & conflict screening, legal deadlines & limitation tracker, BullMQ notifications & reminders, fee agreements, INR invoices/expenses/partial payments/refunds/PDF, CSV/Excel/PDF reports, advanced workload management.
- **DoD**: Transactional billing & intake conversion verified, async job tests pass, real PostgreSQL analytics verified, role matrix tested.

### LEVEL 3 — Release 3: Advanced Legal SaaS & AI *(Phases 10–14)*
- **Scope**: Restricted Client Portal, document versioning & partner approval workflows, multi-office branches, optional integrations (SMTP, MS Graph, SharePoint, Slack, Twilio, Webhooks), legal research library, advanced analytics, backup/DR drills, plus Phase 14 AI capabilities (OCR, summarization, org-isolated RAG search, hearing prep assistant with human-review gate).
- **DoD**: Client portal isolation verified (`403` on internal data), optional integrations fail safely when unconfigured, Playwright E2E + CI pipeline green, AI retrieval strictly org-isolated.

---

## 2. Execution Phases (0 – 14)

- **Phases 0–3** *(Completed in Audit)*: Workspace audit, 3-repo forensic analysis, traceability matrix, gap analysis, 18-doc blueprint, `infra/docker-compose.yml` proposal, monorepo skeleton.
- **Phase 4**: Frontend & Backend Foundation (`pnpm` workspaces, React/Vite/Tailwind/shadcn, Express/TS/Zod/Prisma, Docker PG+Redis, `/api/v1/health`).
- **Phase 5 (Vertical Slice 1)**: Database + Auth + Organization Isolation + RBAC + **Client Registration** + Tests.
- **Phase 6**: Clients (CRM + Conflict Check), Lawyers/Staff, Cases (Lifecycle + Parties).
- **Phase 7**: Courts, Hearings (Outcomes + Conflict Detection), Deadlines & Case Timelines.
- **Phase 8**: Private Document Vault (Versions + Approvals), Notes & Tasks (Kanban).
- **Phase 9**: Fee Agreements, INR Invoices, Expenses, Payments & PDF Invoices. *(2026-12-23: time, expenses, GST invoices and payments: backend built, UI in progress; fee agreements and PDF invoices not built.)*
- **Phase 10**: BullMQ Notifications, Client Intake & Blacklist, Optional External Integrations & Webhooks.
- **Phase 11**: Executive/Lawyer/Client Dashboards, Global Search, CSV/PDF Reporting & Exports.
- **Phase 12**: Security & Audit Hardening (2FA, PII Reveal, Audit UI, Retention, Rate Limits).
- **Phase 13**: Full QA (Playwright E2E, Security Tests), Docker Production Build & GitHub Actions CI/CD.
- **Phase 14**: AI-Powered Legal Assistance (OCR, Summarization, Org-Scoped RAG, Hearing Prep).
