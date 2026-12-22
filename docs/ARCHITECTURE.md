# System Architecture & Technology Decisions — LEXFLOW

**Stage**: Gate 3 — System Architecture & Technology Decision Review  
**Source of Truth**: [PRODUCT_REQUIREMENTS.md](PRODUCT_REQUIREMENTS.md) (29 `REQ-*` specifications), [USER_ROLES.md](USER_ROLES.md) (14 roles), [FEATURE_GAP_ANALYSIS.md](FEATURE_GAP_ANALYSIS.md)  
**Architectural Style**: **Modular Monolith in a `pnpm` Workspaces Monorepo**

---

## 1. Architecture Objectives & Priorities

LEXFLOW is an India-first, multi-tenant Legal Practice Management SaaS platform. Architecture decisions are ranked by:
1. **Tenant Isolation** — Zero cross-firm data leakage across API, DB, storage, search, and background jobs.
2. **Security & Confidentiality** — Private document vault, RBAC + resource-level checks, and append-only audit logs.
3. **Data Integrity** — ACID PostgreSQL transactions across intake conversion, hearing updates, and INR billing.
4. **Maintainability & Testability** — Strict 6-file backend module boundaries and automated Vitest/Supertest/Playwright coverage.
5. **Reasonable Cost & Extensibility** — Simple Release 1 footprint without premature microservices or Kubernetes.

---

## 2. Technology Stack Evaluation & Recommendations

### 2.1 Frontend: React + TypeScript + Vite vs. Next.js + TypeScript
- **Comparison**:
  - *React + TypeScript + Vite*: Pure client-rendered SPA communicating over `/api/v1/` REST JSON. Ideal for authenticated SaaS workspaces (dashboards, calendars, Kanban, tables), fast HMR/builds, clean separation from Express, and trivial static/CDN hosting. Works seamlessly for both Firm App and Client Portal.
  - *Next.js + TypeScript*: Adds SSR/RSC, App Router server runtime, and BFF coupling—unnecessary overhead when the backend is already a dedicated Express API and public marketing pages are minimal (landing + public intake form).
- **Recommendation**: **React + TypeScript + Vite** paired with **Tailwind CSS**, **shadcn/ui (Radix)**, **React Router**, **TanStack Query**, **React Hook Form + Zod**, **Lucide Icons**, and **Recharts** (`ADR-001`, Status: *Proposed*).

### 2.2 Backend: Node.js + TypeScript + Express.js vs. NestJS
- **Comparison**:
  - *Express.js + TypeScript*: Lightweight, explicit middleware pipeline (`helmet` -> `cors` -> `requestId` -> `rateLimit` -> `auth` -> `tenant` -> `rbac` -> `zodValidate` -> `controller`), zero DI/decorator magic, direct alignment with the team's MERN background, and clean 6-file module discipline.
  - *NestJS*: Strong built-in module/DI structure, but introduces decorator/IoC boilerplate and RxJS conventions that slow iteration for a focused team without solving any problem Express + TypeScript + Zod cannot solve cleanly.
- **Recommendation**: **Node.js + TypeScript + Express.js** using a strict 6-file modular monolith pattern (`ADR-002`, Status: *Proposed*).

### 2.3 Database: PostgreSQL vs. MongoDB
- **Comparison**:
  - *PostgreSQL 17*: Native foreign keys, composite tenant indexes `(organizationId, ...)`, ACID `$transaction`s across multi-entity workflows (intake -> client -> case; payment -> invoice balance), `BEFORE UPDATE`/`DELETE` triggers for immutable `AuditLog`, JSONB for configurable case lifecycles/tax config, and future `pgvector` support for Phase 14 RAG.
  - *MongoDB*: Lacks multi-table relational integrity, foreign-key constraints, and DB-level append-only audit triggers; poor fit for financial ledgers and complex litigation joins.
- **Recommendation**: **PostgreSQL 17** (`ADR-003`, Status: *Proposed*).

