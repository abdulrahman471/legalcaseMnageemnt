# Real-World Workflows — LEXFLOW

> **Audience:** product owner, engineers and QA working on LEXFLOW.
> **Status date:** 2026-12-22 · **Basis:** code on branch `feat/release-1-mvp` (local), backend suite 79/79 passing and Playwright E2E 8/8 passing against a synthetic scratch database (both run 2026-12-22).
> **Rule:** a workflow is only "Implemented" when its API, persistence, permission checks and an automated test exist. UI status is tracked separately: every Release 1 page exists, but only some write paths are driven by a browser test.

## Status legend

| Mark | Meaning |
| --- | --- |
| **API ✅** | Endpoint(s) implemented, tenant-scoped, permission-checked and covered by the backend integration suite (`backend/test/*`). |
| **API ◐** | Endpoint(s) implemented but this specific behaviour has no dedicated automated test yet. |
| **UI ◐** | Frontend screen exists (`frontend/src/routes/router.tsx`) and the signed-in pages render in the Playwright smoke spec (`frontend/e2e/smoke.spec.ts`). A write path is browser-tested only where **Tests** names an E2E spec. |
| **UI ✗** | No frontend screen yet. |
| **Design** | Not implemented. The design below is a proposal for review, scheduled in [IMPLEMENTATION_BACKLOG.md](../roadmap/IMPLEMENTATION_BACKLOG.md). |

Every write listed below runs inside one database transaction under the tenant's Row-Level-Security context (`withTenant`), and its audit record commits atomically with the change (`auditService.record`). Roles are the 12 system roles in `packages/shared/src/permissions.ts` (see [USER_ROLES.md](../USER_ROLES.md)).

---

## A. Firm registration & tenant setup — API ✅ · UI ◐

| Aspect | Detail |
| --- | --- |
| Role | Prospective firm owner (unauthenticated). |
| Preconditions | Email not already registered. |
| Inputs | Firm name, owner full name, email, password (≥10 chars with upper, lower, digit), optional phone. |
| API | `POST /auth/register` → `POST /auth/verify-email` (token from email) |
| DB changes | `organizations`, `users`, `organization_memberships` (role `ORG_OWNER`), `user_sessions` (refresh-token family), `email_verification_tokens`, system `roles`. The owner is not an advocate until a lawyer profile is created (`POST /lawyers`). |
| Permission checks | Public endpoint; rate-limited; Origin allow-list. |
| Success | 201, HttpOnly refresh cookie + CSRF cookie, access token in JSON only. |
| Failure | 409 duplicate email; 400 weak password / invalid fields; 429 rate limit. |
| Audit | `organization.register`, `auth.email_verified`. |
| Notifications | Verification email (console adapter in development). |
| Tests | `auth.test.ts` › registers a firm…; rejects duplicate email…; verifies email… |
| Gaps | Firm-level settings (GST, invoice numbering) are Release 2. No plan/subscription limits. |

## B. Invitations, roles & permissions — API ✅ · UI ◐ (Settings › Members, Roles, Access)

