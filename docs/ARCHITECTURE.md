# System Architecture — LEXFLOW

## 1. High-Level Architecture

LEXFLOW uses a cleanly separated **Client–Server Monorepo** architecture:

```text
+-----------------------------------+        HTTPS / REST JSON        +------------------------------------+
|            Frontend               | ------------------------------> |              Backend               |
|  React + TypeScript + Vite        |                                 |  Node.js + Express + TypeScript    |
|  Tailwind CSS + shadcn/ui         | <------------------------------ |  Zod Validation + RBAC Middleware  |
|  React Router + TanStack Query    |                                 |  Modular Domain Services           |
+-----------------------------------+                                 +------------------------------------+
                                                                                 |               |
                                                                      Prisma ORM |               | Storage / Jobs
                                                                                 v               v
                                                                      +----------------+   +--------------+
                                                                      |   PostgreSQL   |   | Object Store |
                                                                      |  (Primary DB)  |   | Redis (P6+)  |
                                                                      +----------------+   +--------------+
```

---

## 2. Multi-Tenancy Model

Inspired by JuridicAI, every business table is scoped to an **`Organization`** (law firm / tenant) via `organizationId`:
- Authentication tokens carry `userId`, `organizationId`, and `role`.
- Middleware resolves the authenticated tenant context on every protected request.
- Repositories **must** include `organizationId` in queries and mutations so tenants can never read or mutate another firm's records.
- Even when running a single-firm demo, `organizationId` remains mandatory across the data layer.

---

## 3. Backend Modular Pattern (`backend/src/modules/`)

Inspired by AnikaLegal Clerk's domain separation, each business capability owns an isolated module:
`auth`, `users`, `organizations`, `clients`, `cases`, `lawyers`, `hearings`, `documents`, `billing`, `tasks`, `notifications`, `audit`.

Each module follows a strict **6-file responsibility split**:

| File | Responsibility | Allowed Dependencies |
| --- | --- | --- |
| `<module>.routes.ts` | Express router, auth/RBAC middleware, validation wiring | Controller, Middleware, Validation |
| `<module>.controller.ts` | Parse HTTP req (`params`, `query`, `body`), send uniform JSON response | Service, Types |
| `<module>.service.ts` | Business rules, tenant checks, cross-module orchestration, audit emission | Repository, other Services, Shared |
| `<module>.repository.ts` | Prisma queries, transactions, sorting, pagination | Prisma Client, Types |
| `<module>.validation.ts` | Zod schemas for request validation | Zod |
| `<module>.types.ts` | TypeScript interfaces, DTOs, filter types | None / Shared types |

**Hard Rule**: Controllers never import Prisma or contain SQL/database logic.

---

## 4. Frontend Feature Pattern (`frontend/src/`)

- `app/` — App shell, providers (Router, QueryClient, Auth context), global styles.
- `layouts/` — Authenticated sidebar/topbar layout, public auth layout.
- `routes/` — Route definitions and role-guarded route wrappers.
- `components/` — Reusable UI primitives (buttons, tables, modals, badges, empty states).
- `features/<feature>/` — Feature-owned API hooks, forms, tables, and views (`dashboard`, `clients`, `cases`, `lawyers`, `hearings`, `documents`, `billing`, `tasks`).
- `hooks/` — Shared React hooks (`useDebounce`, `usePagination`, etc.).
- `lib/` — Typed HTTP client, date/INR formatters, constants.
- `types/` — Shared frontend API response and entity types.

---

## 5. Future Extensibility

- **External Legal Professionals & Court Administration**: Role definitions and `CaseParticipant` / `Organization` relationships are designed so external co-counsel, clients, or court-admin views can be layered via RBAC policies without rewriting core tables.
- **Background Jobs & AI (Phases 6 & 9)**: Redis/BullMQ workers for reminders and document indexing, plus an isolated AI assistant service for document summarization and RAG search with mandatory human-in-the-loop review.
