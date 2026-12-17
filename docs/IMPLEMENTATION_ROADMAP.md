# Prioritized Implementation Roadmap — LEXFLOW

## 1. Product Levels & Definition of Done

### LEVEL 1 — Essential Working MVP *(Phases 4–8 Core)*
- **Scope**: Authentication, organizations, RBAC permissions, clients, lawyers/staff, cases (configurable lifecycle & parties), courts & hearings (conflict detection), private documents (upload/download/audit), tasks/Kanban, real-DB dashboard.
- **DB**: `organizations`, `organization_members`, `users`, `user_sessions`, `roles`, `permissions`, `role_permissions`, `clients`, `lawyers`, `courts`, `cases`, `case_parties`, `case_lawyers`, `hearings`, `documents`, `document_versions`, `document_access_logs`, `tasks`, `audit_logs`.
- **DoD**: Backend starts, migrations run, frontend builds & connects to `/api/v1/`, auth/RBAC/tenant isolation/CRUD Vitest + Supertest suites pass.

### LEVEL 2 — Complete Legal Operations *(Phases 7–11 Core)*
- **Scope**: Client intake + conflict screening, case timelines & threaded notes, statutory deadlines & limitation tracker, fee agreements, INR invoices/expenses/partial payments/PDF, BullMQ notifications/reminders, CSV/PDF reports, Audit Center.
- **DoD**: Transactional billing & intake conversion verified, async job tests pass, real PostgreSQL analytics verified, role matrix tested.

### LEVEL 3 — Advanced Firm Operations *(Phases 10–13)*
- **Scope**: Multi-office branches, workflow/approval templates, restricted Client Portal, document versioning & partner approval, global search, legal research library, optional integrations (SMTP, MS Graph, SharePoint, Slack, Twilio, Webhooks), retention policies, Docker/CI/CD deployment.
- **DoD**: Client portal isolation verified (`403` on internal data), optional integrations fail safely when unconfigured, Playwright E2E + CI pipeline green.

### LEVEL 4 — AI Capabilities *(Phase 14)*
- **Scope**: Document summarization, OCR text extraction pipeline, org-isolated RAG search, drafting assistance, hearing prep assistant.
- **DoD**: Strict `organizationId` & permission filtering on embeddings/retrieval; mandatory human-review disclaimer & UI gate.

---

## 2. Execution Phases (0 – 14)

- **Phases 0–3** *(Completed in Audit)*: Workspace audit, 3-repo forensic analysis, traceability matrix, gap analysis, 18-doc blueprint, `infra/docker-compose.yml` proposal, monorepo skeleton.
- **Phase 4**: Frontend & Backend Foundation (`pnpm` workspaces, React/Vite/Tailwind/shadcn, Express/TS/Zod/Prisma, Docker PG+Redis, `/api/v1/health`).
- **Phase 5 (Vertical Slice 1)**: Database + Auth + Organization Isolation + RBAC + **Client Registration** + Tests.
- **Phase 6**: Clients (CRM + Conflict Check), Lawyers/Staff, Cases (Lifecycle + Parties).
- **Phase 7**: Courts, Hearings (Outcomes + Conflict Detection), Deadlines & Case Timelines.
- **Phase 8**: Private Document Vault (Versions + Approvals), Notes & Tasks (Kanban).
- **Phase 9**: Fee Agreements, INR Invoices, Expenses, Payments & PDF Invoices.
- **Phase 10**: BullMQ Notifications, Client Intake & Blacklist, Optional External Integrations & Webhooks.
- **Phase 11**: Executive/Lawyer/Client Dashboards, Global Search, CSV/PDF Reporting & Exports.
- **Phase 12**: Security & Audit Hardening (2FA, PII Reveal, Audit UI, Retention, Rate Limits).
- **Phase 13**: Full QA (Playwright E2E, Security Tests), Docker Production Build & GitHub Actions CI/CD.
- **Phase 14**: AI-Powered Legal Assistance (OCR, Summarization, Org-Scoped RAG, Hearing Prep).