### 2.4 ORM / Database Access: Prisma vs. Drizzle vs. TypeORM vs. Native SQL
- **Comparison**:
  - *Prisma ORM*: Declarative `schema.prisma`, deterministic SQL migrations, end-to-end TypeScript types, `$transaction`, and parameterized queries (SQLi prevention), plus `$queryRaw` / custom SQL migrations for PostgreSQL `AuditLog` immutability triggers.
  - *Drizzle*: Great SQL-like DX, but migration tooling and nested relation ergonomics are younger than Prisma.
  - *TypeORM*: Historically weaker type safety and decorator coupling.
- **Recommendation**: **Prisma ORM** + **raw SQL migrations** where PostgreSQL triggers or RLS policies are required (`ADR-004`, Status: *Proposed*).

### 2.5 Additional Infrastructure
- **Redis + BullMQ** (`ADR-010`): Deferred to **Release 2** for async hearing/deadline reminders, email retries, and CSV/PDF export jobs. Release 1 runs 100% locally without Redis.
- **Private Object Storage** (`ADR-009`): `StorageAdapter` (`backend/src/shared/storage/storage.ts`) with `local` private disk (`./uploads`) in dev/MVP and `s3` for **S3-compatible** private buckets (Cloudflare R2, AWS S3, MinIO; `@aws-sdk/client-s3`) in production. No public or presigned URLs: downloads stream through the API.
- **Email Provider Abstraction**: `EmailAdapter` interface (`backend/src/shared/email/email.ts`): `console` in dev, `memory` in tests, `smtp` (any server, e.g. Mailpit) and `resend` (Resend over SMTP, implicit TLS) in production.
- **Integration configuration**: `backend/src/config/integrations.ts` derives `{enabled, provider, missing}` per integration from the validated env (`config/env.ts`, fail-fast); status is logged at startup and exposed to `org:manage` at `GET /organizations/current/integrations` (no hosts/keys).
- **Upload malware scanning**: optional ClamAV gate (`backend/src/shared/security/malware-scan.ts`, clamd INSTREAM over TCP) before any document or version is stored; fail-closed by default.
- **Logging & Monitoring**: Structured JSON logging via **Pino** (with PII and integration-secret redaction) + `/api/v1/health` + optional **Sentry** (`SENTRY_DSN` / `VITE_SENTRY_DSN`; 5xx only, shared allow-list scrubber in `@lexflow/shared`).
- **API Docs, Containers, CI/CD, Testing**: OpenAPI 3.1 spec, Docker Compose (local PG/Redis/Mailpit/MinIO), GitHub Actions CI, **Vitest + Supertest + Playwright** (`ADR-011`, `ADR-012`).

---

## 3. Architecture Diagrams

### 3.1 System Context Diagram
```mermaid
flowchart LR
    FIRM["Law Firm Users\n(Owner, Admin, Advocates, Paralegals, Staff)"] --> LEX["LEXFLOW SaaS Platform"]
    CLIENT["External / Client Portal Users\n(Intake Submitters, Client Portal)"] --> LEX
    LEX -->|"Optional Adapters (R2/R3)"| EXT["SMTP / MS Graph / SharePoint /\nSlack / Twilio / Payment Gateway"]
    LEX -->|"Optional Phase 14 (Human-Reviewed)"| AI["OCR & AI RAG Provider"]
```

### 3.2 High-Level Container Architecture
```mermaid
flowchart TB
    Browser["Browser (React + TS + Vite SPA)"]
    subgraph Public["Public Edge"]
        PublicRoutes["Public Intake & Auth Routes\n(/api/v1/auth/*, /intakes/public/*)"]
    end
    subgraph Protected["Protected API Boundary (Express.js)"]
        MW["Middleware Pipeline:\nHelmet -> CORS -> RateLimit -> JWT Auth -> Tenant -> RBAC -> Zod"]
        Modules["20 Modular Domain Services\n(6-file pattern)"]
    end
    PG[("PostgreSQL 17\n(Prisma ORM + Audit Triggers)")]
    Vault[("Private Document Vault\n(Local Disk / Private S3)")]
    Redis[("Redis 7\n(R2+ BullMQ & Cache)")]
    Worker["BullMQ Background Workers\n(R2+ Reminders, Exports, Webhooks)"]
    Ext["External Services\n(Optional SMTP, Slack, Twilio, S3)"]

    Browser -->|"HTTPS REST JSON"| PublicRoutes
    Browser -->|"HTTPS + Bearer JWT"| MW
    PublicRoutes --> Modules
    MW --> Modules
    Modules --> PG
    Modules --> Vault
    Modules -.->|"R2+ Enqueue"| Redis
    Redis -.-> Worker
    Worker --> PG
    Worker --> Vault
    Worker -.-> Ext
```

