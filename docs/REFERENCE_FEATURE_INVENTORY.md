# Reference Feature Inventory — LEXFLOW

Every relevant capability verified in the three reference repositories (`JuridicAI`, `AnikaLegal Clerk`, `Court Case Management`) is cataloged below with **actual source-code evidence** and honest implementation status.

**Reference Status Legend**: `Implemented` | `Implemented + tested` | `Partially implemented` | `Schema-only` | `Stub / incomplete` | `Planned / roadmap only`

---

## 1. JuridicAI (`gabrielmaialva33/juridicai`) — Inventory (15 Entries)

| ID | Feature | Source Evidence | Reference Status | Business Purpose | Security / Dependencies |
| --- | --- | --- | --- | --- | --- |
| `REF-J01` | Multi-tenant workspaces (`tenants` + `tenant_memberships`) | `database/migrations/0010_create_tenants_table.ts`, `0013_create_tenant_memberships_table.ts`, `app/middleware/tenant_middleware.ts` | Implemented + tested (`tests/unit/tenant/tenant_context.spec.ts`) | Isolate data per organization & allow switching | PostgreSQL, tenant context middleware |
| `REF-J02` | PostgreSQL Row-Level Security helper (`with_tenant_rls`) | `app/shared/helpers/with_tenant_rls.ts`, `database/migrations/0065_create_pii_rls_and_audit_rules.ts` | Implemented | DB-enforced tenant/PII isolation | PostgreSQL RLS policies |
| `REF-J03` | Normalized RBAC (`roles`, `permissions`, `role_permissions`, `user_roles`) | `database/migrations/0020`–`0026`, `app/middleware/permission_middleware.ts`, `app/shared/services/permission_cache_service.ts` | Implemented + tested (`permission_authorization.spec.ts`) | Fine-grained permission checks with Redis caching | Bouncer + Redis |
| `REF-J04` | Session/Auth + Argon2 hashing + API auth tokens | `app/modules/auth/{routes.ts,services/auth_service.ts}`, `config/hash.ts`, `database/migrations/0011`–`0012` | Implemented *(no refresh-token rotation found)* | Signup, login, logout, profile, API tokens | Argon2, Redis session |
| `REF-J05` | Dedicated `pii` schema + controlled reveal dialog | `database/migrations/0060`–`0064`, `app/modules/pii/`, `inertia/components/pii/reveal-dialog.tsx` | Implemented | Mask sensitive personal data & audit every reveal | `pii_access_logs` (append-only triggers), RLS |
| `REF-J06` | Immutable `audit_logs` + `security_audit_logs` | `database/migrations/0070`–`0071` (`prevent_audit_log_mutation` `BEFORE UPDATE`/`DELETE` triggers), `app/shared/services/audit_service.ts` | Implemented *(DB-level append-only triggers)* | Track business & security mutations | TimescaleDB/PG triggers + RLS |
| `REF-J07` | Background job queues & retries | `start/jobs.ts`, `app/shared/services/queue_service.ts` | Implemented + tested (`operational_jobs.spec.ts`) | Reliable async sync and job retries | Redis + BullMQ |
| `REF-J08` | Async CSV exports (`export_precatorios_handler.ts`) | `app/modules/exports/`, `database/migrations/0080_create_export_jobs_table.ts` | Implemented + tested (`export_precatorios_handler.spec.ts`) *(CSV verified; `exceljs` in `package.json`; no PDF)* | Non-blocking bulk data exports | BullMQ |
| `REF-J09` | Scheduled data retention policy enforcement | `database/migrations/0082`, `0087`, `start/scheduler.ts`, `app/modules/maintenance/jobs/apply_retention_policy_handler.ts` | Implemented | Scheduled retention purge/archival enforcement | PG retention config + BullMQ scheduler |
| `REF-J10` | Client-side error telemetry | `app/modules/client_errors/`, `database/migrations/0081_create_client_errors_table.ts` | Implemented | Capture frontend crashes centrally | Authenticated route |
| `REF-J11` | Feature flags | `app/shared/services/feature_flag_service.ts` | Implemented | Safe progressive rollouts | Env/config |
| `REF-J12` | Source provenance & asset field evidence (`source_records`, `asset_field_evidences`) | `database/migrations/0030`, `0045`, `0088`, `app/modules/precatorios/services/asset_field_evidence_service.ts` | Implemented + tested | Trace extracted precatório fields back to raw source records | S3/FS Drive |
| `REF-J13` | Operational Kanban pipeline & desk UI | `inertia/components/ui/kanban.tsx`, `inertia/pages/operations/pipeline.tsx` | Implemented | Drag-and-drop workflow pipeline UI | `@dnd-kit`, React |
| `REF-J14` | Brazilian tribunal/SIOP/DataJud/DJEN/BCB ingestion | `app/modules/integrations/`, `app/modules/siop/`, `app/modules/legal_publications/` | Implemented + tested | Brazilian precatório origination | Country-specific |
| `REF-J15` | Worker heartbeats & operational health monitoring | `app/modules/admin/{controllers/health_controller.ts,models/worker_heartbeat.ts,services/operational_health_service.ts}` | Implemented + tested (`operational_health_service.spec.ts`) | Monitor queue worker liveness & job recovery | Redis + PG |

