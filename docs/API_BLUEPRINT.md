# API Blueprint — LEXFLOW (`/api/v1/`)

**Base Path**: `/api/v1` | **Format**: REST JSON (`multipart/form-data` for file uploads) | **Spec**: OpenAPI 3.1 generated from Zod schemas.

> **Release 1 source of truth (2026-12-22):** the route files (`backend/src/modules/*/*.routes.ts`) and the generated [`docs/api/openapi.json`](api/openapi.json) (112 operations / 84 paths) are authoritative for Release 1. This blueprint also contains designs for later releases; rows marked *(planned)* or with a release tag (R2/R3) have no endpoint yet. Release 1 rows below were checked against the routes on 2026-12-22.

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
| `PATCH` | `/auth/me` | Update own profile | Auth | Self | Zod profile fields |
| `POST` | `/auth/change-password` | Change password; signs out other devices | Auth | Self | `400` wrong current password (`INVALID_CURRENT_PASSWORD`) or weak password |
| `POST` | `/auth/resend-verification` | Resend the email-verification link | Auth | Self | `200` |
| `POST` | `/auth/switch-organization` | Switch the active organization | Auth | Target membership | `404` no active membership (same answer whether or not the organization exists) |
| `GET` | `/auth/invitations/:token` | Preview an organization invitation | Public (Rate-limited) | Invite org | `400` invalid or expired token |
| `POST` | `/auth/accept-invite` | Accept an invitation and sign in | Public (Rate-limited) | Invite org | `400` invalid or expired token |
| `GET` / `DELETE` | `/auth/sessions`, `/auth/sessions/:id` | List active sessions / revoke device | Auth | Self | `200`, `404` |
| `POST` | `/auth/2fa/setup`, `/auth/2fa/verify` | Setup & verify optional TOTP 2FA *(planned, R2)* | Auth | Self | `200`, `401` invalid TOTP |

### Organizations, Branches, Users & RBAC (`/organizations`, `/users`, `/roles`)
| Method | Route | Purpose | Auth & Permission | Org Scope | Validation & Errors |
| --- | --- | --- | --- | --- | --- |
| `GET` / `PATCH` | `/organizations/current` | View/update active firm profile & settings | `org:read` / `org:manage` | `req.auth.organizationId` | Zod org fields; `403`, `422` |
| `GET` | `/organizations/current/access` | My role and effective permissions in the active organization | Auth (any member) | `req.auth.organizationId` | `200`, `401` |
| `GET` | `/organizations/current/export` | Download all firm data as one JSON file (BL-R1-10) | `org:manage` **and** role `ORG_OWNER`; 10/h per IP | `organizationId` (every tenant table) | Attachment, `no-store`; secrets/ciphertext/storage keys excluded, PAN masked; audit `organization.export`; `403` non-owner |
| `GET` | `/organizations/current/integrations` | Status of external integrations (email, storage, malwareScan, monitoring): `{enabled, provider, healthy, detail}` from cheap live checks | `org:manage` | n/a (platform configuration; no tenant data) | `200`; `403` without `org:manage`; never returns hosts, buckets, keys or DSNs |
| `GET` / `POST` / `PATCH` | `/organizations/branches` | List/create/update firm branches *(planned, R3)* | `branches:manage` *(planned)* | `organizationId` | Unique `(organizationId, code)`; `409` |
| `GET` / `POST` | `/users`, `/users/invite` | List org members & invitations (paginated) / invite user | `users:read` / `users:invite` | `organizationId` | `409` already member, `403` |
| `GET` | `/users/:id` | Get a member | `users:read` | `organizationId` | `404` |
| `POST` / `DELETE` | `/users/:id/resend-invite`, `/users/:id/invite` | Re-send / revoke a pending invitation | `users:invite` | `organizationId` | `404`, `422` not pending |
| `PATCH` | `/users/:id/role`, `/users/:id/status` | Change member role / suspend or reactivate (`status`) | `users:manage` | `organizationId` | Cannot demote last `ORG_OWNER` (`422`); only owners grant `ORG_OWNER` |
| `GET` | `/roles`, `/roles/permissions` | List org roles with permissions / permission catalog | `roles:read` | `organizationId` | `200` |
| `POST` / `PUT` / `DELETE` | `/roles`, `/roles/:id/permissions`, `/roles/:id` | Create custom role / replace its permissions / delete an unused custom role | `roles:manage` | `organizationId` | `409` duplicate role name; system roles not editable; `422` role in use |

