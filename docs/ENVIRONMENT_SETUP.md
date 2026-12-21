# Environment Variables & Local Development Setup — LEXFLOW

See [API_CREDENTIAL_REGISTER.md](API_CREDENTIAL_REGISTER.md) for external provider documentation, rate limits, and failure handling.

---

## 1. Local Toolchain & Workspace Strategy

- **Supported Node.js**: `Node.js >= 24` (verified locally: `v24.11.1`).
- **Package manager**: `pnpm` workspaces (`pnpm 11.1.1`) managing `frontend/` (`@lexflow/frontend`), `backend/` (`@lexflow/backend`) and `packages/shared` (`@lexflow/shared`). Exact resolved versions are pinned by `pnpm-lock.yaml`; CI installs with `--frozen-lockfile`.
- **Containers**: Docker via [infra/docker-compose.yml](../infra/docker-compose.yml) (`psql` and `redis-server` are not required on the host).

---

## 2. Setup & Commands (verified)

1. **Environment file**: copy `.env.example` → `.env` (git-ignored; never commit it). Generate JWT secrets with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.
2. **Start PostgreSQL 17** (only service needed in Release 1):
   - `docker compose -p lexflow --env-file .env -f infra/docker-compose.yml up -d`
   - Optional: `--profile release-2` (Redis), `--profile optional-tools` (Mailpit, MinIO).
   - Ports bind to `127.0.0.1` only. Data lives in the named volume `lexflow_lexflow_pg_data` and survives container re-creation.
   - The health check is `pg_isready` (10 s interval, 20 s start period); restart policy `unless-stopped`.
3. **Database roles** — created on first start by [infra/postgres/init/01-roles-and-databases.sh](../infra/postgres/init/01-roles-and-databases.sh) (see §3). The script is idempotent; to (re)apply it to an existing volume without touching data:
   - `docker exec lexflow-postgres sh /docker-entrypoint-initdb.d/01-roles-and-databases.sh` (in Git Bash prefix with `MSYS_NO_PATHCONV=1`).
4. **Install, migrate, seed**:
   - `pnpm install`
   - `pnpm --filter @lexflow/backend db:generate`
   - `pnpm --filter @lexflow/backend db:deploy` (applies committed migrations as `lexflow_migrator`)
   - `pnpm --filter @lexflow/backend db:seed` (reference catalog + two fictional demo firms; refuses to run in production) or `db:seed:catalog` (catalog only)
   - Authoring a new migration: `pnpm --filter @lexflow/backend db:migrate` (uses `SHADOW_DATABASE_URL`).
5. **Run dev servers**:
   - Backend: `pnpm --filter @lexflow/backend dev` → `http://localhost:4000/api/v1/health` (returns `database: "up"` after a real `SELECT 1` through the runtime role)
   - Frontend: `pnpm --filter @lexflow/frontend dev` → `http://localhost:5173` (proxies `/api` to port 4000)
6. **Quality gates**: `pnpm lint` · `pnpm -r typecheck` · `pnpm --filter @lexflow/backend test` · `pnpm --filter @lexflow/frontend test:e2e`
7. **Private document storage**: `STORAGE_PROVIDER=local`, `STORAGE_LOCAL_DIR=./uploads` (git-ignored, never served statically).

---

## 3. PostgreSQL Role Architecture

| Role | Attributes | Owns | Used by |
| --- | --- | --- | --- |
| `lexflow` (`POSTGRES_USER`) | SUPERUSER (image bootstrap) | the databases `lexflow_db`, `lexflow_test` | DBA / bootstrap script only — never the API, migrations or seeds |
| `lexflow_migrator` | LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS | `public` schema and every object in it; database `lexflow_shadow` | `DIRECT_DATABASE_URL` (Prisma migrate, seeds), `SHADOW_DATABASE_URL` |
| `lexflow_app` | LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS | nothing | `DATABASE_URL` (the API at runtime) |

- `lexflow_app` holds only the DML GRANTs applied by the migrations: no access to `_prisma_migrations`, read-only on `permissions`/`court_types`, no UPDATE/DELETE on `audit_logs`, `document_access_logs`, `case_events`.
- All 26 tenant tables have `FORCE ROW LEVEL SECURITY`, so the schema owner `lexflow_migrator` is bound by the tenant policies too. Seeds therefore set the transaction-local `app.rls_bypass` explicitly.
- `PUBLIC` has no CONNECT/TEMP on the LEXFLOW databases, and no CREATE on schema `public`.
- **Residual risk (documented):** `app.rls_bypass` is a custom setting that any session can set. RLS protects against application query bugs (a forgotten `organizationId` filter), not against an attacker who can execute arbitrary SQL as `lexflow_app`. The API only sets it inside `withSystem` (identity flows), and parameterized Prisma queries are the SQL-injection control.
- **Test isolation:** the test runner reads `TEST_DATABASE_URL` / `TEST_DIRECT_DATABASE_URL` and refuses to start unless **both** point at a database whose name contains `test`.

---

## 4. Environment Variable Summary

| Variable | Req / Opt | Feature | Local default |
| --- | --- | --- | --- |
| `NODE_ENV`, `APP_PORT`, `APP_URL`, `API_URL`, `TRUST_PROXY` | **Required** | Express, CORS/Origin checks | `development`, `4000`, `http://localhost:5173` |
| `POSTGRES_USER/PASSWORD/DB/PORT`, `MIGRATOR_DB_USER/PASSWORD`, `APP_DB_USER/PASSWORD` | **Required** (Docker) | Role bootstrap | see `.env.example` (development values only) |
| `DATABASE_URL` | **Required** | Runtime connection (`lexflow_app`) | `lexflow_db` |
| `DIRECT_DATABASE_URL`, `SHADOW_DATABASE_URL` | **Required** for migrate/seed | Migration connection (`lexflow_migrator`) | `lexflow_db`, `lexflow_shadow` |
| `TEST_DATABASE_URL`, `TEST_DIRECT_DATABASE_URL` | **Required** for tests | Isolated test database | `lexflow_test` |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `ARGON2_*` | **Required** | Token signing, password hashing | random 96-hex strings |
| `STORAGE_PROVIDER`, `STORAGE_LOCAL_DIR`, `MAX_UPLOAD_MB` | **Required** | Private document vault | `local`, `./uploads`, `25` |
| `EMAIL_PROVIDER`, `EMAIL_*` | Optional | Invitations, verification, reset | `console` |
| `VITE_API_BASE_URL`, `VITE_API_PROXY_TARGET` | Optional | Frontend API base / dev proxy | `/api/v1`, `http://localhost:4000` |
| `REDIS_URL` | Not used in R1 | BullMQ (Release 2) | `redis://localhost:6379` |
| `OBJECT_STORAGE_*`, `MICROSOFT_*`, `SLACK_*`, `TWILIO_*`, `PAYMENT_*`, `SENTRY_DSN` | Not used in R1 | Future integrations | empty |

---

## 5. Development Troubleshooting

- **Port 5432 conflict**: set `POSTGRES_PORT` in `.env` and update the port in every `*_DATABASE_URL`.
- **`permission denied` during `migrate`**: check `DIRECT_DATABASE_URL` uses `lexflow_migrator`, then re-apply the init script (step 3) to restore ownership.
- **`migrate dev` asks for CREATEDB**: `SHADOW_DATABASE_URL` is missing.
- **Prisma client out of sync**: re-run `db:generate` after editing `schema.prisma`.
- **CORS / 403 Origin errors**: `APP_URL` must match the exact browser origin (`http://localhost:5173`).