### 3.3 Modular Backend Architecture (Acyclic Dependency Rules)
```mermaid
flowchart TD
    Auth["auth"] --> Org["organizations"]
    Auth --> RBAC["memberships_rbac"]
    Org --> RBAC
    Cases["cases"] --> Clients["clients"]
    Cases --> Lawyers["lawyers_staff"]
    Cases --> Courts["courts"]
    Hearings["hearings"] --> Cases
    Hearings --> Courts
    Hearings --> Lawyers
    Deadlines["deadlines"] --> Cases
    Docs["documents"] --> Cases
    Docs --> Clients
    Tasks["tasks"] --> Cases
    Notes["notes_timeline"] --> Cases
    Intake["intake_conflicts"] --> Clients
    Intake --> Cases
    Billing["billing_finance"] --> Clients
    Billing --> Cases
    Portal["client_portal"] --> Cases
    Portal --> Docs
    Portal --> Billing
    Reports["reports_dashboard"] -.->|"Read-Only Queries"| Cases
    Reports -.-> Billing
    Audit["audit (Shared Emitter)"]
```

### 3.4 Multi-Tenant Request Lifecycle
```mermaid
sequenceDiagram
    participant C as Client Browser
    participant API as Express Middleware
    participant Svc as Domain Service
    participant Repo as Prisma Repository
    participant DB as PostgreSQL

    C->>API: GET /api/v1/cases/:id (Bearer JWT + X-Organization-Id)
    API->>API: Verify JWT signature & expiry
    API->>DB: Verify active OrganizationMember & resolve role permissions
    API->>API: Check RBAC permission (cases:read)
    API->>Svc: Execute with req.auth { userId, organizationId, role, permissions }
    Svc->>Repo: findById(id, req.auth.organizationId)
    Repo->>DB: SELECT ... WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL
    DB-->>Repo: Row or null
    Repo-->>C: 200 Case JSON (or 404 Not Found if wrong tenant)
```

### 3.5 Authentication & Authorization Flow
```mermaid
flowchart LR
    Login["POST /auth/login"] --> Verify["Verify bcrypt/argon2 hash + !isSuspended"]
    Verify --> Issue["Issue Access JWT (15m) + Rotate Refresh Token (7d hashed in user_sessions)"]
    Issue --> Refresh["POST /auth/refresh"]
    Refresh --> CheckHash{"Token hash valid & unrevoked?"}
    CheckHash -->|"Yes"| Rotate["Revoke old token, issue new pair"]
    CheckHash -->|"Reused / Revoked"| KillFamily["Revoke entire session family -> 401"]
```

### 3.6 Document Upload & Download Flow
```mermaid
flowchart LR
    Up["POST /documents (Multipart)"] --> Val["Validate MIME, Extension, Size <= Max"]
    Val --> Store["Write to Private Vault:\n/{orgId}/{caseId}/{docId}/v{n}-{uuid}"]
    Store --> Meta["Save Document + DocumentVersion (SHA-256) + AuditLog"]
    Down["GET /documents/:id/download"] --> AuthZ["Verify JWT + orgId + RBAC + isClientVisible"]
    AuthZ --> Log["Insert DocumentAccessLog + AuditLog"]
    Log --> Stream["Stream file with Content-Disposition: attachment (or short-lived signed S3 URL)"]
```

### 3.7 Background Job Lifecycle (Release 2+)
```mermaid
flowchart LR
    Trigger["Service / Cron Scheduler"] -->|"Enqueue { organizationId, payload, idempotencyKey }"| Queue["BullMQ Queue (Redis)"]
    Queue --> Worker["Worker Process"]
    Worker -->|"Restore Tenant Context"| Exec["Execute Job (Reminder / Export / Email)"]
    Exec -->|"Transient Error"| Retry["Exponential Backoff Retry (3-5x)"]
    Retry -->|"Exhausted"| DLQ["Dead-Letter Log + Alert"]
```