| Aspect | Detail |
| --- | --- |
| Role | `ORG_OWNER`, `ORG_ADMIN` (`users:invite`, `users:manage`, `roles:manage`). |
| Preconditions | Inviter is an active member; role exists in the firm. |
| Inputs | Email, full name, role. Role change: role id. Suspension: status. Custom role: name, description, permission keys. |
| API | `POST /users/invite`, `POST /users/:id/resend-invite`, `DELETE /users/:id/invite`, `GET /auth/invitations/:token`, `POST /auth/accept-invite`, `PATCH /users/:id/role`, `PATCH /users/:id/status`, `POST /roles`, `PUT /roles/:id/permissions`, `DELETE /roles/:id`. |
| DB changes | `organization_memberships` (INVITED → ACTIVE / SUSPENDED), `users` (created on acceptance if new), `roles`, `role_permissions`. |
| Permission checks | Only owners may grant `ORG_OWNER`; the last owner cannot be demoted; system roles are not editable; membership must be ACTIVE on **every request** (`middleware/authenticate.ts`). |
| Success | Invite email with single-use hashed token; acceptance signs the user in. |
| Failure | 403 role escalation; 409 already a member; 400 invalid, expired or revoked invite; 422 deleting a role in use. |
| Audit | `membership.invite`, `membership.invite_resend`, `membership.invite_revoke`, `membership.invite_accepted`, `membership.role_change`, `membership.suspend`, `membership.reactivate`, `role.create`, `role.permissions_update`, `role.delete`. |
| Notifications | Invite email; in-app `ROLE_CHANGED`. |
| Tests | `rbac.test.ts` › only owners can grant the owner role… ; org admins cannot… · `security-hardening.test.ts` › a suspended member is refused immediately, and reactivation restores access · E2E `workflows.spec.ts` › invite a colleague, then revoke the pending invitation. |
| Gaps | Role change, suspension and custom-role editing are not driven by a browser test. No bulk "reassign this member's matters" action — see workflow M / scenario S-10. |

## C. Client onboarding & conflict check — API ✅ (onboarding) · Design (conflict check) · UI ◐

| Aspect | Detail |
| --- | --- |
| Role | `clients:write` (owner, admin, partner, lawyer, case manager, paralegal by default). |
| Preconditions | — |
| Inputs | Type (individual/corporate), name, email, phone(s), address, city, state/UT, PIN, PAN, GSTIN, occupation, notes, consent-recorded flag, contact persons. |
| API | `POST /clients`, `PATCH /clients/:id`, `POST /clients/:id/contacts` (+ PATCH/DELETE), `POST /clients/:id/pii-reveal`, `POST /clients/:id/archive` / `restore`. |
| DB changes | `clients`, `client_contacts`. |
| Validation | Indian phone, 6-digit PIN, PAN `ABCDE1234F`, 15-char GSTIN (server-side Zod). |
| Privacy | PAN is **masked in every response and audit record**; the full value is returned only by the permission-gated, audited reveal endpoint. PAN is encrypted at rest with AES-256-GCM (`panCiphertext`, plus `panLast4` for display; migration `20261222090100_client_pan_encryption`, SEC-GAP-03). |
| Success / failure | 201 / 400 field errors; archive refused (422) while the client has open matters. |
| Audit | `client.create`, `client.update`, `client.contact_*`, `client.pii_reveal`, `client.archive`, `client.restore`. |
| Tests | `api-hygiene.test.ts` › validates Indian client identifiers and masks PAN…; `cases-hearings.test.ts` › an archived client cannot be archived while it has open cases; `security-hardening.test.ts` › SEC-GAP-03 (ciphertext at rest, masked API value, audited reveal). E2E `lifecycle.spec.ts` creates a client through the UI. |
| **Conflict-of-interest check (Design)** | Before creating a client or adding a party, search existing clients, case parties and opposing parties (name, PAN, phone, email; normalised) **within the same firm only** and show possible conflicts; the user records a decision (`clear` / `waived with reason` / `declined`) that is audited. Proposed API `POST /conflict-checks` + `conflict_checks` table. Release 2 (`GAP-01`). |
| Engagement & fee terms | Design — Release 2 (`GAP-04`, billing). |

## D. Case intake & registration — API ✅ · UI ◐

