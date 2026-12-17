# System Architecture — LEXFLOW

## 1. High-Level Architecture

LEXFLOW uses one consistent monorepo architecture (no Django, PHP, or AdonisJS):

```text
+-----------------------------------+        HTTPS / REST JSON        +------------------------------------+
|            Frontend               | ------------------------------> |              Backend               |
|  React + TypeScript + Vite        |                                 |  Node.js + Express + TypeScript    |
|  Tailwind CSS + shadcn/ui         | <------------------------------ |  Zod Validation + RBAC Middleware  |
|  React Router + TanStack Query    |                                 |  Modular Domain Services           |
|  React Hook Form + Zod + Recharts |                                 |  Centralized Error Handling        |
+-----------------------------------+                                 +------------------------------------+
                                                                                 |               |
                                                                      Prisma ORM |               | BullMQ / S3
                                                                                 v               v
                                                                      +----------------+   +--------------+
                                                                      |   PostgreSQL   |   | Redis + S3/  |
                                                                      |  (Primary DB)  |   | Local Vault  |
                                                                      +----------------+   +--------------+
```

---

## 2. Monorepo Structure

```text
lexflow-legal-case-management/
├── frontend/               # React + TypeScript SPA
├── backend/                # Express + TypeScript + Prisma REST API
├── docs/                   # Audit, Architecture, Schema, API, Env, Security, Roadmap
├── infra/                  # Docker Compose (Postgres, Redis) & deployment manifests
├── scripts/                # Seed, verification, and operational scripts
├── .github/workflows/      # CI/CD pipelines
├── AGENTS.md
└── .env.example
```

---

## 3. Multi-Tenant Data Isolation

- Every business table carries `organizationId` (FK -> `organizations.id`).
- Authentication context injects `userId`, `organizationId`, and resolved `permissions` into `req.auth`.
- Repositories enforce `organizationId` in every query/mutation; cross-tenant IDs never leak existence.
- Multi-organization membership is supported via `organization_members`, enabling an organization switcher on the frontend.

---

## 4. Backend Modular Pattern (`backend/src/modules/`)

Modules cover all 16 business domains (A–P):
`auth`, `organizations`, `users`, `roles`, `clients`, `intakes`, `lawyers`, `courts`, `cases`, `hearings`, `documents`, `notes`, `tasks`, `billing`, `notifications`, `integrations`, `webhooks`, `reports`, `audit`, `search`.

Each backend module maintains strict separation across 6 files:
- `*.routes.ts` — Express routes, auth/permission guards, Zod validation middleware
- `*.controller.ts` — HTTP request parsing and uniform JSON response formatting
- `*.service.ts` — Business rules, transactions, tenant/permission checks, audit emission
- `*.repository.ts` — Prisma ORM queries, pagination, sorting, and database transactions
- `*.validation.ts` — Zod schemas (`params`, `query`, `body`)
- `*.types.ts` — TypeScript DTOs and filter interfaces

**Hard Rule**: Controllers never contain Prisma calls or raw SQL.

---

## 5. Optional Integrations & Async Jobs

- **BullMQ + Redis**: Asynchronous hearing/task reminders, email delivery retries, webhook ingestion, and CSV/PDF export jobs.
- **Modular Integration Adapters (Module K)**: Email/SMTP, Microsoft Graph, SharePoint, Slack, Twilio, and signed Webhooks sit behind clean adapter interfaces so the core app runs 100% locally without external API keys.