### 3.8 Deployment Architecture
```mermaid
flowchart TB
    Users["Lawyers & Clients (HTTPS)"] --> CDN["Static Frontend Host / CDN\n(React + Vite Build)"]
    Users --> LB["HTTPS Reverse Proxy / Load Balancer"]
    LB --> API["Backend API Container\n(Node.js + Express)"]
    API --> PG[("Managed / Container PostgreSQL 17\n+ Automated Daily Backups")]
    API --> S3[("Private S3-Compatible Storage\n(or Private Volume in MVP)")]
    API -.->|"Release 2+"| Redis[("Managed / Container Redis 7")]
    Redis -.-> Worker["Background Worker Container\n(BullMQ)"]
```

---

## 4. Detailed Architecture Design

### A. Modular Backend Architecture (20 Modules)
Every module under `backend/src/modules/<name>/` uses the 6-file split (`routes`, `controller`, `service`, `repository`, `validation`, `types`). Controllers **never** import Prisma. Cross-module communication goes through exported service interfaces or shared helpers (`AuditService`), never by importing another module's repository directly.

| # | Module | Responsibility & Boundary | Main Entities | Allowed Dependencies |
| --- | --- | --- | --- | --- |
| 1 | `auth` | Login, register, email verify, password reset, sessions, refresh rotation, 2FA | `users`, `user_sessions`, `login_history` | `organizations`, `memberships_rbac`, `audit` |
| 2 | `organizations` | Firm profile, settings, branding, branches, subscription metadata | `organizations`, `organization_branches` | `audit` |
| 3 | `memberships_rbac` | Member invites, suspension, role & permission resolution | `organization_members`, `roles`, `permissions`, `role_permissions` | `organizations`, `audit` |
| 4 | `clients` | Individual/corporate clients, contacts, PII masking/reveal | `clients`, `client_contacts` | `audit` |
| 5 | `lawyers_staff` | Advocate bar profiles, staff profiles, live workload queries | `lawyers`, `staff_profiles` | `cases`, `hearings`, `tasks` (read) |
| 6 | `cases` | Matter CRUD, configurable lifecycles, `CaseParty`, `CaseLawyer`, archive/restore | `cases`, `case_parties`, `case_lawyers` | `clients`, `lawyers_staff`, `courts`, `notes_timeline`, `audit` |
| 7 | `courts` | Indian court hierarchy, locations/benches, courtrooms, judges | `courts`, `court_locations`, `courtrooms`, `judges` | `audit` |
| 8 | `hearings` | Scheduling, calendars, advocate/courtroom conflict checks, outcomes | `hearings`, `hearing_outcomes` | `cases`, `courts`, `lawyers_staff`, `notes_timeline`, `audit` |
| 9 | `documents` | Private vault uploads, MIME/size checks, downloads, versioning, approvals | `documents`, `document_versions`, `document_access_logs` | `cases`, `clients`, `storage`, `audit` |
| 10 | `tasks` | Tasks, Kanban status, dependencies, recurrence, workflow templates | `tasks`, `task_comments`, `workflow_templates` | `cases`, `notifications`, `audit` |
| 11 | `notes_timeline` | Internal & client-visible threaded notes, unified `CaseEvent` timeline | `case_notes`, `case_events` | `cases`, `audit` |
| 12 | `deadlines` | Statutory/limitation/filing deadlines, advocate verification, reminders | `deadlines` | `cases`, `notifications`, `audit` |
| 13 | `intake_conflicts` | Public/internal intake, blacklist, duplicate & party conflict screening, conversion | `client_intakes`, `contact_blacklist`, `conflict_checks` | `clients`, `cases`, `audit` |
| 14 | `notifications` | In-app alerts, user preferences, BullMQ reminder dispatch | `notifications`, `notification_preferences` | `email_adapter`, `queue` |
| 15 | `billing_finance` | Fee agreements, expenses, INR invoices, GST config, payments, refunds, PDF | `fee_agreements`, `expenses`, `invoices`, `invoice_items`, `payments` | `clients`, `cases`, `audit` |
| 16 | `reports_dashboard` | Real-DB KPIs, global search, async CSV/Excel/PDF exports | Read-only aggregates + `export_jobs` | `cases`, `hearings`, `tasks`, `billing_finance`, `audit` |
| 17 | `audit` | Append-only audit emitter & read-only query API | `audit_logs` | Shared across all modules |
| 18 | `client_portal` | Restricted `/portal/*` facade enforcing `clientId` + `isClientVisible` | Scoped views over `cases`, `documents`, `notes`, `invoices` | `cases`, `documents`, `notes_timeline`, `billing_finance` |
| 19 | `legal_research` | Internal precedent notes, citations, drafting templates | `legal_templates`, `research_notes` | `cases`, `audit` |
| 20 | `ai_services` | Phase 14 OCR, summarization, org-isolated RAG, hearing prep drafts | `document_embeddings` (Phase 14) | `documents`, `legal_research`, `audit` |