| Aspect | Detail |
| --- | --- |
| Role | `cases:write`. |
| Preconditions | Client exists and is not archived; court (optional) exists in the global directory or the firm's own courts. |
| Inputs | Title, client, practice area, case type, priority, description, court + bench, CNR, court case number, filing number & date, jurisdiction, judge, lifecycle, parties, lead advocate. **CNR is optional** — a matter can be registered before it is numbered. |
| API | `POST /cases`, `PATCH /cases/:id`, `POST /cases/:id/references` (diary / filing / registration / appeal numbers). |
| DB changes | `cases` (firm-sequenced `caseRef`, e.g. `SLA/2026/0007`), `case_parties`, `case_lawyers`, `court_case_references`, `case_events` (`CASE_CREATED`). |
| Validation | CNR normalised (upper-case, spaces/dashes removed) and checked against `^[A-Z]{4}[A-Z0-9]{2}\d{10}$` (16 chars); filing date not in the future. |
| Success | 201 with the case workspace; if the creator would not be able to see it (assigned-only role, not assigned) the API returns `{ visible: false }` instead of leaking details. |
| Audit / timeline | `case.create`; timeline `CASE_CREATED`. |
| Notifications | `CASE_ASSIGNED` to the lead advocate (not to the actor). |
| Tests | `cases-hearings.test.ts` › auto-numbers cases per firm…; validates Indian identifiers (CNR)… |
| Gaps | Initial task templates per case type (Design, Release 2). Data provenance of court fields (manual vs official) is not modelled — see [INDIAN_LEGAL_SOURCE_REGISTER.md](../research/INDIAN_LEGAL_SOURCE_REGISTER.md). |

## E. Parties & advocate assignment — API ✅ · UI ◐

| Aspect | Detail |
| --- | --- |
| Role | Parties: `cases:write`. Assignment: `cases:assign`. |
| API | `POST/PATCH/DELETE /cases/:id/parties/:partyId`, `POST /cases/:id/lawyers`, `DELETE /cases/:id/lawyers/:assignmentId`. |
| Rules | Advocate must be an active lawyer profile of the same firm; assigned-only roles (`LAWYER`, `ASSOCIATE`) gain access to the matter only while assigned. |
| Audit | `case.party_add/update/remove`, `case.lawyer_assign/unassign`. Notification `CASE_ASSIGNED`. |
| Tests | `rbac.test.ts` › assigned-only advocates see a matter only once assigned; associates cannot … assign advocates. |

## F. Courts & jurisdiction — API ✅ · UI ◐ (`/courts`, `/courts/:id`; add court / bench / court hall dialogs not browser-tested)

| Aspect | Detail |
| --- | --- |
| Role | Read: `courts:read` (every member). Manage firm courts: `courts:manage`. |
| Data | Global directory seeded with 16 public courts (Supreme Court, High Courts with benches, district courts, tribunals) and 10 court types; firms can add their own courts, benches/complexes and court halls. Judges' names are **not** seeded. |
| API | `GET /courts`, `GET /courts/types`, `GET /courts/:id`, `POST /courts`, `PATCH /courts/:id` (own courts only), `POST /courts/:id/locations`, `POST /courts/locations/:locationId/courtrooms`. |
| Audit | `court.create`, `court.update`, `court.location_add`, `court.courtroom_add`. |
| Gaps | No official court-establishment code list import (Design — requires verifying an authorised data source). |

## G. Hearing scheduling & adjournments — API ✅ · UI ◐ (`/hearings` list + detail; `/calendar` month grid, day agenda and list view — no week view)

