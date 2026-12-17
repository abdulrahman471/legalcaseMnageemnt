# API Blueprint — LEXFLOW (`/api/v1/`)

**Base Path**: `/api/v1` | **Format**: REST JSON (`multipart/form-data` for file uploads) | **Spec**: OpenAPI 3.1 generated from Zod schemas.

---

## 1. API Conventions & Security Rules

- **Success Envelope**: `{ "success": true, "data": ..., "meta"?: { "page": 1, "limit": 20, "total": 100, "totalPages": 5 } }`
- **Error Envelope**: `{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "...", "details"?: [], "requestId": "..." } }` (never expose SQL/stack traces).
- **Pagination, Filtering & Sorting**: List endpoints accept `?page=1&limit=20` (max `100`), `?search=`, module filters, and `?sortBy=<allowlistedField>&sortOrder=asc|desc`.
- **Rate Limiting**: Strict limits on `/auth/*` and `/intakes/public/*`; standard authenticated rate limits on `/api/v1/*`.
- **Idempotency**: Financial mutations (`POST /payments`, `POST /refunds`, `POST /invoices/:id/issue`) support `Idempotency-Key` header stored per `organizationId`.
- **Client Portal Isolation**: Endpoints accessed by `CLIENT_PORTAL_USER` enforce `clientId = req.auth.clientId` and `isClientVisible = true`, returning `403` on internal firm resources.

---

## 2. Complete Endpoint Inventory

### Auth (`/auth`)
| Method | Route | Purpose | Auth & Permission | Org Scope | Validation & Errors |
| --- | --- | --- | --- | --- | --- |
| `POST` | `/auth/register` | Register firm owner + org (`$transaction`) | Public (Rate-limited) | Creates Org | Zod email/password/orgName; `409` duplicate email, `422` |
| `POST` | `/auth/login` | Authenticate & issue JWT + refresh session | Public (Rate-limited) | Resolves memberships | `401` bad creds, `403` suspended |
| `POST` | `/auth/refresh` | Rotate refresh token (`user_sessions`) | Public (Refresh cookie/token) | Session org | `401` invalid/reused token (revokes family) |
| `POST` | `/auth/logout` | Revoke current refresh session | Auth | Session org | `200`, `401` |
| `POST` | `/auth/verify-email` | Verify email via single-use token | Public | Global user | `400` expired/used token |
| `POST` | `/auth/forgot-password` | Request password reset token | Public (Rate-limited) | Global user | Always `200` (no email enumeration) |
| `POST` | `/auth/reset-password` | Reset password & revoke all sessions | Public | Global user | `400` invalid token, `422` weak password |
| `GET` | `/auth/me` | Current user profile & memberships | Auth | Self | `200`, `401` |
| `GET` / `DELETE` | `/auth/sessions`, `/auth/sessions/:id` | List active sessions / revoke device | Auth | Self | `200`, `404` |
| `POST` | `/auth/2fa/setup`, `/auth/2fa/verify` | Setup & verify optional TOTP 2FA (R2) | Auth | Self | `200`, `401` invalid TOTP |

### Organizations, Branches, Users & RBAC (`/organizations`, `/users`, `/roles`, `/permissions`)
| Method | Route | Purpose | Auth & Permission | Org Scope | Validation & Errors |
| --- | --- | --- | --- | --- | --- |
| `GET` / `PATCH` | `/organizations/current` | View/update active firm profile & settings | `org:read` / `org:manage` | `req.auth.organizationId` | Zod org fields; `403`, `422` |
| `GET` / `POST` / `PATCH` | `/organizations/branches` | List/create/update firm branches (R3) | `branches:manage` | `organizationId` | Unique `(organizationId, code)`; `409` |
| `GET` / `POST` | `/users`, `/users/invite` | List org members (paginated) / invite user | `users:read` / `users:invite` | `organizationId` | `409` already member, `403` |
| `POST` | `/users/accept-invite` | Accept org invite token & join | Public / Auth | Invite org | `400` expired token |
| `PATCH` | `/users/:id/role`, `/users/:id/suspend` | Change member role or suspend access | `users:manage` | `organizationId` | Cannot demote last `ORG_OWNER` (`422`) |
| `GET` / `POST` / `PUT` | `/roles`, `/roles/:id/permissions`, `/permissions` | Manage custom org roles & permission keys | `roles:read` / `roles:manage` | `organizationId` | `409` duplicate role key |

### Clients, Lawyers & Staff (`/clients`, `/lawyers`, `/staff`)
| Method | Route | Purpose | Auth & Permission | Org Scope | Validation & Errors |
| --- | --- | --- | --- | --- | --- |
| `GET` / `POST` | `/clients` | List (paginated, search/filter) / create client | `clients:read` / `clients:write` | `organizationId` | Masked PII in list; `422` |
| `GET` / `PATCH` / `DELETE` | `/clients/:id` | Get detail / update / soft-archive client | `clients:read` / `clients:write` | `organizationId` | `404` if wrong org |
| `POST` | `/clients/:id/contacts`, `/clients/:id/pii-reveal` | Add contact / audited PII reveal | `clients:write` / `clients:pii_reveal` | `organizationId` | Reveal writes `AuditLog`; `403` |
| `GET` / `POST` / `PATCH` | `/lawyers`, `/lawyers/:id`, `/staff` | Manage advocate & staff profiles | `lawyers:read` / `users:manage` | `organizationId` | Unique `barEnrollmentNo`; `409` |
| `GET` | `/lawyers/:id/workload` | Live active cases, hearings & tasks count (R2) | `lawyers:read` | `organizationId` | Real SQL aggregate; `404` |