### B. Multi-Tenant Isolation Strategy (`ADR-006`)
- **Comparison**:
  - *Shared DB + Shared Schema with `organizationId` (+ optional PostgreSQL RLS)*: Single schema, simple Prisma migrations, predictable connection pooling, fast cross-module joins, and defense-in-depth when paired with mandatory repository `organizationId` filters + optional PG RLS (`app.tenant_id`).
  - *Separate Schema / Separate DB per Organization*: Operational nightmare for migrations across hundreds of law firms and connection pool exhaustion.
- **Decision**: **Shared DB + Shared Schema with mandatory `organizationId` scoping in every repository**, reinforced by UUID primary keys and optional PostgreSQL RLS in Release 2/3.
- **Super-Admin Boundary**: `SUPER_ADMIN` manages platform tenant lifecycle/health only and cannot browse confidential tenant documents or notes without audited impersonation/consent.
- **Negative Test Scenarios (Mandatory)**: Cross-org `GET/PATCH/DELETE` by direct UUID -> `404`; cross-org document download -> `404`/`403`; background jobs missing `organizationId` -> rejected; search/exports -> zero cross-org rows.

### C. Authentication, API, Storage, Jobs & Security Summary
- **Auth & Sessions**: `bcrypt` (`>=12` rounds) / `argon2id`, 15m JWT access token, 7d rotated refresh token (hashed in `user_sessions` with reuse family revocation), `HttpOnly`+`SameSite=Lax` cookie + Origin/CSRF check when cookie-based, optional TOTP 2FA (R2), unified `users` table for `CLIENT_PORTAL_USER` (R3).
- **API Conventions**: Versioned under `/api/v1/`, Zod strict validation, uniform `{ success, data, meta }` / `{ success: false, error }` envelopes, server-side pagination/sort allowlists, rate limiting, `Idempotency-Key` header support on payment/invoice creation, and OpenAPI 3.1 generation.
- **Document Storage**: Zero public URLs. Org-scoped keys (`{orgId}/{caseId}/{docId}/v{n}-{uuid}`), MIME + extension allowlists + configurable `MAX_UPLOAD_MB`, optional ClamAV scan before storage (`MALWARE_SCAN=clamav`), backend-proxied streaming (signed S3 URLs are not used) logging `DocumentAccessLog` + `AuditLog`.
- **Security & Privacy**: Cross-referenced with [SECURITY_ARCHITECTURE.md](SECURITY_ARCHITECTURE.md), [THREAT_MODEL.md](THREAT_MODEL.md), and [DATA_PRIVACY.md](DATA_PRIVACY.md).

---

## 5. Architecture Decision Register (ADR)

*(ADRs `ADR-001`–`ADR-012` **Accepted** at Stage 2 authorization, subject to the 6 Pre-Implementation Clarifications below.)*

### Pre-Implementation Clarifications (Approved for Release 1)
1. **Password Hashing**: Use **Argon2id** (`argon2` package) for all user password hashing.
2. **Centralized Tenant Repository Scoping**: Provide a shared `TenantRepository` / `withOrgScope(organizationId)` pattern so every repository enforces `organizationId` centrally.
3. **PostgreSQL RLS**: Enable PostgreSQL Row-Level Security (`app.tenant_id` via `SET LOCAL`) on tenant-owned tables as a defense-in-depth layer alongside repository scoping.
4. **Document Versioning Compatibility**: Release 1 stores every uploaded file as `Document` + `DocumentVersion` (`versionNumber = 1`), preserving full schema compatibility with Release 3 multi-version history & approval workflows.
5. **Refresh-Token Cookie, CSRF & Rotation**: Refresh tokens use `HttpOnly`, `SameSite=Lax` (and `Secure` in production) cookies paired with Origin/Referer + CSRF double-submit header validation, single-use rotation, and reuse-family revocation (`tokenFamilyId`).
6. **Runtime Compatibility**: Verified `Node.js v24.11.1` and `pnpm 11.1.1` locally.