| Aspect | Detail |
| --- | --- |
| Role | `hearings:write` + case access. |
| Preconditions | Matter accessible, not archived, not closed. |
| Inputs | Matter, date-time (IST), duration, type, purpose, cause-list item no., judge, court / bench / hall, appearing advocate. |
| API | `GET /hearings/conflicts` (preview), `POST /hearings`, `PATCH /hearings/:id`, `POST /hearings/:id/outcome`, `POST /hearings/:id/cancel`, participants CRUD, `GET /hearings/calendar` (≤100 days). |
| Rules | **Advocate double-booking blocks** (409 `HEARING_CONFLICT`) unless overridden with a reason (≥5 chars, audited as `hearing.create_conflict_override`). **Court-hall overlaps are informational** — Indian cause lists list many matters in one hall. Conflicts with matters the user cannot see are redacted ("Another matter (restricted)"). |
| Adjournment | Outcome `ADJOURNED` requires a reason and a next date; creates a follow-up hearing linked by `rescheduledFromId`, preserves the original, and updates the matter's next hearing date. |
| Audit / timeline | `hearing.create`, `hearing.update`, `hearing.outcome`, `hearing.cancel`, participant events; timeline entries. |
| Notifications | `HEARING_SCHEDULED`, `HEARING_RESCHEDULED` to the appearing advocate (never the actor). **No reminders before the hearing yet** (needs Redis/BullMQ — Release 2, ADR-010). |
| Tests | `cases-hearings.test.ts` › blocks double-booking…; courtroom overlaps are informational…; adjournment requires a reason and next date…; calendar … 100-day window; the assigned advocate is notified… · E2E `lifecycle.spec.ts` (schedule, adjourned outcome, follow-up) and `workflows.spec.ts` › double-booking an advocate is blocked until an override reason is given. |
| UI gaps | Hearings list filters are upcoming / past / all, status and "only my hearings" — no advocate or court filter. |

## H. Orders, judgments & the case timeline — API ✅ (partial) · UI ◐

| Aspect | Detail |
| --- | --- |
| Implemented | Order summary and outcome text on each hearing; upload of the order/judgment PDF as a document (`category: ORDER / JUDGMENT`); append-only timeline (`GET /cases/:id/events`) protected by DB triggers and privileges. |
| Gaps (Design) | A structured "order" record (date, bench, operative portion, linked document) and automatic timeline entry `ORDER_RECORDED` when a document of category ORDER/JUDGMENT is uploaded — currently the upload records `DOCUMENT_UPLOADED`. |
| Tests | `database-security.test.ts` › audit log, document access log and case timeline are append-only. |

## I. Secure documents — API ✅ · UI ◐

| Aspect | Detail |
| --- | --- |
| Role | Read `documents:read` (+ case access; PRIVATE also needs uploader or `documents:read_private`). Write `documents:write`. Delete `documents:delete`. |
| Inputs | File (PDF, DOC/DOCX, PNG, JPG, TXT, ≤ `MAX_UPLOAD_MB`), matter or client, title, description, category, visibility (TEAM / PRIVATE / CLIENT_VISIBLE). |
| Upload checks | Size (413), extension allow-list and declared MIME (415), **magic-byte signature** (spoofed files rejected), filename sanitised; SHA-256 stored. File written first, DB transaction second, file removed on failure. |
| Download | Only via authorised `GET /documents/:id/download`; access-log row + audit committed **before** streaming; `Content-Disposition: attachment`, `nosniff`, `no-store`, `CSP: sandbox`; rate-limited. **No public URLs.** |
| Delete | Soft delete; file retained on disk. |
| Audit | `document.upload`, `document.update`, `document.visibility_change`, `document.delete`, `document.download`; access log `DOWNLOAD`. |
| Tests | `documents-tasks.test.ts` › accepts a genuine PDF…; rejects disallowed types, spoofed content and oversize files; sanitises path-traversal filenames; downloads as a non-cacheable…; soft-deleted documents disappear… · `rbac.test.ts` › private documents…; publishing to the client requires `documents:publish_client`. |
| UI | `/documents` list and `/documents/:id` detail (current version, SHA-256, access log). No version list. E2E `lifecycle.spec.ts` uploads and downloads a document. |
| Gaps | **No new-version upload endpoint** (schema has `document_versions`; only v1 is created). **No restore of a soft-deleted document** (scenario S-16). Retention policy not implemented. Malware scanning not implemented. |

## J. Tasks, reminders & internal notes — API ✅ (tasks, notes) · Design (reminders) · UI ◐

