# LEXFLOW permission matrix (Release 1, as implemented)

Status date: 2026-12-22; billing keys added 2026-12-23 (uncommitted working tree). Source of truth: `packages/shared/src/permissions.ts` (the table below is generated from it), enforced server-side by `createModuleRouter` → `requireMember` → `requirePermission` (`backend/src/shared/http/router.ts`, `backend/src/middleware/authenticate.ts`). Permissions are re-read from the database on every request, so revocation and role changes apply on the next request (test: `security-hardening.test.ts` "BL-T03"). Frontend visibility is not a security boundary.

## 1. Roles

| Code | Role key | Requested persona | Notes |
|---|---|---|---|
| OWN | ORG_OWNER | Organization Owner | All permissions; only role that can grant Owner, export the firm, change AI settings |
| ADM | ORG_ADMIN | Firm Administrator | No `roles:manage`, cannot author notes or publish to clients |
| BM | BRANCH_MANAGER | (operations lead) | Can invite operational staff only (see PERM-D2) |
| SA | SENIOR_ADVOCATE | Senior Advocate | Firm-wide matters, private documents, PAN reveal |
| ADV | LAWYER | Advocate | Assigned matters only |
| JR | ASSOCIATE | Junior Advocate | Assigned matters only |
| PL | PARALEGAL | Paralegal | Firm-wide matters (`cases:read_all`), no PAN reveal |
| CM | CASE_MANAGER | Legal Assistant (nearest) | |
| REC | INTAKE_STAFF | Receptionist | |
| ACC | ACCOUNTANT | Accountant | `billing:read` + `billing:manage` (invoices, payments, statements, settings); case metadata only, no notes or documents; cannot log time |
| GS | GENERAL_STAFF | (support staff) | Tasks only |
| CLI | CLIENT_PORTAL_USER | Client | Zero permissions; the portal is Release 3 |
| — | (none) | Platform Super Administrator | NOT_IMPLEMENTED by design: no in-app cross-tenant role exists, so no org user can reach platform administration |

## 2. Role × permission (generated)

| Permission | OWN | ADM | BM | SA | ADV | JR | PL | CM | REC | ACC | GS | CLI |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `org:read` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | · |
| `org:manage` | ✓ | ✓ | · | · | · | · | · | · | · | · | · | · |
| `users:read` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | · | · |
| `users:invite` | ✓ | ✓ | ✓ | · | · | · | · | · | · | · | · | · |
| `users:manage` | ✓ | ✓ | · | · | · | · | · | · | · | · | · | · |
| `roles:read` | ✓ | ✓ | · | · | · | · | · | · | · | · | · | · |
| `roles:manage` | ✓ | · | · | · | · | · | · | · | · | · | · | · |
| `clients:read` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | · | · |
| `clients:write` | ✓ | ✓ | ✓ | ✓ | ✓ | · | ✓ | ✓ | ✓ | · | · | · |
| `clients:archive` | ✓ | ✓ | · | ✓ | · | · | · | · | · | · | · | · |
| `clients:pii_reveal` | ✓ | ✓ | · | ✓ | · | · | · | · | · | · | · | · |
| `lawyers:read` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | · | · | · | · |
| `lawyers:manage` | ✓ | ✓ | · | ✓ | · | · | · | · | · | · | · | · |
| `cases:read` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | · | ✓ | · | · |
| `cases:read_all` | ✓ | ✓ | ✓ | ✓ | · | · | ✓ | ✓ | · | ✓ | · | · |
| `cases:write` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | · | · | · | · |
| `cases:assign` | ✓ | ✓ | ✓ | ✓ | · | · | · | ✓ | · | · | · | · |
| `cases:archive` | ✓ | ✓ | · | ✓ | · | · | · | · | · | · | · | · |
| `courts:read` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | · | · | · | · |
| `courts:manage` | ✓ | ✓ | ✓ | ✓ | ✓ | · | · | ✓ | · | · | · | · |
| `hearings:read` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | · | · | · | · |
| `hearings:write` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | · | · | · | · |
| `documents:read` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | · | · | · | · | · |
| `documents:write` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | · | · | · | · | · |
| `documents:download` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | · | · | · | · | · |
| `documents:delete` | ✓ | ✓ | · | ✓ | · | · | · | · | · | · | · | · |
| `documents:read_private` | ✓ | ✓ | · | ✓ | · | · | · | · | · | · | · | · |
| `documents:publish_client` | ✓ | · | · | ✓ | · | · | · | · | · | · | · | · |
| `notes:read` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | · | · | · | · | · |
| `notes:write` | ✓ | · | · | ✓ | ✓ | ✓ | ✓ | · | · | · | · | · |
| `notes:publish_client` | ✓ | · | · | ✓ | ✓ | · | · | · | · | · | · | · |
| `tasks:read` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | · |
| `tasks:read_all` | ✓ | ✓ | ✓ | ✓ | · | · | · | ✓ | · | · | · | · |
| `tasks:write` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | · |
| `time:write` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | · | · | · | · |
| `billing:read` | ✓ | ✓ | ✓ | ✓ | · | · | · | · | · | ✓ | · | · |
| `billing:manage` | ✓ | ✓ | · | · | · | · | · | · | · | ✓ | · | · |
| `reports:read` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | · | ✓ | · | · |
| `audit:read` | ✓ | ✓ | · | · | · | · | · | · | · | · | · | · |