| ADR ID | Title | Status | Options Considered | Decision & Rationale | Consequences | Related `REQ-*` |
| --- | --- | --- | --- | --- | --- | --- |
| `ADR-001` | Frontend Framework | **Accepted** | React+Vite vs. Next.js | **React + TypeScript + Vite + Tailwind + shadcn/ui** — Decoupled SPA ideal for authenticated SaaS & fast builds without SSR overhead. | Needs separate static/CDN hosting; zero BFF coupling. | `REQ-REPORT-001`, `REQ-PORTAL-001` |
| `ADR-002` | Backend Framework | **Accepted** | Express.js vs. NestJS | **Node.js + TypeScript + Express.js** — Lightweight, explicit middleware, 6-file modular architecture aligned with team stack. | Requires team discipline (enforced via `AGENTS.md` + lint). | `REQ-AUTH-001`..`REQ-AUDIT-001` |
| `ADR-003` | Primary Database | **Accepted** | PostgreSQL vs. MongoDB | **PostgreSQL 17** — ACID transactions, FKs, composite tenant indexes, append-only audit triggers, JSONB, future `pgvector`. | Requires Docker/hosted PG in dev & prod. | All `REQ-*` |
| `ADR-004` | ORM & Migrations | **Accepted** | Prisma vs. Drizzle vs. TypeORM | **Prisma ORM** (+ raw SQL migrations for triggers/RLS) — Strong TS types, clean migrations, `$transaction`. | Custom SQL needed for PG triggers/RLS. | All `REQ-*` |
| `ADR-005` | Architectural Style | **Accepted** | Modular Monolith vs. Microservices | **Modular Monolith (`pnpm` workspaces)** — ACID cross-domain transactions & low ops overhead; workers extractable later. | Must guard against cross-module repo imports. | `REQ-INTAKE-001`, `REQ-BILLING-001` |
| `ADR-006` | Multi-Tenancy Strategy | **Accepted** | Shared DB+`organizationId` vs. Separate Schema/DB | **Shared DB + Shared Schema (`organizationId`) + PG RLS** — Clean migrations & pooling with strict repo scoping + DB RLS. | Every repo query must filter by `organizationId` (tested). | `REQ-ORG-001`, `REQ-AUDIT-001` |
| `ADR-007` | Auth & Sessions | **Accepted** | Stateless JWT vs. JWT + Rotated Refresh Sessions | **15m JWT Access + 7d Rotated Refresh (`user_sessions`)** — Instant revocation, device logout & reuse detection. | Requires `user_sessions` lookup on refresh/logout. | `REQ-AUTH-001`..`REQ-AUTH-004` |
| `ADR-008` | API Architecture | **Accepted** | REST `/api/v1/` vs. GraphQL/tRPC | **REST JSON `/api/v1/` + Zod + OpenAPI 3.1** — Clear HTTP semantics, multipart uploads, webhook compatibility. | Maintain OpenAPI sync alongside Zod schemas. | All `REQ-*` |
| `ADR-009` | Document Storage | **Accepted** | Local-only vs. S3-only vs. Storage Adapter | **Private `StorageAdapter` (`local` dev/MVP, S3-compatible prod)** — Never public URLs; backend-authorized downloads. | Local disk not shared across multi-instance prod (use S3 in prod). | `REQ-DOC-001`, `REQ-DOC-002` |
| `ADR-010` | Background Jobs | **Accepted** | In-process cron vs. BullMQ + Redis | **BullMQ + Redis (Release 2+)** with synchronous/disabled fallback in Release 1 local dev. | Adds Redis container starting Release 2. | `REQ-NOTIFY-001`, `REQ-REPORT-002` |
| `ADR-011` | Deployment Strategy | **Accepted** | Kubernetes vs. Managed PaaS/Containers | **Static SPA + Node API Container + Managed PG (+ Redis/Worker in R2)** — Cost-conscious, zero K8s tax for MVP. | Scale horizontally later via stateless API + S3. | `REQ-ORG-001` |
| `ADR-012` | Testing Strategy | **Accepted** | Manual QA vs. Vitest + Supertest + Playwright | **Vitest (unit/int) + Supertest (API/RBAC/tenant) + Playwright (E2E)** in GitHub Actions CI. | Requires test PG database in CI. | All `P0`/`P1` `REQ-*` |

