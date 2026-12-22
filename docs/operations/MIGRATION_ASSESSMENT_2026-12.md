# Migration Assessment — pending migrations as of 2026-12-22

> **Nothing in this document has been run against `lexflow_db`.** The only command run against it was the read-only `prisma migrate status` below. Applying any migration, and the PAN backfill, needs the owner's explicit approval, a fresh backup and a tested restore.

## 1. Where each database stands (checked 2026-12-22)

| Database | Applied | Pending | How checked |
|---|---|---|---|
| `lexflow_db` (developer's own) | 2 of 11 (`184607_init`, `184700_security_rls_triggers_grants`) | **9** (all below) | `prisma migrate status` (read-only, re-run after `090300` was written) |
| `lexflow_test` (Vitest) | 11 of 11 | 0 | applied by the Vitest global setup; `migrate status` "up to date"; `migrate diff` DB→schema: no difference |
| `lexflow_preview` (E2E scratch) | 11 of 11 | 0 | `090000`–`090300` applied by `prisma migrate deploy` on 2026-12-22 (scratch database); `migrate diff` DB→schema: no difference. This is the clean-apply check of the final files. |
| `lexflow_shadow` | rebuilt by Prisma | — | — |
| staging / production | not inspected | all that are not applied there | — |

Schema check: `prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma` reports **no difference**, so the migrations produce exactly the schema the code is generated from.

## 2. Pending migrations, in the order they apply

| # | Migration | What it does | Data changed | Locks | Reversible | Reviewed |
|---|---|---|---|---|---|---|
| 1 | `20261222090000_restrict_rls_bypass` | The RLS bypass flag is honoured only for `lexflow_system` and the migrating owner, no longer for the runtime role | none | replaces one function | yes (restore previous function body) | earlier session (red-team, tenant review) |
| 2 | `20261222090100_client_pan_encryption` | Adds `panCiphertext`, `panLast4` to `clients`; CHECK that a row never holds both plaintext and ciphertext. Keeps legacy `pan` for the backfill | none by itself | ACCESS EXCLUSIVE on `clients` while the two CHECKs validate (a scan of `clients`); **no `lock_timeout`** in this file, so set `PGOPTIONS='-c lock_timeout=5s'` for the deploy | yes, until the backfill clears plaintext (§4) | earlier session |
| 3 | `20261222140000_ai_assistant_settings` | Firm opt-in columns for the AI assistant (default off) | none | brief ACCESS EXCLUSIVE on `organizations` | yes (drop columns) | earlier session |
| 4 | `20261222180000_restrict_app_identity_access` | Runtime role loses access to sessions, tokens and password hashes; column-level grants on `users` | none | grant changes, one policy | yes (re-grant) | earlier session (tenant review) |
| 5 | `20261222180100_users_tenant_insert_guard` | Trigger refusing account-state columns on user rows inserted without the bypass; re-creates one policy | none | brief lock on `users` (every sign-in reads it; `lock_timeout` set) | yes (drop trigger) | earlier session |
| 6 | `20261223090000_document_intelligence` | Tables `document_extractions`, `document_chunks`, `ai_outputs` with RLS; unique index on `document_versions(organizationId, id)` | none | SHARE on `document_versions` while the index builds; SHARE ROW EXCLUSIVE on referenced tables for the FKs | yes (drop tables, enums, index) | migration-reviewer: no P1, findings fixed by #8 |
| 7 | `20261223090100_ai_document_text_optin` | `organizations.aiDocumentTextEnabled` (default false) | none | brief ACCESS EXCLUSIVE on `organizations` | yes | migration-reviewer: no P1 |
| 8 | `20261223090200_document_intelligence_hardening` | Consistency FKs, queue index usable under RLS, write-once `ai_outputs` (UPDATE), CHECKs, explicit least-privilege grants | marks finished extraction rows not pending (none exist before #6) | **ACCESS EXCLUSIVE** on `document_versions`, `document_extractions`, `document_chunks`, `ai_outputs`, taken up front in application order (no deadlock) and held to commit: document reads and uploads wait for its duration; `lock_timeout = 2s` | yes, by a forward migration (header) | migration-reviewer: no P1; its P3s fixed here and in #9 |
| 9 | `20261223090300_intelligence_review_followups` | Index for fair claiming; write-once also on INSERT; CHECK that a DRAFT carries no review fields; `lexflow_system` read-only on text and answers | none | SHARE on `document_extractions` (index build), brief ACCESS EXCLUSIVE on `ai_outputs` (CHECK) | yes, by a forward migration (header) | written from the second review; covered by `intelligence.test.ts` |

All nine are additive: no column is dropped or retyped, and no existing row is rewritten by SQL. The one data transformation, PAN encryption, is a separate application script (§4) because the key is in the application environment, not the database.

Prerequisites already in place on the local cluster: roles `lexflow_app`, `lexflow_system`, `lexflow_migrator` (created by `infra/postgres/init`). On another server, check they exist before #1: without `lexflow_system`, identity flows fail after #1 and #4.

## 3. Rehearsal on an isolated copy (prepared, not run)

Run on a **copy** first, never on `lexflow_db` directly. Git Bash, repository root. Use the development credentials from `.env`; do not paste them into shared logs.

```bash
# 0. Backup of the real database (read-only for lexflow_db). Keep this file; it is also the rollback.
#    Outside the repository: a dump inside it would not be git-ignored and could be committed.
mkdir -p "$HOME/lexflow-backups"
docker exec lexflow-postgres pg_dump -U lexflow -Fc lexflow_db > "$HOME/lexflow-backups/lexflow_db-2026-12-22-pre-migration.dump"
docker exec -i lexflow-postgres pg_restore --list < "$HOME/lexflow-backups/lexflow_db-2026-12-22-pre-migration.dump" | head   # the dump is readable

# 1. Restore it into a throw-away database, with the same ownership model as the init script.
docker exec lexflow-postgres psql -X -v ON_ERROR_STOP=1 -U lexflow -d postgres -c "CREATE DATABASE lexflow_rehearsal OWNER lexflow"
docker exec -i lexflow-postgres pg_restore -U lexflow -d lexflow_rehearsal --no-owner --role=lexflow_migrator < "$HOME/lexflow-backups/lexflow_db-2026-12-22-pre-migration.dump"
docker exec lexflow-postgres psql -X -v ON_ERROR_STOP=1 -U lexflow -d lexflow_rehearsal \
  -c "REVOKE ALL ON DATABASE lexflow_rehearsal FROM PUBLIC" \
  -c "GRANT CONNECT, CREATE ON DATABASE lexflow_rehearsal TO lexflow_migrator" \
  -c "GRANT CONNECT ON DATABASE lexflow_rehearsal TO lexflow_app, lexflow_system"

# 2. Point this shell only at the copy (shell values override ../.env for Prisma and Node).
cd backend
export DIRECT_DATABASE_URL="postgresql://lexflow_migrator:<migrator password>@localhost:5432/lexflow_rehearsal?schema=public"
export DATABASE_URL="postgresql://lexflow_app:<app password>@localhost:5432/lexflow_rehearsal?schema=public"
export SYSTEM_DATABASE_URL="postgresql://lexflow_system:<system password>@localhost:5432/lexflow_rehearsal?schema=public"
pnpm prisma migrate status            # STOP unless it names database "lexflow_rehearsal" and lists 9 pending

# 3. Apply and verify.
pnpm prisma migrate deploy && pnpm prisma migrate status
pnpm prisma migrate diff --from-url "$DIRECT_DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --exit-code   # exit 0

# 4. PAN: dry run (counts only), then apply on the COPY, then dry run again (expect 0 plaintext).
pnpm pii:backfill
pnpm pii:backfill --apply --key-id="$PII_ENCRYPTION_KEY_ID"
pnpm pii:backfill

# 5. Smoke test the API against the copy: start it with the three URLs above, sign in, open a client
#    (PAN shows masked), upload a TXT, check the Intelligence tab reads it.

# 6. Clean up the copy (confirm the name first).
docker exec lexflow-postgres psql -X -U lexflow -d postgres -c "DROP DATABASE lexflow_rehearsal"
```

Record in `docs/audit/LEXFLOW_TEST_EVIDENCE.md`: dump size and time, `migrate status` output, backfill counts (never values), and the smoke-test result.

## 4. PAN backfill — why it needs separate approval

`pii:backfill --apply` encrypts each plaintext `clients.pan` into `panCiphertext` and **clears the plaintext** in the same conditional update, after decrypting the new ciphertext and comparing it with the original. After that, the PAN can be read only with `PII_ENCRYPTION_KEY`. Losing the key loses every PAN.

Before `--apply` on any real database:

1. a verified backup taken immediately before (§3 step 0) and a restore tested from it (§3 step 1);
2. the key and key id stored outside the database and its backups (password manager or secret store), with a second person able to retrieve it;
3. a dry run showing the expected count;
4. the owner's explicit approval.

The legacy `pan` column stays until every environment is backfilled and verified; dropping it is a later, separate migration.

## 5. Applying to `lexflow_db` (only after approval)

```bash
docker exec lexflow-postgres pg_dump -U lexflow -Fc lexflow_db > "$HOME/lexflow-backups/lexflow_db-<date>-pre-migration.dump"
cd backend && pnpm prisma migrate status    # names lexflow_db, 9 pending
pnpm db:deploy && pnpm prisma migrate status
pnpm pii:backfill                            # dry run: read the count
# only with separate approval: pnpm pii:backfill --apply --key-id=<PII_ENCRYPTION_KEY_ID>
```

Rollback: stop the API; `pg_restore --clean --if-exists -d lexflow_db` from the pre-migration dump; check out the code from before the migrations. Note that rolling back after the PAN backfill restores the plaintext PAN values from the dump.

Documents uploaded before #6 have no extraction job. After deploying, they are read only when someone asks for a re-read from the Intelligence tab; a bulk back-fill script is not written yet.

## 6. Production notes

- Deploy with the `--target migrate` image (`infra/docker/api.Dockerfile`) as a one-off job before the new API version starts.
- Pin the database `TimeZone` to UTC: the queue compares database `now()` with timestamps written by the application.
- Expect brief write waits on `clients`, `organizations`, `users` and `document_versions`; schedule outside court hours. Each migration with `lock_timeout` fails fast rather than queueing; re-run `migrate deploy` after a lock-timeout failure (applied migrations are skipped).