---

## 2. AnikaLegal Clerk (`AnikaLegal/clerk`) — Inventory (19 Entries, *Reference-Only*)

| ID | Feature | Source Evidence | Reference Status | Business Purpose | Security / Dependencies |
| --- | --- | --- | --- | --- | --- |
| `REF-K01` | Modular Django domain apps | `app/{accounts,blacklist,caller,case,core,emails,intake,microsoft,notify,office,slack,webhooks}/` | Implemented + tested | Clean domain separation across legal operations | Django |
| `REF-K02` | Accounts, roles & user invitation flow | `app/accounts/{access.py,role.py}`, `frontend/src/features/invite/` | Implemented + tested | Invite staff, assign groups/roles | Django auth |
| `REF-K03` | Case/Issue lifecycle (Topic, Stage, Outcome, Fileref) | `app/core/models/issue.py`, `app/case/views/` | Implemented + tested | Structured legal matter tracking & inbox review | Object-level `check_permission` |
| `REF-K04` | Critical dates & hearing date tracking (`IssueDate`) | `app/core/models/issue_date.py`, `frontend/src/features/date/` | Implemented + tested | Track filing deadlines, limitation, hearing type/location, review status | Audited via `django-auditlog` |
| `REF-K05` | Threaded case notes & unified event feed (`IssueNote`, `IssueEvent`) | `app/core/models/issue_note.py`, `issue_event.py` | Implemented | Chronological case notes & system events | Case permission check |
| `REF-K06` | Client & Person CRM (`Client`, `Person`, `Tenancy`) | `app/core/models/{client.py,person.py,tenancy.py}` | Implemented | Separate legal entity/person records from cases | Encrypted fields (`fernet`) |
| `REF-K07` | Public/structured intake submissions (`Submission`) | `app/core/models/submission.py`, `app/intake/`, `frontend/src/features/submission/` | Implemented | Capture structured client intake & convert to cases | reCAPTCHA, webhooks |
| `REF-K08` | Contact blacklist (`blacklist`) | `app/blacklist/{models.py,service.py}` | Implemented + tested | Block abusive/conflicted emails & phone numbers | Service validation |
| `REF-K09` | Inbound/outbound email threads & templates (`emails`) | `app/emails/{models.py,service/,utils/}` | Implemented + tested | Case-linked email threads, attachments, templates | SendGrid / SMTP |
| `REF-K10` | Microsoft Graph & SharePoint sync (`microsoft`) | `app/microsoft/{endpoints/,management/}` | Implemented | Provision case folders & sync SharePoint docs | Azure AD / MSAL |
| `REF-K11` | Google Docs/Drive document templates (`google`, `document_template.py`) | `app/core/models/document_template.py`, `app/google/` | Implemented | Generate legal docs from templates | Google Service Account |
| `REF-K12` | Call-centre & SMS workflows (`caller`, Twilio) | `app/caller/{models.py,views.py,messages/sms.py}` | Implemented + tested | Phone intake & automated SMS notifications | Twilio |
| `REF-K13` | Slack alerts & intake webhooks (`slack`, `webhooks`) | `app/slack/services.py`, `app/webhooks/views.py` | Implemented + tested | Team alerts & Webflow/Jotform intake ingestion | Webhook verification |
| `REF-K14` | Office closure workflow (`office`) | `app/office/{models/office_closure.py,closure/service.py}` | Implemented + tested | Switch comms/notices during firm holidays/closures | Twilio + Email + Web |
| `REF-K15` | Team capacity tracking (`capacity`) | `frontend/src/features/capacity/section-capacity.ts` | Implemented + tested | Visualize paralegal/lawyer case capacity | Frontend + API |
| `REF-K16` | Audit log wrapper (`AuditEvent`) | `app/core/models/audit_event.py`, `django-auditlog` | Implemented | Human-readable audit events in case feed | `on_delete=PROTECT` |
| `REF-K17` | Secure file uploads (`Upload`) & S3 storage | `app/core/models/upload.py`, `django-storages` | Implemented | Attach files to submissions/cases | S3 / private storage |
| `REF-K18` | Notifications (`notify`) | `app/notify/` | Implemented + tested | Templated notifications | `django-q2` |
| `REF-K19` | Microsoft SSO (`social_auth.py`) & OpenAPI client codegen | `app/accounts/social_auth.py`, `openapi/openapi.yaml`, `frontend/package.json` | Implemented + CI tested | Enterprise Microsoft SSO & typed frontend API hooks | `social-auth-app-django`, MSAL, RTK Query |