---

## 6. Technology Compatibility & Risk Review

| Risk Area | Assessment & Mitigation |
| --- | --- |
| **Node v24 + Prisma + Express** | Compatible; pin LTS-compatible Prisma & TypeScript versions in Phase 4 and verify `tsc --noEmit` in CI. |
| **Vendor Lock-In** | Avoided: standard PostgreSQL, S3-compatible storage API, SMTP abstraction, and `StorageAdapter`/`EmailAdapter` interfaces. |
| **Operational Complexity** | Release 1 needs only Node + PostgreSQL (+ local disk). Redis/BullMQ, S3/MinIO, and optional integrations activate progressively in Releases 2–3. |
| **Tenant Leakage Risk** | Mitigated via mandatory `organizationId` repository parameters, UUIDs, and automated cross-tenant negative Supertest suites. |

---

## 7. Release-Aware Infrastructure Matrix

- **Release 1 (Working MVP)**: React/Vite SPA + Express TS API + PostgreSQL 17 (Prisma) + Private Local/S3 Storage + Auth/Tenant/RBAC/Audit + Vitest/Supertest.
- **Release 2 (Complete Legal Ops)**: + Redis 7 + BullMQ Worker (reminders, exports) + PDF generation + Optional TOTP 2FA.
- **Release 3 (Advanced SaaS & AI)**: + Client Portal routes + Doc Versioning/Approval + Branch scoping + Optional External Integrations (SMTP/MS Graph/SharePoint/Slack/Twilio) + Playwright E2E + Phase 14 OCR/RAG AI.

---

## 8. Architecture Cross-Check Against Final DB & API Designs

1. **Express.js vs. NestJS**: Express + TypeScript + Zod remains recommended for lower boilerplate and direct MERN alignment; `AGENTS.md` + ESLint enforce module boundaries.
2. **20-Module Dependency Structure**: Acyclic dependency graph verified against `DATABASE_SCHEMA.md` and `API_BLUEPRINT.md` (e.g., `reports_dashboard` and `client_portal` read via service facades, never bypassing module rules).
3. **Pragmatic 6-File Module Flexibility**: Core domain modules (`auth`, `clients`, `cases`, `hearings`, `documents`, `tasks`, `billing_finance`) use all 6 files (`routes`, `controller`, `service`, `repository`, `validation`, `types`). Small lookup/read-only modules (e.g., `audit`, `courts`) may omit unused files while **strictly preserving** the `controller -> service -> repository` boundary (zero Prisma in controllers).
4. **Tenant Scoping & Optional PG RLS**: Every tenant-owned table includes `organizationId` plus composite tenant FKs (`(organizationId, id)`); optional PG RLS uses transaction-scoped `SET LOCAL app.tenant_id` so connection pooling remains safe.
5. **JWT, Cookie, CSRF & Origin Strategy**: 15m JWT access token in memory/Bearer + 7d refresh token in `HttpOnly`, `SameSite=Lax` cookie (with Origin/Referer + CSRF check on cookie refresh/logout).
6. **PostgreSQL Audit Triggers & Prisma**: Prisma handles standard schema/migrations; custom SQL migrations add `BEFORE UPDATE`/`DELETE` immutability triggers on `audit_logs` and `document_access_logs`.
7. **Private Storage & R1 Simplicity**: Local disk (`./uploads` outside web root) in dev/R1, S3-compatible private bucket in prod; Release 1 runs without Redis/BullMQ.
8. **ADR Approval Status**: All 12 ADRs (`ADR-001`–`ADR-012`) remain **`Proposed`** pending final Stage 1 sign-off.
