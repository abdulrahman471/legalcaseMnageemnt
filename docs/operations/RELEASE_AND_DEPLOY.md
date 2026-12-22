# Release and deployment

How LEXFLOW is built into container images, checked, published and run. What is automated today and what still needs a decision are listed separately at the end.

## 1. Pipelines

| Workflow | Trigger | What it does | Blocking checks |
| --- | --- | --- | --- |
| `.github/workflows/ci.yml` | Push to `main`, `develop`, `feat/**`, `feature/**`; PRs to `main`/`develop` | Install from the lockfile, lint, typecheck, API integration tests against a throwaway PostgreSQL 17, frontend build, E2E. A second job runs Trivy (filesystem) and Semgrep | Lint, typecheck, tests, build, E2E, Trivy CRITICAL and secrets |
| `.github/workflows/release.yml` | Push to `main`, `v*` tags, PRs that touch app or image files, manual | Builds the `api`, `migrate` and `web` images, scans each with Trivy, writes a CycloneDX SBOM (kept 90 days as a workflow artifact) and, on `main` and tags only, pushes to GHCR | Trivy CRITICAL (fixable) and secrets in image layers |

The release workflow authenticates to GHCR with the workflow's own `GITHUB_TOKEN` (`packages: write`). No other credential is stored. Image tags:

- `sha-<12-char commit>` for every published build;
- `main` for the latest build of `main`;
- `<version>` for a tag `v<version>`.

HIGH findings are reported but do not block, because the Prisma CLI's config loader carries two known HIGH advisories (SEC-GAP-11). The runtime image no longer contains the Prisma CLI (see §2); the `migrate` image still does.

## 2. Images

| Image | Dockerfile / target | Runs as | Contents |
| --- | --- | --- | --- |
| `lexflow-api` | `infra/docker/api.Dockerfile`, `runtime` | `node` (uid 1000), `tini` as PID 1 | Compiled API, production dependencies installed from the lockfile, generated Prisma client. The Prisma CLI, its engines package and TypeScript are removed. Healthcheck `GET /api/v1/health` |
| `lexflow-migrate` | `infra/docker/api.Dockerfile`, `migrate` | `node` | Build stage with the Prisma CLI; runs `prisma migrate deploy` and exits. Never serves traffic |
| `lexflow-web` | `infra/docker/web.Dockerfile` | `nginx` (uid 101, unprivileged image) | Built SPA without source maps, nginx with security headers and CSP, `/api/` proxied to `API_UPSTREAM`. Healthcheck `/healthz` |

No secret is built into any image. Configuration comes from the environment at run time and is validated at startup (`backend/src/config/env.ts`). For example, production refuses console email, identical JWT secrets and placeholder keys.

## 3. Running a release

1. Prepare `.env.production` from `.env.example`. It is never committed: `.gitignore` covers `.env.*`. Use production values: new JWT secrets, a 32-byte base64 `PII_ENCRYPTION_KEY`, `EMAIL_PROVIDER=resend` or `smtp`, and database URLs for the three least-privilege roles. Keep a separate set per environment.
2. Create the database roles once with `infra/postgres/init/01-roles-and-databases.sh` (managed PostgreSQL), or use the `bundled-db` profile for a single host.
3. Start the stack:

   ```bash
   LEXFLOW_API_IMAGE=ghcr.io/<owner>/<repo>/lexflow-api:sha-<commit> \
   LEXFLOW_MIGRATE_IMAGE=ghcr.io/<owner>/<repo>/lexflow-migrate:sha-<commit> \
   LEXFLOW_WEB_IMAGE=ghcr.io/<owner>/<repo>/lexflow-web:sha-<commit> \
   docker compose -f infra/docker-compose.prod.yml --env-file .env.production up -d
   ```

   `migrate` runs first. `api` starts only if it succeeded, and `web` only once `api` is healthy. The API and web containers have read-only root filesystems, drop all capabilities and set `no-new-privileges`.
4. Put TLS in front (load balancer or reverse proxy). `web` listens on 8080, bound to `127.0.0.1` unless `LEXFLOW_HTTP_BIND` says otherwise.
5. Optional profiles:
   - `malware-scan` starts ClamAV; then set `MALWARE_SCAN=clamav` and `CLAMAV_HOST=clamav`.
   - `bundled-db` starts PostgreSQL 17 and requires `POSTGRES_PASSWORD`, `APP_DB_PASSWORD`, `MIGRATOR_DB_PASSWORD` and `SYSTEM_DB_PASSWORD`.
6. Before every release that contains a migration, take a backup (`docs/operations/BACKUP_AND_RESTORE_RUNBOOK.md`) and record the `_prisma_migrations` state. The `migrate` job does not do this for you.
7. Roll back with care. Migrations are forward-only, and an older API image is **not** always compatible with a newer schema:
   - after `20261222180000_restrict_app_identity_access`, images built before it fail on invitations (the runtime role can no longer write password hashes), and images built before `20261222090100_client_pan_encryption` cannot read encrypted PAN;
   - so roll the application back only to a `sha-` tag built *after* the newest applied migration, or restore the pre-release backup and then start the matching older tags.
   - If `migrate` fails with `P3009`, the database is unchanged for that migration (PostgreSQL runs each migration file as one implicit transaction; none of the current files has its own BEGIN/COMMIT or CONCURRENTLY, and a future one that does must say so): fix the cause and run `prisma migrate resolve --rolled-back <name>` before retrying.

## 4. Verified locally (2026-12-22, Docker 29.10.2)

- All three images build from a clean cache, and the API image is 672 MB after pruning the Prisma CLI (867 MB before).
- The `migrate` image applied all migrations to an empty bundled database, and reported "No pending migrations" against an up-to-date one.
- In the full `docker-compose.prod.yml` stack with `bundled-db`:
  - `api` and `web` reported healthy;
  - `GET /api/v1/health` through the web proxy returned 200 with `database: up`;
  - an unknown login returned 401;
  - the API container could not write to its root filesystem and ran as uid 1000.
- Against the seeded `lexflow_preview` database, through the web proxy: login, cases, hearings, tasks, documents, insights, AI status, audit log and integrations status each returned 200.
  - A draft request without a provider returned 503 `AI_NOT_CONFIGURED`, logged as a warning and not sent to Sentry.

The GitHub workflows themselves have not run yet, because nothing has been pushed. Their first run is the real test.

## 5. Not automated yet (needs a decision)

- **Deployment target.** No cloud account, cluster or host has been chosen, so the workflow stops after publishing images. Once a target is chosen, add a `deploy` job gated by a GitHub Environment with required reviewers. It should use short-lived OIDC credentials, not stored keys. Order: run `migrate`, roll out `api`, then `web`, then smoke-test `/api/v1/health`.
- **Image signing and provenance** (for example cosign keyless signing with GitHub OIDC).
- **Staging environment** with its own credentials and synthetic data.
- **Making HIGH vulnerabilities blocking** once SEC-GAP-11 is resolved upstream.