Invitation acceptance is under `/auth` (`GET /auth/invitations/:token`, `POST /auth/accept-invite`), not `/users`.


### Clients, Lawyers & Staff (`/clients`, `/lawyers`, `/lawyers/staff`)
| Method | Route | Purpose | Auth & Permission | Org Scope | Validation & Errors |
| --- | --- | --- | --- | --- | --- |
| `GET` / `POST` | `/clients` | List (paginated, search/filter) / create client | `clients:read` / `clients:write` | `organizationId` | Masked PII in list; `422` |
| `GET` / `PATCH` | `/clients/:id` | Get detail / update client | `clients:read` / `clients:write` | `organizationId` | `404` if wrong org |
| `POST` | `/clients/:id/archive`, `/clients/:id/restore` | Archive (no open cases) / restore client | `clients:archive` | `organizationId` | `422` while the client has open cases |
| `POST` / `PATCH` / `DELETE` | `/clients/:id/contacts`, `/clients/:id/contacts/:contactId` | Add / update / remove a contact person | `clients:write` | `organizationId` | `404` |
| `POST` | `/clients/:id/pii-reveal` | Audited reveal of the full PAN | `clients:pii_reveal` | `organizationId` | Reveal writes `AuditLog`; `403` |
| `POST` | `/clients/duplicate-check` | Soft duplicate warning while creating/editing (BL-R1-01): same name, email, phone (last 10 digits) or PAN | `clients:write` (PAN compared only with `clients:pii_reveal`) | `organizationId` | POST so PAN never appears in a URL; returns id, name, type, status, matched fields only; `400` when empty |
| `GET` | `/lawyers/:id/handover-preview` | What a handover would move: active matters, future scheduled hearings, open tasks | `lawyers:manage` | `organizationId` | `404` other firm |
| `POST` | `/lawyers/:id/handover` | Bulk reassignment when an advocate leaves (BL-R1-07), one transaction | `lawyers:manage` | `organizationId` | Body `{toLawyerId, cases, hearings, tasks, note?}`; LEAD role carried over; audit per record + `lawyer.handover`; timeline `ADVOCATE_HANDOVER`; notification `WORK_HANDOVER`; `422` self, `404` other firm |
| `GET` / `POST` / `PATCH` | `/lawyers`, `/lawyers/:id` | List advocates with live workload / create / detail / update advocate profile | `lawyers:read` / `lawyers:manage` | `organizationId` | `404`, `409` |
| `GET` / `POST` / `PATCH` | `/lawyers/staff`, `/lawyers/staff/:id` | List / create / update non-advocate staff profiles | `lawyers:read` / `lawyers:manage` | `organizationId` | `404`, `409` |
| `GET` | `/lawyers/:id/workload` | Live active cases, hearings & tasks count *(planned, R2; Release 1 returns workload in `GET /lawyers`)* | `lawyers:read` | `organizationId` | Real SQL aggregate; `404` |

### Cases, Parties, Notes & Timeline (`/cases`, `/notes`)
| Method | Route | Purpose | Auth & Permission | Org Scope | Validation & Errors |
| --- | --- | --- | --- | --- | --- |
| `GET` / `POST` | `/cases` | Paginated search/filter/sort / create case | `cases:read` / `cases:write` | `organizationId` (Portal: own) | Unique `caseRef`; `404` client wrong org |
| `GET` / `PATCH` | `/cases/:id` | View case workspace / update case details | `cases:read` / `cases:write` | `organizationId` | Emits `CaseEvent` + `AuditLog`; `422` archived |
| `POST` | `/cases/duplicate-check` | Soft duplicate warning (BL-R1-01): same CNR (case or recorded reference) or court case number | `cases:write` | `organizationId`; unassigned matches only counted (`restrictedCount`) | CNR normalised (spaces/hyphens removed) |
| `GET` | `/cases/:id/closure-check` | Open tasks and future scheduled hearings before disposal (BL-R1-06) | `cases:read` + case access | `organizationId` | `404` other firm/unassigned |
| `POST` | `/cases/:id/status` | Status change; closing needs `outcome`, optional `disposalDate` (stored in `closedAt`) and `cancelFutureHearings` (default false) | `cases:write` | `organizationId` | CNR rule: any 16 letters/digits (district layout is a UI warning); CNR changes emit `CNR_RECORDED/CHANGED/REMOVED` |
| `POST` | `/cases/:id/status`, `/cases/:id/stage` | Transition status (closing requires an outcome) / move to a lifecycle stage | `cases:write` | `organizationId` | `422` disallowed transition |
| `POST` | `/cases/:id/archive`, `/cases/:id/restore` | Soft-archive or restore closed case | `cases:archive` | `organizationId` | `403`, `404` |
| `GET` / `POST` / `PATCH` / `DELETE` | `/cases/:id/parties`, `/cases/:id/parties/:partyId` | Manage `CaseParty` records | `cases:read` / `cases:write` | `organizationId` | Valid `partyRole` |
| `GET` / `POST` / `DELETE` | `/cases/:id/lawyers`, `/cases/:id/lawyers/:assignmentId` | List / assign / unassign advocates (`CaseLawyer`) | `cases:read` / `cases:assign` (+ `cases:read`) | `organizationId` | Valid `assignmentRole`; active advocate of the same firm |
| `GET` / `POST` / `DELETE` | `/cases/:id/references`, `/cases/:id/references/:referenceId` | Court reference numbers (CNR, diary, filing, registration, appeal) | `cases:read` / `cases:write` | `organizationId` | `404` |
| `GET` | `/cases/:id/events` | Paginated chronological `CaseEvent` timeline | `cases:read` | `organizationId` | `404` |
| `GET` / `POST` / `PATCH` / `DELETE` | `/cases/:id/notes`, `/notes/:id` | Threaded internal & client-visible notes | `notes:read` / `notes:write` / `notes:publish_client` | `organizationId` | Portal sees `isClientVisible=true` only |

