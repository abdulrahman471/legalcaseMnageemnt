# Target Technical Architecture — LEXFLOW

## 1. Architectural Style: Modular Monolith in a Monorepo

LEXFLOW adopts a **pnpm workspaces monorepo** containing a decoupled **React + TypeScript SPA** (`frontend/`) and a **Node.js + Express + TypeScript Modular Monolith** (`backend/`) backed by **PostgreSQL + Prisma ORM** and **Redis + BullMQ**.

### Why Modular Monolith (Not Microservices, Not Adonis/Django/PHP)
- **Single consistent stack**: Eliminates cross-language drift across frontend, backend, validation (shared Zod concepts), and testing.
- **Transactional integrity**: Matter conversion (intake -> client -> case -> party -> event) and billing updates (payment -> invoice balance) require ACID PostgreSQL transactions across domains.
- **Future extraction path**: Strict module isolation (`routes -> controller -> service -> repository`) allows extracting heavy workloads (e.g., OCR, BullMQ workers, AI RAG service) into separate worker containers without rewriting core business logic.

---

## 2. Monorepo Structure

```text
lexflow-legal-case-management/
├── frontend/                   # React + TypeScript + Vite + Tailwind + shadcn/ui
│   └── src/
│       ├── app/                # Providers (QueryClient, Router, Theme, Auth)
│       ├── components/         # Shared UI primitives & data-table/dialog patterns
│       ├── features/           # Domain-owned slices (auth, clients, cases, hearings, etc.)
│       ├── hooks/              # Shared React hooks
│       ├── layouts/            # Firm AppShell, AuthLayout, ClientPortalLayout
│       ├── lib/                # Typed API client, Zod helpers, INR/date formatters
│       ├── routes/             # Role & permission guarded routes
│       └── types/              # Frontend DTOs
├── backend/                    # Node.js + Express + TypeScript + Prisma
│   ├── prisma/                 # schema.prisma, migrations/, seed.ts
│   └── src/
│       ├── config/             # Startup Zod env validation, logger, storage, Redis
│       ├── middleware/         # Auth JWT, Tenant Context, RBAC Guard, Rate Limit, Error Handler
│       ├── modules/            # 6-file vertical domain modules
│       ├── jobs/               # BullMQ queues & workers (reminders, exports, webhooks)
│       ├── integrations/       # Optional adapters (SMTP, MS Graph, SharePoint, Slack, Twilio)
│       ├── shared/             # Base error classes, audit emitter, pagination, crypto
│       ├── app.ts
│       └── server.ts
├── docs/                       # 18+ Architecture, Audit, DB, API, Security & Test docs
├── infra/                      # Docker Compose (PG, Redis, MinIO, Mailpit) & deploy configs
├── scripts/                    # Verification, OpenAPI export & DB helper scripts
├── .github/workflows/          # CI/CD (typecheck, lint, test, build)
├── AGENTS.md
└── .env.example
```

---

## 3. Backend 6-File Module Contract

Every module under `backend/src/modules/<module>/` separates responsibilities strictly:
1. `<module>.routes.ts` — Express router, `requireAuth`, `requirePermission(...)`, `validate(zodSchema)`.
2. `<module>.controller.ts` — Extracts validated `params`/`query`/`body` + `req.auth`; returns `{ success: true, data, meta }`. **Zero Prisma/SQL imports.**
3. `<module>.service.ts` — Business rules, conflict/duplicate checks, `$transaction` coordination, `AuditService.log(...)`, optional job enqueueing.
4. `<module>.repository.ts` — Prisma ORM queries always scoped by `organizationId`.
5. `<module>.validation.ts` — Zod schemas for request validation.
6. `<module>.types.ts` — Strict TypeScript interfaces and DTOs.

---

## 4. Infrastructure & Local Independence

- **Core Local Stack**: PostgreSQL 17 + local private disk vault (`./uploads`). Core auth, RBAC, clients, cases, hearings, documents, tasks, billing, and audit run **without Redis or paid third-party APIs** (when `REDIS_URL` is absent or disabled in local mode, background queues gracefully no-op or run synchronously where safe).
- **Full Async Stack**: Docker Compose adds Redis 7 (BullMQ reminders, export jobs, retry queues), MinIO (local S3-compatible object storage), and Mailpit (local SMTP testing inbox).
