@AGENTS.md

# Working notes for Claude Code

Project memory for coding sessions. The rules in AGENTS.md come first; this file adds the facts a new session needs.

## Commands (repository root, pnpm 11, Node 24)

- `pnpm db:up`: local PostgreSQL 17 (container `lexflow-postgres`, 127.0.0.1:5432, roles from `infra/postgres/init`).
- `pnpm dev:api` / `pnpm dev:web`: API on :4000 (`/api/v1`), web on :5173.
- `pnpm typecheck`, `pnpm lint`, `pnpm --filter @lexflow/backend test` (Vitest, applies migrations to `lexflow_test` itself), `pnpm --filter @lexflow/frontend build`, `pnpm test:e2e` (Playwright; on Windows set `PW_CHANNEL=msedge`).
- `pnpm --filter @lexflow/backend openapi`: regenerate `docs/api/openapi.json` after route changes.
- Images: `docker build -f infra/docker/api.Dockerfile .` (add `--target migrate` for the migration job) and `infra/docker/web.Dockerfile`. A production-style stack is in `infra/docker-compose.prod.yml`.

## Databases

- `lexflow_db` is the developer's own database. Do not migrate, seed, reset or backfill it without asking.
- `lexflow_preview` is a scratch copy for UI checks and E2E, `lexflow_test` belongs to Vitest, and `lexflow_shadow` is the Prisma shadow database.
- Runtime connects as `lexflow_app` (RLS enforced), migrations as `lexflow_migrator`, and cross-tenant system jobs as `lexflow_system`. Never use the `lexflow` admin login in application code.
- Prisma refuses `migrate reset` from an AI agent; do not bypass that consent check.

## Code facts that are easy to get wrong

- Backend modules use six files (routes, controller, service, repository, validation, types). Wrap tenant work in `withTenant(orgId, scope => ...)` and never keep that transaction open across a network call such as the AI provider.
- Access helpers: `casesService.assertCaseAccess`, `caseAccessWhere(auth)`, `taskAccessWhere(auth)`, `documentAccessWhere(auth)`, `can(auth, perm)`.
- The audit sanitizer drops metadata keys that look secret (`token`, `secret`, `key` and similar). Name counters like `usageInput`, not `inputTokens`.
- `RouteHandler<Body, Query, Params>` needs all three type arguments when a query schema is used.
- Prisma `generate` on Windows fails while the API process holds the engine DLL: stop the dev API first.
- `pnpm-workspace.yaml` enforces a 7-day minimum release age. Install from the lockfile (`--frozen-lockfile`); never use `pnpm deploy --legacy`, which re-resolves versions.

## Review agents (`.claude/agents/`)

Use `tenant-isolation-reviewer` after backend changes, `migration-reviewer` for `backend/prisma`, `ai-safety-reviewer` for the matter assistant, `integration-reviewer` for providers and configuration, `docs-sync-checker` after API or schema changes, `test-writer` for new tests, and `release-readiness-checker` before asking to merge.

## Boundaries

Only synthetic data. Do not commit, push, switch branches or run destructive git or database commands without the developer's explicit approval. Report test results exactly as they were run.
