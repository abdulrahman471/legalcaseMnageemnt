# API Documentation — LEXFLOW

**Base Prefix**: `/api/v1`  
**Specification Target**: OpenAPI 3.1 / Swagger generated in Phase 5+ as routes are implemented.  
**Envelope Rules**: Uniform `{ success, data, meta }` on success and `{ success: false, error: { code, message, details } }` on failure; never leak stack traces or internal DB details.

---

## 1. Endpoint Modules (`/api/v1/`)

| Prefix | Module | Auth Required | Key Permissions | Core Endpoints & Pagination | DB Entities |
| --- | --- | --- | --- | --- | --- |
| `/health` | System | Public | None | `GET /health` (service + DB check) | — |
| `/auth` | Auth (A) | Mixed | Public / Authenticated | `POST /register`, `POST /login`, `POST /refresh`, `POST /logout`, `POST /forgot-password`, `POST /reset-password`, `POST /verify-email`, `GET /me` | `users`, `organizations`, `organization_members` |
| `/organizations` | Orgs (B) | Yes | `org:read`, `org:manage` | `GET /current`, `PATCH /current`, `POST /branches`, `GET /members`, `POST /invite` | `organizations`, `organization_members` |
| `/users` | Users (A) | Yes | `users:read`, `users:manage` | `GET /` (paginated), `GET /:id`, `PATCH /:id`, `PATCH /:id/status` | `users`, `organization_members` |
| `/roles` & `/permissions` | RBAC (A) | Yes | `roles:read`, `roles:manage` | `GET /roles`, `POST /roles`, `PUT /roles/:id/permissions`, `GET /permissions` | `roles`, `permissions`, `role_permissions` |
| `/clients` | Clients (C) | Yes | `clients:read`, `clients:write` | `GET /` (paginated, search/filter), `POST /`, `GET /:id`, `PATCH /:id`, `DELETE /:id` (soft), `POST /:id/conflict-check` | `clients`, `client_contacts`, `case_parties` |
| `/intakes` | Intake (L) | Public (submit) / Auth (review) | `intakes:read`, `intakes:manage` | `POST /public`, `GET /` (paginated), `PATCH /:id/status`, `POST /:id/convert`, `GET/POST /blacklist` | `client_intakes`, `contact_blacklist`, `clients`, `cases` |
| `/cases` | Cases (D) | Yes | `cases:read`, `cases:write`, `cases:archive` | `GET /` (paginated, search/sort/filter), `POST /`, `GET /:id`, `PATCH /:id`, `PATCH /:id/status`, `POST /:id/archive`, `POST /:id/restore` | `cases`, `case_events` |
| `/case-parties` | Parties (D) | Yes | `cases:write` | `GET /cases/:caseId/parties`, `POST /cases/:caseId/parties`, `DELETE /:id` | `case_parties` |
| `/case-events` | Timeline (H) | Yes | `cases:read` | `GET /cases/:caseId/events` (paginated) | `case_events` |
| `/lawyers` | Lawyers (E) | Yes | `lawyers:read`, `lawyers:manage` | `GET /` (paginated), `POST /`, `GET /:id`, `PATCH /:id`, `GET /:id/workload`, `POST /cases/:caseId/assign` | `lawyers`, `case_lawyers` |
| `/courts` | Courts (F) | Yes | `courts:read`, `courts:manage` | `GET /` (paginated), `POST /`, `GET /:id`, `POST /:id/locations` | `courts`, `court_locations` |
| `/hearings` | Hearings (F) | Yes | `hearings:read`, `hearings:write` | `GET /` (calendar/list, paginated), `POST /`, `GET /:id`, `PATCH /:id`, `POST /:id/outcome`, `GET /conflicts` | `hearings`, `cases`, `case_events` |
| `/documents` | Docs (G) | Yes | `documents:read`, `documents:write`, `documents:download` | `POST /` (multipart), `GET /` (paginated), `GET /:id`, `GET /:id/download`, `POST /:id/versions`, `DELETE /:id` (soft) | `documents`, `document_versions`, `audit_logs` |
| `/notes` | Notes (H) | Yes | `notes:read`, `notes:write` | `GET /cases/:caseId/notes`, `POST /cases/:caseId/notes`, `PATCH /:id`, `DELETE /:id` | `case_notes`, `case_events` |
| `/tasks` | Tasks (I) | Yes | `tasks:read`, `tasks:write` | `GET /` (paginated + Kanban), `POST /`, `PATCH /:id`, `POST /:id/comments` | `tasks`, `task_comments` |
| `/invoices`, `/payments`, `/expenses` | Billing (J) | Yes | `billing:read`, `billing:write` | `GET/POST /invoices`, `GET /invoices/:id/pdf`, `POST /payments`, `GET/POST /expenses` | `invoices`, `invoice_items`, `payments`, `expenses` |
| `/notifications` | Alerts (N) | Yes | Authenticated self | `GET /` (paginated), `PATCH /:id/read`, `PATCH /read-all`, `GET/PUT /preferences` | `notifications`, `notification_preferences` |
| `/integrations` & `/webhooks` | Integrations (K) | Auth / Signed Webhook | `integrations:manage` | `GET/PUT /integrations`, `POST /integrations/:id/test`, `POST /webhooks/:provider` | `integrations`, `webhook_events` |
| `/reports` & `/search` | Reports (M, O) | Yes | `reports:read`, `search:read` | `GET /search?q=`, `GET /reports/dashboard`, `GET /reports/export?type=csv|pdf` | Aggregate read across modules |
| `/audit-logs` | Audit (P) | Yes | `audit:read` | `GET /` (paginated, immutable read-only) | `audit_logs` |

---

## 2. Standard Error Codes & HTTP Statuses

- `400 BAD_REQUEST` / `422 VALIDATION_ERROR` — Zod schema validation failed (`details` lists field paths & messages).
- `401 UNAUTHORIZED` — Missing, expired, or invalid JWT/session.
- `403 FORBIDDEN` — Valid identity, missing RBAC permission or resource access.
- `404 NOT_FOUND` — Record missing or outside caller's `organizationId` (prevents cross-tenant enumeration).
- `409 CONFLICT` — Duplicate unique identifier (e.g., email, `caseRef`, or duplicate intake).
- `429 TOO_MANY_REQUESTS` — Rate limit triggered.
- `500 INTERNAL_ERROR` — Generic safe error response (full error logged server-side only).
