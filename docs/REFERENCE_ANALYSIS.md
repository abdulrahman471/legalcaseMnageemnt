# Reference Repository Analysis — LEXFLOW

**Inspection Method**: All three repositories were shallow-cloned (`git clone --depth 1`) into a temporary scratch workspace outside the LEXFLOW repository and inspected directly on disk.

---

## 1. Repository Comparison Summary

| Dimension | JuridicAI | AnikaLegal Clerk | Court Case Management |
| --- | --- | --- | --- |
| **Repository** | `gabrielmaialva33/juridicai` | `AnikaLegal/clerk` | `Sanjays2402/Court-Case-Management` |
| **License (Verified)** | `LICENSE` file = **MIT** (`package.json` = `MIT`; README badge says `UNLICENSED` — verify author intent before copying code) | **No `LICENSE` file** in repo root (**Reference-only**, do not copy code) | `LICENSE` file = **MIT** |
| **Backend Stack** | AdonisJS 7.3 + TypeScript + Lucid ORM + Bouncer + VineJS | Django 5.2 + DRF + Wagtail 7.4 (Python 3.12) | PHP 7.4+ (PDO, native sessions) |
| **Frontend Stack** | React 19 + Inertia + Radix UI + TanStack Query/Table + Tailwind v4 + dnd-kit | React 18 + Mantine 8 + Redux Toolkit (OpenAPI codegen) + Vite 7 | Bootstrap 5.3 + vanilla JS |
| **Database** | PostgreSQL / TimescaleDB (`56` migration files `0000`–`9999`) | PostgreSQL (`psycopg2-binary`, Django migrations) | MySQL 5.7+ / MariaDB (`5` tables in `schema.sql`) |
| **Background Jobs** | Redis + BullMQ (`bin/worker.ts`, `radar_job_runs`, `worker_heartbeats`) | `django-q2` | None |
| **Multi-Tenancy** | **Yes** (`tenants`, `tenant_memberships`, tenant-scoped queries) | **No** (single legal centre; `tenancy.py` models residential rental properties, not SaaS tenants) | **No** (single user scoping `WHERE user_id = ?`) |
| **RBAC** | `roles`, `permissions`, `role_permissions`, `user_roles` + Bouncer | Django groups/permissions + object-level `check_permission()` | Enum role (`client`, `advocate`, `admin`) |
| **PII & Audit** | Dedicated `pii` PostgreSQL schema + RLS + `pii_reveal_function` + `pii_access_logs` + `audit_logs` + `security_audit_logs` | `django-auditlog` + `audit_event.py` + `django-fernet-encrypted-fields` | None (basic `password_hash`, CSRF, PDO prepared statements) |

---

## 2. Verified Features & Gaps by Repository

### A. JuridicAI (`gabrielmaialva33/juridicai`)
- **Verified Implemented**:
  - Multi-tenant data model (`tenants`, `tenant_memberships`) and normalized RBAC (`roles`, `permissions`, `role_permissions`, `user_roles`).
  - PII protection schema (`pii.*`), row-level security rules (`0065_create_pii_rls_and_audit_rules.ts`), controlled reveal logging (`pii_access_logs`).
  - Dual audit logging (`audit_logs`, `security_audit_logs`) and retention policies (`retention_tables`).
  - BullMQ + Redis worker infrastructure (`worker_heartbeats`, `radar_job_runs`), export jobs (`export_jobs`), client error capture (`client_errors`).
  - Source provenance (`source_datasets`, `source_records`, `asset_field_evidences`), Kanban (`@dnd-kit`), and operational desk UI.
- **Domain Mismatch**: Built specifically for Brazilian *precatórios* (SIOP, CNJ DataJud, DJEN, BCB market rates), not general Indian law firm practice management.

### B. AnikaLegal Clerk (`AnikaLegal/clerk`)
- **Verified Implemented**:
  - Modular Django apps: `accounts`, `blacklist`, `caller`, `case`, `core`, `emails`, `google`, `intake`, `microsoft`, `notify`, `office`, `slack`, `web`, `webhooks`.
  - Core models verified in `app/core/models/`: `client.py`, `person.py`, `issue.py` (cases with topic/stage/outcome), `issue_date.py` (critical dates), `issue_event.py`, `issue_note.py`, `service.py`, `submission.py`, `upload.py`, `document_template.py`, `audit_event.py`.
  - External integrations: SendGrid/emails (`emails`), Microsoft Graph + SharePoint (`microsoft`), Twilio (`caller`), Slack (`slack`), Webflow/Jotform webhooks (`webhooks`), office closure workflows (`office/closure`).
  - OpenAPI schema (`openapi/openapi.yaml`) and automated TypeScript client codegen for React frontend.
- **Licensing Constraint**: No license file in root; treat strictly as **architectural & workflow reference only**.

### C. Court Case Management (`Sanjays2402/Court-Case-Management`)
- **Verified Implemented**:
  - 5-table MySQL schema (`users`, `cases`, `hearings`, `case_notes`, `contact_messages`).
  - Auth (`login.php`, `signup.php`, `logout.php`) using `password_hash`/`password_verify`, CSRF tokens, `HttpOnly`+`SameSite=Lax` cookies, PDO prepared statements.
  - Case CRUD (`addcase.php`, `cases.php`, `case_view.php`, `case_edit.php`, `case_delete.php`) with status workflow (`open`, `in_progress`, `adjourned`, `closed`, `dismissed`, `won`, `lost`) and priority (`low`, `medium`, `high`, `urgent`).
  - Search, status filter, multi-column sort, pagination, 14-day hearing reminders on `dashboard.php`, JSON stats endpoint (`PHP/api/stats.php`), `contact.php`, and dark mode (`assets/js/app.js`).
- **Verified Incomplete / Discrepancies**:
  - README mentions `.env.example`, which is **absent** from the repo root.
  - README explicitly lists as **unimplemented Roadmap items**: email password reset, document upload, admin user/contact panel, calendar view, CSV exports, email hearing reminders, and 2FA.

---

## 3. Feature Attribution Mapping for LEXFLOW

| LEXFLOW Capability | Originating Reference(s) | Adaptation for LEXFLOW (React + Express + PostgreSQL/Prisma) |
| --- | --- | --- |
| Multi-tenant `Organization` + RBAC (`roles`, `permissions`) | JuridicAI | Prisma relational tables + Express tenant/RBAC middleware |
| Immutable `AuditLog` + PII protection & retention | JuridicAI + Clerk (`audit_event`) | Service-layer audit emitter + masked/restricted PII fields |
| Background jobs, retries, export jobs | JuridicAI (`BullMQ` + `Redis`) | Redis + BullMQ workers (Phase 10+) |
| Modular intake, blacklist, email/webhook/integration adapters | AnikaLegal Clerk | Optional Express adapters under `integrations/` & `webhooks/` (Phase 10) |
| Office/firm settings & branding | AnikaLegal Clerk (`office`) + JuridicAI (`tenants`) | `Organization` settings & branches (Phase 6/10) |
| Case lifecycle, priorities, notes, hearings, search/filter/pagination | Court Case Management | Normalized Prisma entities (`Case`, `Hearing`, `CaseNote`, `CaseEvent`) |
| Dashboard metrics, dark mode, CSV/PDF exports | Court Case Management + JuridicAI | Real PostgreSQL aggregate queries + Tailwind dark mode + export jobs |