---

## 3. Court Case Management (`Sanjays2402/Court-Case-Management`) — Inventory (11 Entries)

| ID | Feature | Source Evidence | Reference Status | Business Purpose | Security / Dependencies |
| --- | --- | --- | --- | --- | --- |
| `REF-C01` | Session auth (`login`, `signup`, `logout`, bcrypt) | `PHP/{login,signup,logout}.php`, `PHP/config/auth.php` | Implemented *(manual, no automated tests)* | Basic user sign-up and sign-in | `password_hash`, `HttpOnly` cookie |
| `REF-C02` | CSRF protection & PDO prepared statements | `PHP/config/auth.php` (`ccms_csrf_check`), `PHP/config/db.php` | Implemented | Prevent CSRF and SQL injection | Session token, PDO |
| `REF-C03` | Case CRUD + status enum + priority enum | `PHP/{addcase,cases,case_view,case_edit,case_delete}.php`, `schema.sql` | Implemented *(user-scoped only)* | Register, edit, delete, and track cases | Missing RBAC/org isolation |
| `REF-C04` | Multi-filter search, sorting & pagination | `PHP/cases.php` | Implemented | Find cases by keyword, status, priority, sort | MySQL `FULLTEXT` + `LIMIT` |
| `REF-C05` | Case notes timeline | `PHP/case_view.php`, `schema.sql` (`case_notes`) | Implemented | Append timestamped notes per case | Prepared SQL |
| `REF-C06` | Dashboard KPIs & 14-day hearing reminders | `PHP/dashboard.php`, `PHP/api/stats.php` | Implemented | Case counts + upcoming `cases.next_hearing` | Uses `cases.next_hearing` only |
| `REF-C07` | Public contact inquiry persistence (`contact_messages`) | `PHP/contact.php`, `schema.sql` | **Partially implemented (write-only; no admin UI)** | Store public contact form submissions | CSRF check |
| `REF-C08` | Dark/Light mode toggle | `PHP/assets/js/app.js`, `PHP/assets/css/styles.css` | Implemented | UI theme preference | `localStorage` |
| `REF-C09` | Dedicated `hearings` table | `schema.sql` lines 57–67 | **Schema-only (unused in PHP)** | Store chronological hearing history | Not wired to UI |
| `REF-C10` | Password reset (`forgotpass.php`) & Client portal (`clientlogin.php`, `clientcase.php`) | `PHP/forgotpass.php`, `PHP/clientlogin.php`, `PHP/clientcase.php` | **Stub / incomplete (static notice & redirects)** | Password recovery & client access | Not implemented |
| `REF-C11` | Document upload, calendar view, CSV export, email reminders, admin panel, 2FA | `README.md` lines 121–127 | **Planned / roadmap only** | Extended case operations | Not implemented |
