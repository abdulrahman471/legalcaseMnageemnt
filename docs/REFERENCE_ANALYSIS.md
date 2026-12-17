# Repository Forensic Analysis — LEXFLOW

**Audit Date**: 2026-12-17  
**Inspection Method**: All three repositories were cloned (`git clone --depth 1`) into a separate temporary scratch directory outside the LEXFLOW codebase and inspected recursively across models, routes, controllers, services, migrations, tests, Docker, CI/CD, and frontend components.

---

## 1. Repository Verification Metadata

| Attribute | Repository 1: JuridicAI | Repository 2: AnikaLegal Clerk | Repository 3: Court Case Management |
| --- | --- | --- | --- |
| **Original URL** | `https://github.com/gabrielmaialva33/juridicai.git` | `https://github.com/AnikaLegal/clerk.git` | `https://github.com/Sanjays2402/Court-Case-Management.git` |
| **Clone Status** | Success (`exit 0`) | Success (`exit 0`) | Success (`exit 0`) |
| **Default / Checked-Out Branch** | `main` (`refs/remotes/origin/main`) | `develop` (`refs/remotes/origin/develop`) | `master` (`refs/remotes/origin/master`) |
| **Latest Commit Hash** | `7cf7a8a2e5e4cb7b053fb00978cfe7691c5d2b46` (2026-07-02) | `c16cdbb5acc1783cc0f02b6fd9e84c04169aa827` (2026-12-16) | `0580405c89816cf1988a9e76ff72e96421412bd2` (2026-10-23) |
| **License (Verified)** | Root `LICENSE` = **MIT**; `package.json` = `MIT`; README badge = `UNLICENSED` (ambiguity noted) | **No `LICENSE` file in root** -> **Reference-only** (do not copy code) | Root `LICENSE` = **MIT** |
| **Backend Framework** | AdonisJS 7.3 (`@adonisjs/core`, Lucid ORM, Bouncer, VineJS, Argon2) | Django 5.2 + DRF + Wagtail 7.4 (Python `>=3.12,<3.13`) | PHP 7.4+ (PDO + native PHP sessions) |
| **Frontend Framework** | React 19 + Inertia (`@inertiajs/react`) + Radix UI + Tailwind v4 + TanStack Query/Table + `@dnd-kit` | React 18 + Mantine 8 + Redux Toolkit (OpenAPI codegen) + Vite 7 + legacy Django/HTMX templates | Bootstrap 5.3 + Bootstrap Icons + vanilla JS (`PHP/assets/js/app.js`) |
| **Database & Migrations** | PostgreSQL / TimescaleDB (`56` migration files `0000`–`9999`) | PostgreSQL (`psycopg2-binary`, per-app Django migrations) | MySQL 5.7+ / MariaDB (`schema.sql` with `5` tables, no migration runner) |
| **Background Workers** | Redis + BullMQ (`bin/worker.ts`, `start/jobs.ts`, `adonisjs-scheduler`) | `django-q2` (`app/scripts/worker`) | None |
| **Automated Tests** | `76` spec files (`@japa/runner` unit + functional + browser) | `84` test files (`pytest-django` + `vitest` + `django-contract-tester`) | `0` automated tests |
| **Docker & CI/CD** | `Dockerfile`, `docker-compose.yml`, `docker-compose.beta.yml`; **no `.github/workflows/`** | `docker/` (ci, local, prod, staging compose + Dockerfiles), OpenTofu (`infra/tofu/`), **4 GitHub workflows** (`test.yml`, `staging.yml`, `deploy.yml`, `backup.yml`) | **None** |

---

## 2. Deep Source-Code Findings (Beyond READMEs)

### Repository 1 — JuridicAI (`gabrielmaialva33/juridicai`)
- **Backend Modules (`app/modules/`)**: `admin`, `auth`, `client_errors`, `dashboard`, `debtors`, `exports`, `healthcheck`, `integrations`, `legal_publications`, `maintenance`, `market`, `operations`, `permission`, `pii`, `precatorios`, `reference`, `siop`, `tenant`.
- **Hidden / Undocumented Capabilities Found in Source**:
  - `app/shared/helpers/with_tenant_rls.ts` & `database/migrations/0065_create_pii_rls_and_audit_rules.ts`: PostgreSQL Row-Level Security (`RLS`) + dedicated `pii` schema + `pii_reveal_function` + `inertia/components/pii/reveal-dialog.tsx`.
  - `app/modules/client_errors/`: Frontend error telemetry ingestion into DB.
  - `app/modules/admin/` & `app/modules/maintenance/`: Worker heartbeats (`worker_heartbeats`), job run tracking (`radar_job_runs`), retry/recovery handlers, beta readiness drills.
  - `app/shared/services/feature_flag_service.ts` & `permission_cache_service.ts`: Feature flags and Redis-backed permission caching.
  - `database/migrations/0082_create_retention_tables.ts` & `0087_bootstrap_retention_policies_table.ts`: Data retention policy tracking.
  - `app/modules/exports/`: Async BullMQ export jobs (`export_jobs`) with ExcelJS.