| Aspect | Detail |
| --- | --- |
| Tasks | Kanban (`GET /tasks/board`), create/edit/move/delete, prerequisites with cycle detection (BFS, self/duplicate rejected), comments. A task cannot move to DONE while a prerequisite is open (422 lists them). Members without `tasks:read_all` see and assign only their own tasks. |
| Notes | Threaded case notes (`/cases/:id/notes`, `/notes/:id`), pin, edit/delete by author; notes are legal work product — roles such as `ACCOUNTANT` cannot read them. |
| Audit | `task.*`, `note.*`. Notifications `TASK_ASSIGNED`, `TASK_COMMENT`, `TASK_COMPLETED`. |
| Tests | `documents-tasks.test.ts` (tasks block), `rbac.test.ts` › accountant… not legal notes. |
| Reminders (Design) | Due-date and hearing reminders via BullMQ jobs with idempotency keys and retry/backoff — Release 2. |

## K. Client communication & notifications — In-app only (API ✅) · Design (email/SMS/portal)

| Aspect | Detail |
| --- | --- |
| Implemented | In-app notifications (`GET /notifications`, mark read / all read) for 8 event types: `CASE_ASSIGNED`, `HEARING_SCHEDULED`, `HEARING_RESCHEDULED`, `DOCUMENT_UPLOADED` (to advocates assigned to the matter; not for PRIVATE uploads), `ROLE_CHANGED`, `TASK_ASSIGNED`, `TASK_COMMENT`, `TASK_COMPLETED`; shown on the `/notifications` page; transactional emails for verification, reset and invitations. |
| Not implemented | Client-facing messages, email/SMS/WhatsApp notifications for matters, client portal (Release 3, `GAP-05`). The `CLIENT_VISIBLE` document flag exists but nothing is delivered to clients yet. |

## L. Fees, invoices, expenses & receipts — Design (Release 2)

Not implemented. See `GAP-04` in [FEATURE_GAP_ANALYSIS.md](../FEATURE_GAP_ANALYSIS.md). Proposed scope: fee agreements per matter (fixed / per-appearance / retainer), INR invoices with GST (SAC 9982) and firm-configurable numbering, partial payments, expenses, receipts, outstanding-balance ageing, printable statements, overdue reminders (BullMQ). Open decisions are listed in [DOCUMENTATION_INVENTORY.md §4](../DOCUMENTATION_INVENTORY.md).

## M. Case closure, archival & retention — API ✅ (closure, archive) · Design (retention)

| Aspect | Detail |
| --- | --- |
| Implemented | `POST /cases/:id/status` to `CLOSED` **requires an outcome**, cancels pending hearings, records `closedAt`; closed matters can be archived (read-only) and restored; re-opening is an allowed transition. |
| Tests | `cases-hearings.test.ts` › closing requires an outcome, cancels pending hearings and makes the case archivable; rejects … disallowed status transitions. |
| Gaps (Design) | Closure checklist (open tasks, unpaid invoices), retention schedule and legal-hold, export of a matter file, member off-boarding with bulk reassignment. |

## N. Audit logs & administrative reporting — API ✅ · UI ◐ (`/audit` with action, resource type, member and date filters)

| Aspect | Detail |
| --- | --- |
| Implemented | Append-only `audit_logs` (DB trigger + no UPDATE/DELETE grant) with actor, before/after (PII masked), request id, IP, user agent; `GET /audit-logs` filtered by actor, resource, action, date range; restricted to `audit:read`. |
| Refused access | 403s and tenant-scoped 404s on record URLs are written as `access.denied` / `access.not_found`; a foreign `X-Organization-Id` as `access.denied_organization` (`modules/audit/access-denied.ts`; request bodies never stored; throttled per actor + route). |
| Tests | `rbac.test.ts` › audit log is restricted…; `database-security.test.ts` › append-only; `security-hardening.test.ts` › SEC-GAP-02 (refused access is audited); E2E `isolation.spec.ts` (attempt visible on `/audit?action=access.not_found`). |
| Gaps | CSV/PDF reports and exports are Release 2. |