## 3. Record-level rules (beyond the table)

| Rule | Where | Test evidence |
|---|---|---|
| Members without `cases:read_all` see only matters where they are an active assigned advocate | `caseAccessWhere` (`cases.service.ts`) | `rbac.test.ts`, `tenant-isolation.test.ts` |
| Client-only documents (KYC, ID proofs) follow matter access: assigned-only members see them only for clients of their own matters | `documentAccessWhere` (`documents.service.ts`) | `matter-access.test.ts` (new) |
| PRIVATE documents: uploader or `documents:read_private` only | `documentAccessWhere` | `rbac.test.ts` |
| A case-linked task can only be assigned to someone who can open the case | `tasks.service.ts` → `casesService.memberCanReadCase` | `matter-access.test.ts` (new) |
| Handover never moves hearings/tasks on matters the recipient cannot open (reported as `skipped`) | `lawyers.service.ts` | `handover.test.ts` (new case) |
| Grant rule: nobody may assign a role, or create/edit a custom role, containing permissions they do not hold | `assertGrantable` (`roles.service.ts`), `users.service.ts` | `privilege-escalation.test.ts` (new) |
| Acting on a member (role change, suspend, resend/revoke invite) requires that their current role is within your own permissions | `users.service.ts` | `privilege-escalation.test.ts` |
| Only the Owner grants/removes Owner; the firm always keeps one active Owner | `users.service.ts` | `rbac.test.ts` |
| PAN reveal needs `clients:pii_reveal`, is rate-limited, audited, `no-store` | `clients.service.ts` | `pii-encryption.test.ts`, `security-hardening.test.ts` |
| AI drafts use only what the caller may read; client updates exclude notes, private documents, task details and adjournment reasons | `ai.service.ts` | `ai-assistant.test.ts` |
| `billing:read` follows matter access: without `cases:read_all` a member sees invoices only on matters they are assigned to plus client-level invoices (no matter), colleagues' time and expenses only on their matters (own rows always), cannot bill work on matters they cannot open, and gets the client statement with `partial: true`. `GET /billing/summary` is a firm-wide aggregate | `invoiceAccess`, `itemAccess` (`billing.service.ts`), `rowAccess` (`time.service.ts`) | `billing-access.test.ts` (new, 5 tests) |
| Time and expenses: members without `billing:read` see only their own rows; edits by the author (`time:write`) or a `billing:manage` holder, never once invoiced; only `billing:manage` sets a rate | `time.service.ts`; trigger `lexflow_billed_item_guard` | `billing.test.ts` |
| Billing settings audit omits bank account text (`'(set)'` only) | `billing.service.ts` `updateSettings` | No test yet |
| Conflict search (`clients:read`) reports matches on matters the caller cannot open as `restricted`, with no matter or client detail | `conflicts.service.ts` (`caseAccessWhere`) | `conflicts.test.ts` |
| Every tenant query is also bound by PostgreSQL RLS (`lexflow_app` cannot bypass); `role_permissions` now under RLS | migrations | `database-security.test.ts` |

## 4. Policy decisions (owner review requested)

- **PERM-D1 (authoring delegation).** A firm administrator (holder of `users:manage`) may assign roles that contain `notes:write`, `notes:publish_client` and `documents:publish_client` without holding them, so an Org Admin can staff the firm with advocates. Risk accepted and audited: an admin could invite a second account they control as an advocate. Alternative: restrict to the Owner (then admins cannot invite advocates).
- **PERM-D2 (Branch Manager).** A Branch Manager must hold every permission they grant, so they can invite Case Managers, Intake staff, General staff, Client-portal users and other Branch Managers, but not advocates/paralegals (who carry `notes:write`). Since 2026-12-23 they also cannot invite Accountants, because that role carries `billing:manage`, which a Branch Manager does not hold.
- **PERM-D3.** `reports:read` is granted to 8 roles but no route checks it (dashboard uses `org:read`). Left unchanged pending a decision on what "reports" gates; recorded as GAP-PERM-03.

## 5. Not implemented (honest)

Refund approval and fee agreements (billing itself is built, see above), client-portal record sharing, temporary access grants, platform super-admin, MFA, ABAC beyond matter assignment. See `LEXFLOW_REMAINING_GAPS.md`.