### Indian Courts, Hearings & Deadlines (`/courts`, `/hearings`, `/deadlines`)
| Method | Route | Purpose | Auth & Permission | Org Scope | Validation & Errors |
| --- | --- | --- | --- | --- | --- |
| `GET` | `/courts/types` | Court hierarchy types | `courts:read` | Global | `200` |
| `GET` / `POST` / `PATCH` | `/courts`, `/courts/:id` | List / add / detail / update (firm-added courts only) | `courts:read` / `courts:manage` | Global + `organizationId` | `courtType` validation; `409` |
| `GET` | `/hearings/calendar.ics` | iCalendar file of hearings in a range (≤ 100 days) | `hearings:read` + `cases:read` | Case access rules | `detail=minimal` (default: case reference only) or `full`; audit `hearing.calendar_export` |
| `POST` | `/hearings/:id/outcome` | Record outcome; ADJOURNED needs `nextHearingAt` **or** `nextDateAwaited: true` (BL-R1-03) | `hearings:write` | Case access | Response `relatedTasks` = open tasks due by the old date, for optional re-dating |
| `POST` | `/courts/:id/locations`, `/courts/locations/:locationId/courtrooms` | Add a bench / court complex; add a courtroom / court hall | `courts:manage` | `organizationId` | `404`, `409` |
| `GET` / `POST` | `/hearings` | List hearings (`?from=&to=&caseId=&lawyerId=&courtId=&status=&mine=`) / schedule | `hearings:read` + `cases:read` / `hearings:write` | `organizationId`, accessible cases | `404` wrong org case/court; `409 HEARING_CONFLICT` unless overridden with a reason |
| `GET` | `/hearings/calendar`, `/hearings/:id` | Hearings in a date range (max 100 days) / detail with participants & adjournment chain | `hearings:read` + `cases:read` | `organizationId`, accessible cases | `400` range > 100 days, `404` |
| `GET` | `/hearings/conflicts` | Check advocate & courtroom time overlaps | `hearings:read` | `organizationId` | Returns overlapping hearings list |
| `PATCH` / `POST` | `/hearings/:id`, `/hearings/:id/outcome` | Reschedule / record outcome, adjournment & next date | `hearings:write` | `organizationId` | Updates `Case.nextHearingDate` in `$transaction` |
| `POST` | `/hearings/:id/cancel` | Cancel a scheduled hearing | `hearings:write` | `organizationId` | `422` not scheduled |
| `POST` / `PATCH` / `DELETE` | `/hearings/:id/participants`, `/hearings/:id/participants/:participantId` | Add participant / mark attendance / remove | `hearings:write` | `organizationId` | `404` |
| `GET` / `POST` / `PATCH` | `/cases/:caseId/deadlines`, `/deadlines`, `/deadlines/:id` | Manage statutory/limitation deadlines & verification *(planned, R2)* | `deadlines:write` / `deadlines:verify` *(planned)* | `organizationId` | Only advocate can set `verifiedByAdvocate` |

