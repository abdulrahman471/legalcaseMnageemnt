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
| `lexflow_app` | LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS | nothing | `DATABASE_URL` (the API at runtime). Setting `app.rls_bypass` has **no effect** for this role |
| `lexflow_system` | LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS, same DML grants as `lexflow_app` | nothing | `SYSTEM_DATABASE_URL` (the API's identity flows: login, refresh, invite acceptance, session checks). The only runtime login for which `app.rls_bypass` works (migration `20261222090000_restrict_rls_bypass`). Name is fixed; password from `SYSTEM_DB_PASSWORD` |

- `lexflow_app` holds only the DML GRANTs applied by the migrations: no access to `_prisma_migrations`, read-only on `permissions`/`court_types`, no UPDATE/DELETE on `audit_logs`, `document_access_logs`, `case_events`.
- All 26 tenant tables have `FORCE ROW LEVEL SECURITY`, so the schema owner `lexflow_migrator` is bound by the tenant policies too. Seeds therefore set the transaction-local `app.rls_bypass` explicitly.
- `PUBLIC` has no CONNECT/TEMP on the LEXFLOW databases, and no CREATE on schema `public`.
- **Residual risk (documented):** `app.rls_bypass` is a custom setting that any session can set. RLS protects against application query bugs (a forgotten `organizationId` filter), not against an attacker who can execute arbitrary SQL as `lexflow_app`. The API only sets it inside `withSystem` (identity flows), and parameterized Prisma queries are the SQL-injection control.
- **Test isolation:** the test runner reads `TEST_DATABASE_URL` / `TEST_DIRECT_DATABASE_URL` / `TEST_SYSTEM_DATABASE_URL` and refuses to start unless **all three** point at a database whose name contains `test`.

---

## 4. Environment Variable Summary

| Variable | Req / Opt | Feature | Local default |
| --- | --- | --- | --- |
| `NODE_ENV`, `APP_PORT`, `APP_URL`, `API_URL`, `TRUST_PROXY` | **Required** | Express, CORS/Origin checks | `development`, `4000`, `http://localhost:5173` |
| `POSTGRES_USER/PASSWORD/DB/PORT`, `MIGRATOR_DB_USER/PASSWORD`, `APP_DB_USER/PASSWORD` | **Required** (Docker) | Role bootstrap | see `.env.example` (development values only) |
| `DATABASE_URL` | **Required** | Runtime connection (`lexflow_app`) | `lexflow_db` |
| `DIRECT_DATABASE_URL`, `SHADOW_DATABASE_URL` | **Required** for migrate/seed | Migration connection (`lexflow_migrator`) | `lexflow_db`, `lexflow_shadow` |
| `SYSTEM_DATABASE_URL` | **Required** | Identity-flow connection (`lexflow_system`); must differ from `DATABASE_URL` | `lexflow_db` |
| `TEST_DATABASE_URL`, `TEST_DIRECT_DATABASE_URL`, `TEST_SYSTEM_DATABASE_URL` | **Required** for tests | Isolated test database | `lexflow_test` |
| `PII_ENCRYPTION_KEY`, `PII_ENCRYPTION_KEY_ID`, `PII_ENCRYPTION_PREVIOUS_KEYS` | **Required** (key) | Encrypts client PAN at rest (32 random bytes, base64). Keep it out of database backups; losing it makes stored PAN unrecoverable | — |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `ARGON2_*` | **Required** | Token signing, password hashing | random 96-hex strings |
| `STORAGE_PROVIDER`, `STORAGE_LOCAL_DIR`, `MAX_UPLOAD_MB` | **Required** | Private document vault (`local` or `s3`) | `local`, `./uploads`, `25` |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE`, `S3_SERVER_SIDE_ENCRYPTION` | Required when `STORAGE_PROVIDER=s3` (endpoint/path-style/SSE optional) | Cloudflare R2 / AWS S3 / MinIO bucket | empty (local storage) |
| `MALWARE_SCAN`, `CLAMAV_HOST`, `CLAMAV_PORT`, `CLAMAV_TIMEOUT_MS`, `MALWARE_SCAN_FAIL_CLOSED` | Optional (`CLAMAV_HOST` required when `MALWARE_SCAN=clamav`) | ClamAV scan of every upload and new version | `off`, —, `3310`, `30000`, `true` |
| `EMAIL_PROVIDER`, `EMAIL_FROM`, `EMAIL_*` | Optional in dev; `console`/`memory` refused in production | Invitations, verification, reset | `console` |
| `RESEND_API_KEY` | Required when `EMAIL_PROVIDER=resend` (with a non-`.local` `EMAIL_FROM`) | Resend over SMTP | empty |
| `SENTRY_DSN`, `SENTRY_ENVIRONMENT`, `SENTRY_TRACES_SAMPLE_RATE` | Optional (warning in production if unset) | API error monitoring | empty, `NODE_ENV`, `0` |
| `VITE_API_BASE_URL`, `VITE_API_PROXY_TARGET` | Optional | Frontend API base / dev proxy | `/api/v1`, `http://localhost:4000` |
| `VITE_SENTRY_DSN`, `VITE_SENTRY_ENVIRONMENT` | Optional | Browser error monitoring. The DSN is public by Sentry's design; **no other secret may be a `VITE_*` variable** (all are shipped to browsers) | empty, Vite mode |
| `EXTRACTION_WORKER_ENABLED`, `EXTRACTION_POLL_MS`, `EXTRACTION_TIMEOUT_MS`, `EXTRACTION_MEMORY_MB`, `EXTRACTION_MAX_PAGES` | Optional | Document text extraction (`docs/architecture/DOCUMENT_INTELLIGENCE.md`). The worker runs inside the API unless disabled; production can run `node dist/worker.js` (dev: `pnpm --filter @lexflow/backend worker`) and set `EXTRACTION_WORKER_ENABLED=false` on the API | `true`, `5000`, `120000`, `512`, `1000` |
| `EMAIL_VERIFICATION_ENFORCED_FROM` | Optional | ISO date from which the email-verification grace period is counted for accounts created earlier, so switching enforcement on does not lock out existing members at once | empty (count from account creation) |
| `AI_PROVIDER`, `ANTHROPIC_API_KEY`, `AI_MODEL`, `AI_TIMEOUT_MS` | Optional | Matter assistant and document Q&A. Off unless set **and** the firm owner opts in | `off` |
| `REDIS_URL` | Not used in R1 | BullMQ (Release 2) | `redis://localhost:6379` |
| `OBJECT_STORAGE_ACCESS_KEY`, `OBJECT_STORAGE_SECRET_KEY` | Docker only | Root credentials of the local MinIO container (`optional-tools` profile) | `lexflowminio` / `lexflowminio123` |
| Razorpay, WhatsApp, OpenAI, eCourts provider, Google Maps, Microsoft, Slack, Twilio | **Not implemented** | Listed commented-out in `.env.example` under "Planned — NOT implemented"; no code reads them | — |

Startup validation: when a provider is selected, its required variables must be present or the API refuses to start with a message naming them (values are never printed). Empty values (`KEY=`) count as unset. At startup the API logs one line per integration (`enabled`, `provider`, missing variable names) plus any production warnings. Administrators (`org:manage`) can see live status at `GET /api/v1/organizations/current/integrations` (no hosts, buckets, keys or DSNs are returned).

### 4.2 Enabling the integrations

Nothing below is needed for local development or tests. Use separate credentials for development, staging and production, restrict every key to the minimum scope, and rotate a key immediately if it may have leaked.

**Resend (transactional email)** — verify a sending domain in Resend, create an API key with *sending access* only, then:
`EMAIL_PROVIDER=resend`, `RESEND_API_KEY=<key>`, `EMAIL_FROM=LEXFLOW <noreply@your-verified-domain>`. The API connects to `smtp.resend.com:465` (implicit TLS) as user `resend`. For local SMTP testing use Mailpit instead: `EMAIL_PROVIDER=smtp`, `EMAIL_HOST=localhost`, `EMAIL_PORT=1025`.

**Cloudflare R2 / S3-compatible storage** — create a private bucket and a token limited to object read/write/delete on that bucket, then:
`STORAGE_PROVIDER=s3`, `S3_ENDPOINT=https://<ACCOUNT_ID>.r2.cloudflarestorage.com`, `S3_REGION=auto`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`; leave `S3_FORCE_PATH_STYLE=false` and `S3_SERVER_SIDE_ENCRYPTION` empty for R2 (R2 encrypts at rest). AWS: leave `S3_ENDPOINT` empty, set the bucket region, optionally `S3_SERVER_SIDE_ENCRYPTION=AES256`. Files already stored under `local` are **not** moved automatically; copy them to the bucket (same keys) before switching an environment that has documents.

**Local MinIO for S3 testing** — the `minio/minio` image named in `infra/docker-compose.yml` is no longer pullable from Docker Hub (checked 2026-12-22). A throw-away alternative that works:
```bash
docker run -d --name lexflow-minio-test --user 0:0 -p 127.0.0.1:9000:9000 \
  -e MINIO_ROOT_USER=lexflowminio -e MINIO_ROOT_PASSWORD=lexflowminio123 \
  cgr.dev/chainguard/minio:latest server /data
cd backend && TEST_S3_ENDPOINT=http://127.0.0.1:9000 TEST_S3_ACCESS_KEY_ID=lexflowminio \
  TEST_S3_SECRET_ACCESS_KEY=lexflowminio123 npx vitest run test/storage-s3.test.ts
docker stop lexflow-minio-test && docker rm lexflow-minio-test
```
`storage-s3.test.ts` is skipped unless `TEST_S3_ENDPOINT` is set; it creates the bucket `lexflow-test-documents` if missing and deletes the objects it wrote.

**ClamAV (malware scanning)** — run clamd (e.g. the official `clamav/clamav` image) on a private network only, keep signatures current (freshclam), and set its `StreamMaxLength` to at least `MAX_UPLOAD_MB`. Then `MALWARE_SCAN=clamav`, `CLAMAV_HOST=<private host>`, `CLAMAV_PORT=3310`. Keep `MALWARE_SCAN_FAIL_CLOSED=true` so uploads are refused (503) while the scanner is down; `false` accepts unscanned uploads and logs a warning.

**Sentry** — create separate Node and React projects (and DSNs) per environment. API: `SENTRY_DSN`, optionally `SENTRY_ENVIRONMENT` and `SENTRY_TRACES_SAMPLE_RATE` (keep `0` unless tracing is approved). Web: `VITE_SENTRY_DSN` (and `VITE_SENTRY_ENVIRONMENT`) in `frontend/.env` or the build environment — Vite reads `VITE_*` from the `frontend/` directory. Only 5xx API errors are reported, after scrubbing (see `docs/security/SECURITY_AND_PRIVACY_REQUIREMENTS.md` C-23).

---

### 4.1 One-time upgrade of an existing local database (2026-12-22 security changes)

A database created before 2026-12-22 needs these steps once. They are additive and keep all data:

1. Add `SYSTEM_DB_PASSWORD`, `SYSTEM_DATABASE_URL`, `TEST_SYSTEM_DATABASE_URL`, `PII_ENCRYPTION_KEY` and `PII_ENCRYPTION_KEY_ID` to `.env` (see `.env.example`).
2. Create the `lexflow_system` role: re-run the init script (§2 step 3).
3. Back up first: `docker exec lexflow-postgres pg_dump -U lexflow -Fc lexflow_db > lexflow_db-before-2026-12-22.dump`.
4. `pnpm --filter @lexflow/backend db:deploy` applies, in order: `restrict_rls_bypass`, `client_pan_encryption`, `ai_assistant_settings`, `restrict_app_identity_access` (revokes the runtime role's access to password hashes, sessions and tokens) and `users_tenant_insert_guard`. `pnpm --filter @lexflow/backend exec prisma migrate status` should then report 7 applied migrations.
5. `pnpm --filter @lexflow/backend pii:backfill` is a dry run that shows how many PAN values are still plaintext. Then run `pii:backfill --apply --key-id=<PII_ENCRYPTION_KEY_ID>` with `SYSTEM_DATABASE_URL` set: it refuses to run under a role that cannot bypass row-level security, instead of silently encrypting nothing.
6. Tests: `pnpm --filter @lexflow/backend test` (the test DB is migrated automatically). For E2E, run `pnpm test:e2e`; add `PW_CHANNEL=msedge` to use an installed Edge instead of the Playwright Chromium download.

### 4.3 Document intelligence migrations (2026-12-23)

Four additive migrations follow the 2026-12-22 set: `20261223090000_document_intelligence` (extraction jobs, text chunks, stored AI answers, all with row-level security), `20261223090100_ai_document_text_optin` (one boolean on `organizations`), `20261223090200_document_intelligence_hardening` (consistency keys, queue index, write-once AI answers, CHECKs, grants) and `20261223090300_intelligence_review_followups` (fair-claim index, write-once on insert, narrower system-role grants). They create no data and change no existing column. Documents uploaded before them have no extraction job: after deploying, ask for a re-read per document from the Intelligence tab (a bulk back-fill script is not provided yet). The full assessment and isolated-database commands are in `docs/operations/MIGRATION_ASSESSMENT_2026-12.md`.

## 5. Development Troubleshooting

- **API fails at start with a `lexflow_system` authentication or permission error**: steps 1–3 of §4.1 are missing.
- **`permission denied for table users` from the API after upgrading**: the database has `restrict_app_identity_access` but not `users_tenant_insert_guard`; run `db:deploy` again.
- **`P3009` (a failed migration blocks `db:deploy`)**: read the error in `_prisma_migrations.logs`, fix the cause, then `prisma migrate resolve --rolled-back <name>` (PostgreSQL runs each migration file as one implicit transaction, so a failed one leaves nothing behind unless the file has its own BEGIN/COMMIT or CONCURRENTLY), or restore the backup from step 3. Never edit an applied migration file.

- **Port 5432 conflict**: set `POSTGRES_PORT` in `.env` and update the port in every `*_DATABASE_URL`.
- **`permission denied` during `migrate`**: check `DIRECT_DATABASE_URL` uses `lexflow_migrator`, then re-apply the init script (step 3) to restore ownership.
- **`migrate dev` asks for CREATEDB**: `SHADOW_DATABASE_URL` is missing.
- **Prisma client out of sync**: re-run `db:generate` after editing `schema.prisma`.
- **CORS / 403 Origin errors**: `APP_URL` must match the exact browser origin (`http://localhost:5173`).
