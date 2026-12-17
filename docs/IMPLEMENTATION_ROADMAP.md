# Implementation Roadmap — LEXFLOW (Phases 0–14)

| Phase | Name | Key Deliverables & Exit Gate | Status |
| --- | --- | --- | --- |
| **Phase 0** | Existing Workspace Audit | Workspace inventory, toolchain verification, Git & remote inspection (`PROJECT_AUDIT.md`) | **Completed (This Audit)** |
| **Phase 1** | Reference Repository Analysis | Shallow-clone & verify JuridicAI, AnikaLegal Clerk, Court Case Mgmt (`REFERENCE_ANALYSIS.md`, `FEATURE_MATRIX.md`) | **Completed (This Audit)** |
| **Phase 2** | Requirements & Architecture | Complete architecture, 32-entity schema design, `/api/v1/` spec, env inventory (`docs/*.md`) | **Completed (Pending User Review)** |
| **Phase 3** | GitHub Structure & Docs | `frontend/`, `backend/`, `docs/`, `infra/`, `scripts/`, `.github/`, `AGENTS.md`, `.env.example`, Git remote `origin` | **Completed (Pending Push)** |
| **Phase 4** | Frontend & Backend Foundation | `infra/docker-compose.yml` (Postgres + Redis), React+Vite+Tailwind+shadcn/ui, Express+TS+Zod+error middleware, `/api/v1/health` | **Next** |
| **Phase 5** | Database, Auth & First Vertical Slice | Normalized Prisma schema, migrations, synthetic seed, Auth + Org Isolation + RBAC + **Client Registration**, API + UI tests | Planned |
| **Phase 6** | Clients, Lawyers & Cases | Full Client CRUD, conflict-of-interest checks, Lawyer profiles/workload, Case CRUD + configurable lifecycle + `CaseParty` | Planned |
| **Phase 7** | Courts, Hearings & Timelines | Court directory, Hearing CRUD, outcomes, adjournment/next date, conflict detection, calendar views, `CaseEvent` timeline | Planned |
| **Phase 8** | Documents, Notes & Tasks | Private document vault + versions + authorized download, threaded `CaseNote`s, Tasks + Kanban board | Planned |
| **Phase 9** | Billing & Payments | Fee structures, INR invoices, line items, expenses, partial payments, refunds, PDF generation | Planned |
| **Phase 10** | Integrations & Notifications | BullMQ + Redis jobs, in-app notifications, intake & blacklist, optional Email/MS Graph/SharePoint/Slack/Twilio/Webhooks | Planned |
| **Phase 11** | Analytics, Reporting & Exports | Real DB dashboard KPIs (Recharts), global search, CSV/PDF reports & exports | Planned |
| **Phase 12** | Security & Audit Hardening | Immutable `AuditLog` UI/API, optional 2FA, rate limits, retention policies, PII review | Planned |
| **Phase 13** | Testing & Deployment | Full Vitest/Supertest/Playwright suite, Docker production build, GitHub Actions CI/CD, deployment docs | Planned |
| **Phase 14** | AI-Powered Capabilities | Document summarization, org-scoped RAG search, hearing prep assistant (mandatory human review gate) | Planned |

---

## Proposed Exact Implementation Sequence (Next Turn After Audit Approval)

1. **Step 1 (Phase 4)**: Add `infra/docker-compose.yml` (PostgreSQL 17 + Redis 7), scaffold `backend/` (`express`, `typescript`, `prisma`, `zod`, `helmet`, `cors`, `vitest`, `supertest`) and `frontend/` (`react`, `vite`, `typescript`, `tailwindcss`, `shadcn/ui`, `react-router-dom`, `@tanstack/react-query`, `react-hook-form`, `zod`). Verify `GET /api/v1/health` and builds.
2. **Step 2 (Phase 5 — Vertical Slice 1)**: Implement core Prisma models (`Organization`, `OrganizationMember`, `User`, `Role`, `Permission`, `RolePermission`, `Client`, `AuditLog`), run initial migration + synthetic seed.
3. **Step 3 (Phase 5 — Vertical Slice 1 API & UI)**: Implement `auth`, `organizations`, `roles`, and `clients` backend modules + frontend Login/Register, Org Switcher, and Client Registration/List pages.
4. **Step 4 (Verification)**: Run typecheck, lint, Vitest + Supertest integration tests (auth, RBAC, tenant isolation, client CRUD), and frontend build; update `TEST_REPORT.md` with actual outputs.