### Documents, Tasks, Intake, Billing, Notifications, Reports & Audit
| Prefix | Key Endpoints | Auth & Permission | Scope & Key Rules |
| --- | --- | --- | --- |
| `/documents` | `POST /` (multipart), `GET /`, `GET /:id`, `GET /:id/download`, `PATCH /:id` (title, category, visibility), `DELETE /:id` (soft), `GET /deleted`, `POST /:id/restore` (within `DOCUMENT_RESTORE_WINDOW_DAYS`, default 30), `GET`/`POST /:id/versions`, `GET /:id/versions/:versionId/download` (BL-R1-05); *planned (R3):* `POST /:id/approve` | `documents:read` + `documents:write` (upload, edit) / `documents:download` / `documents:delete`; PRIVATE needs uploader or `documents:read_private`; `CLIENT_VISIBLE` needs `documents:publish_client`; `documents:approve` *(planned)* | Validates MIME/size; optional ClamAV scan of uploads and new versions (`422 MALWARE_DETECTED` + audit `document.malware_blocked`; `503 MALWARE_SCAN_UNAVAILABLE` when fail-closed); private vault (`local` or S3-compatible); download logs `DocumentAccessLog` + `AuditLog` |
| `/tasks` | `GET /` (list), `GET /board` (Kanban), `GET /:id`, `POST /`, `PATCH /:id`, `POST /:id/move`, `POST /:id/dependencies`, `DELETE /:id/dependencies/:dependencyId`, `POST /:id/comments`, `DELETE /:id` | `tasks:read/write` (`tasks:read_all` to see every task) | DONE blocked while a prerequisite is open (`422`); validates `TaskDependency` acyclic & same `organizationId` |
| `/intakes` *(planned, R2)* | `POST /public/:orgSlug` (Public, rate-limited), `GET /`, `PATCH /:id/status`, `POST /:id/convert`, `GET/POST /blacklist` | Public / `intakes:manage` / `blacklist:manage` | Blacklist check; `$transaction` converts to Client + Case (R2) |
| `/conflict-checks` *(planned, R2)* | `POST /run`, `GET /`, `PATCH /:id/decision` | `conflicts:review` | Cross-searches `clients` & `case_parties`; audited decision (R2) |
| `/notifications` | `GET /`, `PATCH /:id/read`, `PATCH /read-all`; *planned (R2):* `GET/PUT /preferences` | Auth (Self) | Scoped to `userId` + `organizationId`; in-app only in Release 1 |
| `/billing` *(planned, R2)* | `GET/PUT /billing/settings`, `GET/POST /fee-agreements`, `GET/POST /invoices`, `POST /invoices/:id/issue`, `GET /invoices/:id/pdf`, `POST /payments`, `POST /refunds`, `GET/POST /expenses` | `billing:write`, `payments:record`, `refunds:approve` | `Decimal(14,2)` INR; `Idempotency-Key` on payments/refunds; `$transaction` balance updates (R2) |
| `/dashboard`, `/search` & `/reports` | `GET /dashboard`, `GET /search?q=` (Release 1); *planned (R2):* `POST /reports/export`, `GET /reports/export/:jobId` | `org:read` (dashboard, search; widgets are permission-aware); `exports:run` *(planned)* | Real SQL aggregates; async CSV/Excel/PDF exports audited (R2) |
| `/audit-logs` | `GET /audit-logs` (paginated, filter by actor/action/resource/date), `GET /audit-logs/resource-types` | `audit:read` | **Read-only**; zero `POST`/`PATCH`/`DELETE` endpoints |
| `/ai` (matter assistant) | `GET /ai/status`, `PATCH /ai/settings` (`{enabled, includePartyNames?, documentTextEnabled?}`; switching off clears both opt-ins), `POST /ai/cases/:id/drafts` (`{kind: case_brief \| hearing_prep \| next_steps \| client_update, hearingId? (hearing_prep only), includeNotes}`; a client update never includes internal notes) | `cases:read` (status, drafts; drafts also need case access, and each record type its own read permission); `org:manage` **and** role `ORG_OWNER` (settings); drafts 30/h per IP | Off unless `AI_PROVIDER` is configured **and** the firm owner opts in (`403 AI_DISABLED`, `503 AI_NOT_CONFIGURED`). Draft is returned with `no-store`, never stored. Names masked unless the owner opts in; no PAN, contact details or document contents sent. Every point's citations are checked against the records sent; unknown keys removed, uncited points flagged. Audit `ai.draft` / `ai.draft_failed` (counts and token usage only, no text), `ai.settings_update`. Provider errors: `422 AI_REFUSED`, `502 AI_INCOMPLETE` / `AI_INVALID_OUTPUT`, `503 AI_BUSY` / `AI_UNAVAILABLE`. See `docs/security/AI_ASSISTANT.md` |
| `/obligations` (compliance) | `GET /cases/:id/obligations`, `POST /cases/:id/obligations` (`{kind, title 1–300, details?, reference?, hearingId?, directedOn?, dueDate? (YYYY-MM-DD), ownerId?}`), `GET /obligations?status=&kind=&open=&overdue=&mine=&caseId=&page=&pageSize=&sortOrder=` (firm register, due date ascending, undated last), `GET /obligations/summary` (open, overdue, due in 7 days, mine), `PATCH /obligations/:id` (any field plus `status`, `resolutionNote`, `evidenceDocumentId`; at least one field) | Reads: `cases:read`; create and update: `cases:read` + `cases:write`; attaching proof also needs `documents:read` | Matter access via `caseAccessWhere`; archived matters are read-only (`422`). Bodies are `.strict()`: `organizationId`, `resolvedById` and the like are rejected with `400`. Hearing and proof must be on the same matter (`422`); the owner must be able to open the matter and hold `cases:write` (`422`); due date before the order date `422`; waiving needs a note, complying needs a note or proof (`422`, also enforced by database CHECKs). A proof document the caller cannot open is returned as `evidenceDocument: null, evidenceRestricted: true`. Events `OBLIGATION_ADDED`, `OBLIGATION_RESOLVED`, `OBLIGATION_REOPENED`; audit `obligation.create`, `obligation.update`, `obligation.status_change`; notification `OBLIGATION_ASSIGNED` to a new owner. Overdue open obligations appear in `/insights` as `OBLIGATION_OVERDUE` (high) |
| `/intelligence` (documents) | `GET /intelligence/cases/:id/extraction` (reading status per document), `POST /intelligence/documents/:id/extract` (re-read current version), `POST /intelligence/cases/:id/search` (`{q 2–200, limit 1–50}` in the body so terms stay out of URLs and logs; page-level full-text search, snippets marked ⟦…⟧), `GET /intelligence/cases/:id/chronology`, `GET /intelligence/cases/:id/gaps`, `POST /intelligence/cases/:id/ask` (`{question 5–1000, kind: question \| hearing_brief}`), `GET /intelligence/cases/:id/outputs?status=`, `GET /intelligence/outputs/:id`, `POST /intelligence/outputs/:id/review` (`{decision: APPROVED \| REJECTED, note?}`; a rejection needs a note) | Extraction status, search, outputs: `cases:read` + `documents:read`; re-read: `documents:read` + `documents:write`; chronology and gaps: `cases:read`; ask: `cases:read` + `documents:read`, AI draft rate limit; review: `cases:read` + `documents:read` + `cases:write` **and** an advocate profile | Matter access via `caseAccessWhere`; text only from documents the caller may open now (`documentAccessWhere`, PRIVATE rules) and only current versions. Answers visible only to members who can open every quoted document. Ask: `503 AI_NOT_CONFIGURED`, `403 AI_DISABLED`, `403 AI_DOCUMENT_TEXT_DISABLED`, `422 NO_MATCHING_TEXT` (no provider call), provider errors as `/ai`; `201` with a stored DRAFT. Review: `403` without an advocate profile, `409` if already reviewed or a cited document has a newer version. Re-read: 30 per member per hour; `409` while being read or within 1 h of a timeout/memory/crash failure (restore obeys the same cool-down). All responses `no-store`. Audit `ai.matter_question`, `ai.matter_question_failed`, `ai.output_review`, `document.extraction_requested` (no text). See `docs/architecture/DOCUMENT_INTELLIGENCE.md` |
| `/insights` (needs attention) | `GET /insights?caseId=` | `cases:read`; hearing rules also need `hearings:read`, the task rule `tasks:read` | Rule-based, no AI and no writes. Checks the matters the caller can open: past hearing without outcome (>12 h), double-booked advocate in the next 14 days, unassigned upcoming hearing, open matter with no next date, overdue tasks (high after 7 days), no activity for 60 days, closed but not archived after 30 days. Each item has a count and up to 8 links. `caseId` limits it to one matter (404 if the caller cannot open it). |
