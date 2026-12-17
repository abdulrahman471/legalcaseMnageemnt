# Development Roadmap — LEXFLOW

> **Target Horizon**: ~8–12 weeks for a substantial, well-tested v1.0 release (planning estimate).  
> **Guiding Principle**: Never skip architectural boundaries or build unscheduled features out of sequence.

---

## Phase 1 — GitHub Foundation *(Current Phase)*
- [x] Confirm target legal system (Indian law firms and courts) and users (law firm owners, lawyers, staff; extensible for external/court workflows later).
- [x] Initialize `lexflow-legal-case-management` repository structure (`frontend/`, `backend/`, `docs/`, `.github/workflows/`).
- [x] Create `README.md`, `AGENTS.md`, `.gitignore`, `.env.example`, `LICENSE`, and Phase 1 documentation suite.
- [ ] Push private repository to GitHub (`main` and `develop` branches).

## Phase 2 — Requirements & UI Planning
- Finalize user personas, role permissions matrix, and Indian court/case metadata fields.
- Complete detailed functional specifications and edge cases in `docs/REQUIREMENTS.md`.
- Design application navigation, sidebar layout, and wireframes for all 9 modules.
- Finalize PostgreSQL ER diagram, indexes, constraints, and deletion policies in `docs/DATABASE_SCHEMA.md`.

## Phase 3 — Application Foundation
- Initialize React + TypeScript + Vite + Tailwind CSS + shadcn/ui + React Router + TanStack Query in `frontend/`.
- Initialize Node.js + Express + TypeScript + Zod in `backend/`.
- Configure PostgreSQL connection, Prisma ORM (`schema.prisma`), initial migration, and seed script (synthetic data only).
- Verify `/api/v1/health` end-to-end connection between frontend and backend.

## Phase 4 — Authentication & Authorization
- Firm owner registration & login (`bcrypt` password hashing, JWT access/refresh flow).
- Protected frontend routes and backend auth middleware.
- RBAC enforcement (`FIRM_OWNER`, `ADMIN`, `LAWYER`, `STAFF`, `ACCOUNTANT`).
- Strict `organizationId` tenant isolation across repositories.

## Phase 5 — Core Legal Modules
Implement sequentially (each on a `feature/*` branch, tested before merging to `develop`):
1. Client Management (`feature/client-management`)
2. Lawyer & Staff Management (`feature/lawyer-management`)
3. Case Management & Case Timeline (`feature/case-management`)
4. Hearing Management (`feature/hearing-management`)
5. Document Management (`feature/document-management`)
6. Task Management (`feature/task-management`)

## Phase 6 — Advanced Business Modules
- Firm Dashboard KPIs and recent activity feed.
- Billing, INR Invoices, Expenses, and Payment tracking.
- Notifications and upcoming hearing/task reminders (Redis/BullMQ as needed).
- Immutable Audit Log viewer for firm owners/admins.

## Phase 7 — Testing & Security Hardening
- Backend API & integration tests (Vitest / Supertest), including cross-tenant isolation & RBAC tests.
- Frontend component & E2E tests (Vitest / Playwright).
- Document download security verification, error handling review, and database constraint validation.

## Phase 8 — Deployment & CI/CD
- GitHub Actions CI workflow (lint, typecheck, test, build).
- Hosted PostgreSQL, object storage for documents, backend & frontend deployment.
- Public demo release with synthetic demonstration dataset.

## Phase 9 — AI Integration *(Post-Core Stability)*
- AI-assisted legal document summarization.
- Case document semantic search (RAG) scoped strictly by `organizationId` and user permissions.
- Hearing preparation assistant & document auto-classification.
- **Safety Gate**: All AI outputs are assistive drafts requiring review by qualified legal professionals.