- **Architectural Limitation for LEXFLOW**: Domain logic is heavily coupled to Brazilian *precatório* trading (SIOP, CNJ DataJud, DJEN, BCB market rates), and uses AdonisJS + Inertia rather than decoupled REST API + React SPA.

### Repository 2 — AnikaLegal Clerk (`AnikaLegal/clerk`)
- **Backend Modules (`app/`)**: `accounts`, `admin`, `blacklist`, `caller`, `case`, `clerk`, `core`, `emails`, `google`, `intake`, `microsoft`, `notify`, `office`, `scripts`, `slack`, `utils`, `web`, `webhooks`.
- **Hidden / Undocumented Capabilities Found in Source**:
  - `app/core/models/issue_date.py` & `frontend/src/features/date/`: Critical dates & hearing dates (`FILING_DEADLINE`, `HEARING_LISTED`, `LIMITATION`, `IN_PERSON`/`VIRTUAL`, `hearing_location`, `is_reviewed`).
  - `frontend/src/features/capacity/`: Team/section capacity calculations (`section-capacity.ts`).
  - `frontend/src/features/invite/` & `app/accounts/`: User invitation flow and Microsoft OAuth (`social_auth.py`).
  - `app/core/models/document_template.py` & `app/google/`: Document templates + Google Drive/Docs service account integration (`GOOGLE_SERVICE_ACCOUNT_EMAIL`).
  - `app/notify/`: Notification templates & service (undocumented in README).
  - `app/office/closure/` & `app/office/models/office_closure.py`: Automated office closure notices across email/call/web.
  - `env/*.env`: OpenSSL-encrypted environment files committed safely; `openapi/openapi.yaml` -> `@rtk-query/codegen-openapi` typed frontend hooks.
- **Architectural Limitation for LEXFLOW**: Single-organization legal aid charity system (`tenancy.py` models residential rental leases, **not** multi-tenant SaaS); Django/Wagtail/HTMX + React hybrid stack; **no root `LICENSE` file**.

### Repository 3 — Court Case Management (`Sanjays2402/Court-Case-Management`)
- **Source Files (`PHP/`)**: `addcase.php`, `cases.php`, `case_view.php`, `case_edit.php`, `case_delete.php`, `dashboard.php`, `contact.php`, `login.php`, `signup.php`, `logout.php`, `forgotpass.php`, `clientlogin.php`, `clientcase.php`, `api/stats.php`, `config/{auth,db,env}.php`, `includes/`.
- **Verified Discrepancies & Incomplete Workflows Found in Source**:
  - **Unused `hearings` Table**: `schema.sql` lines 57–67 define a `hearings` table (`hearing_on`, `outcome`, `notes`), **but zero PHP files query or insert into `hearings`**—the UI only uses `cases.next_hearing`.
  - **Placeholder `forgotpass.php`**: Lines 12–16 display static text stating email password reset is not wired up.
  - **Legacy Redirect Shims**: `PHP/clientlogin.php` and `PHP/clientcase.php` merely redirect to `login.php`/`cases.php`—no client portal exists.
  - **Missing `.env.example`**: Referenced in `README.md` line 78 and `PHP/config/env.php`, but absent from repository root.
  - **Unimplemented Roadmap Items**: Document uploads, admin user management, calendar view, CSV exports, email hearing reminders, and 2FA are explicitly `[ ]` unchecked in `README.md`.
  - **Security Limitation**: Single-user scoping (`WHERE user_id = ?`) with no organization isolation, no RBAC permission checks in `case_view.php` beyond `user_id`, and no audit log.

---

## 3. Coverage Summary

| Repository | Inspection Scope & Coverage | Verification Notes |
| --- | --- | --- |
| **JuridicAI** | **Substantial (Architecture, Migrations, Modules, Inertia Pages, Tests)** | Inspected all `app/modules/`, `database/migrations/` (56 files), `start/`, `config/`, `inertia/`, `package.json`, `LICENSE`, `tests/` (76 specs). Domain-specific Brazilian tribunal parsers not copied. |
| **AnikaLegal Clerk** | **Substantial (Apps, Core Models, Settings, Frontend Features, Tests, CI)** | Inspected all `app/` sub-apps, `core/models/`, `clerk/urls.py`, `clerk/settings/*.py`, `pyproject.toml`, `frontend/package.json`, `frontend/src/features/`, `.github/workflows/`. Treated as reference-only due to missing license. |
| **Court Case Management** | **Complete (100% of files)** | Small repository: inspected `README.md`, `LICENSE`, `schema.sql`, and all `PHP/` source files directly. |