### Cases, Parties, Notes & Timeline (`/cases`, `/notes`)
| Method | Route | Purpose | Auth & Permission | Org Scope | Validation & Errors |
| --- | --- | --- | --- | --- | --- |
| `GET` / `POST` | `/cases` | Paginated search/filter/sort / create case | `cases:read` / `cases:write` | `organizationId` (Portal: own) | Unique `caseRef`; `404` client wrong org |
| `GET` / `PATCH` | `/cases/:id`, `/cases/:id/status` | View case / update / transition stage & outcome | `cases:read` / `cases:write` | `organizationId` | Emits `CaseEvent` + `AuditLog`; `422` |
| `POST` | `/cases/:id/archive`, `/cases/:id/restore` | Soft-archive or restore closed case | `cases:archive` | `organizationId` | `403`, `404` |
| `GET` / `POST` / `DELETE` | `/cases/:id/parties`, `/cases/:id/lawyers` | Manage `CaseParty` & `CaseLawyer` assignments | `cases:read` / `cases:write` | `organizationId` | Valid `partyRole` / `assignmentRole` |
| `GET` | `/cases/:id/events` | Paginated chronological `CaseEvent` timeline | `cases:read` | `organizationId` | `404` |
| `GET` / `POST` / `PATCH` / `DELETE` | `/cases/:id/notes`, `/notes/:id` | Threaded internal & client-visible notes | `notes:read` / `notes:write` / `notes:publish_client` | `organizationId` | Portal sees `isClientVisible=true` only |

### Indian Courts, Hearings & Deadlines (`/courts`, `/hearings`, `/deadlines`)
| Method | Route | Purpose | Auth & Permission | Org Scope | Validation & Errors |
| --- | --- | --- | --- | --- | --- |
| `GET` / `POST` | `/courts`, `/courts/:id/locations`, `/court-locations/:id/courtrooms` | Manage Indian court hierarchy, benches & courtrooms | `courts:read` / `courts:manage` | Global + `organizationId` | `courtType` validation; `409` |
| `GET` / `POST` | `/hearings` | Calendar/list hearings (`?from=&to=&view=`) / schedule | `hearings:read` / `hearings:write` | `organizationId` | `404` wrong org case/court |
| `GET` | `/hearings/conflicts` | Check advocate & courtroom time overlaps | `hearings:read` | `organizationId` | Returns overlapping hearings list |
| `PATCH` / `POST` | `/hearings/:id`, `/hearings/:id/outcome` | Reschedule / record outcome, adjournment & next date | `hearings:write` | `organizationId` | Updates `Case.nextHearingDate` in `$transaction` |
| `GET` / `POST` / `PATCH` | `/cases/:caseId/deadlines`, `/deadlines`, `/deadlines/:id` | Manage statutory/limitation deadlines & verification (R2) | `deadlines:write` / `deadlines:verify` | `organizationId` | Only advocate can set `verifiedByAdvocate` |

### Documents, Tasks, Intake, Billing, Notifications, Reports & Audit
| Prefix | Key Endpoints | Auth & Permission | Scope & Key Rules |
| --- | --- | --- | --- |
| `/documents` | `POST /` (multipart), `GET /`, `GET /:id`, `GET /:id/download`, `POST /:id/versions` (R3), `POST /:id/approve` (R3), `DELETE /:id` (soft) | `documents:read/write/download/approve` | Validates MIME/size; private vault; download logs `DocumentAccessLog` + `AuditLog` |
| `/tasks` | `GET /` (Kanban/list), `POST /`, `PATCH /:id`, `POST /:id/dependencies`, `POST /:id/comments`, `DELETE /:id` | `tasks:read/write` | Validates `TaskDependency` acyclic & same `organizationId` |
| `/intakes` | `POST /public/:orgSlug` (Public, rate-limited), `GET /`, `PATCH /:id/status`, `POST /:id/convert`, `GET/POST /blacklist` | Public / `intakes:manage` / `blacklist:manage` | Blacklist check; `$transaction` converts to Client + Case (R2) |
| `/conflict-checks` | `POST /run`, `GET /`, `PATCH /:id/decision` | `conflicts:review` | Cross-searches `clients` & `case_parties`; audited decision (R2) |
| `/notifications` | `GET /`, `PATCH /:id/read`, `PATCH /read-all`, `GET/PUT /preferences` | Auth (Self) | Scoped to `userId` + `organizationId` (R2) |
| `/billing` | `GET/PUT /billing/settings`, `GET/POST /fee-agreements`, `GET/POST /invoices`, `POST /invoices/:id/issue`, `GET /invoices/:id/pdf`, `POST /payments`, `POST /refunds`, `GET/POST /expenses` | `billing:write`, `payments:record`, `refunds:approve` | `Decimal(14,2)` INR; `Idempotency-Key` on payments/refunds; `$transaction` balance updates (R2) |
| `/reports` & `/search` | `GET /reports/dashboard`, `GET /search?q=`, `POST /reports/export`, `GET /reports/export/:jobId` | `reports:read`, `exports:run` | Real SQL aggregates; async CSV/Excel/PDF exports audited (R1/R2) |
| `/audit-logs` | `GET /audit-logs` (paginated, filter by actor/action/resource/date) | `audit:read` | **Read-only**; zero `POST`/`PATCH`/`DELETE` endpoints |
