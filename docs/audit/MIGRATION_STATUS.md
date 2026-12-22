# LEXFLOW — Migration status (master audit, round 1)

**Date:** 2026-12-22 · **Method:** `prisma migrate status` only, which reads and changes nothing. Each database URL was checked to name the intended database before use. No connection string is recorded here.

## 1. Databases

| Database | Role | Applied | Pending | Failed |
|---|---|---|---|---|
| `lexflow_db` | Your development database | 2 (`init`, `security_rls_triggers_grants`) | **11** | 0 |
| `lexflow_test` | Vitest (applies migrations itself) | 13 | 0 | 0 |
| `lexflow_preview` | E2E scratch copy | 13 | 0 | 0 |
| `lexflow_shadow` | Prisma diff | — | — | — |

**Schema drift:** `prisma migrate diff --from-migrations … --to-schema-datamodel` reports "No difference detected".

**`lexflow_db` contents** (read-only counts): 2 organizations, 6 clients (2 with a PAN), 6 cases, 0 documents. Synthetic development data.

## 2. The three migrations reported pending on 22 December

They are **still pending on `lexflow_db`**, together with 8 newer ones. They are applied and tested on `lexflow_test` and `lexflow_preview`.

| Migration | What it does | Data risk on `lexflow_db` |
|---|---|---|
| `20261222090000_restrict_rls_bypass` | Limits the RLS bypass to the system role | None: privileges and functions only |
| `20261222090100_client_pan_encryption` | Adds `panCiphertext` and `panLast4`; the separate `backfill-pii.ts` script encrypts existing PAN values | The 2 plaintext PAN values stay plaintext until the backfill runs. The backfill needs `PII_ENCRYPTION_KEY`, and the key must be kept: losing it makes the values unrecoverable |
| `20261222140000_ai_assistant_settings` | AI settings columns on `organizations` (off by default) | None: additive, with defaults |

## 3. All 11 pending on `lexflow_db`

1. `20261222090000_restrict_rls_bypass`
2. `20261222090100_client_pan_encryption`
3. `20261222140000_ai_assistant_settings`
4. `20261222180000_restrict_app_identity_access`
5. `20261222180100_users_tenant_insert_guard`
6. `20261223090000_document_intelligence`
7. `20261223090100_ai_document_text_optin`
8. `20261223090200_document_intelligence_hardening`
9. `20261223090300_intelligence_review_followups`
10. `20261223120000_obligations`
11. `20261223120100_obligations_hardening`

Every migration was reviewed by the `migration-reviewer` agent. Each file's header records its locks, grants and rollback.

## 4. Safe procedure (not run; needs your approval)

Full steps are in [MIGRATION_ASSESSMENT_2026-12.md](../operations/MIGRATION_ASSESSMENT_2026-12.md):

1. Take a `pg_dump` to `~/lexflow-backups`.
2. Restore it into a rehearsal database and apply all 11 migrations there.
3. Run `backfill-pii.ts` there: dry run first, then apply.
4. Verify with the documented queries.
5. Repeat on `lexflow_db`.

## 5. Known history note

`MIG-090200-EDIT`: `20261223090200` was edited after it had been applied to `lexflow_test`. The resulting schema is identical. `lexflow_test` keeps the old checksum, so `prisma migrate dev` against it would warn. `migrate deploy` and `status` are unaffected.

## 6. Not committed

A billing migration (`20261224090000_billing`) was drafted and is **paused in a git stash** for this audit. It has been applied to no database.

*Update 2026-12-23:* the migration is now in the working tree, uncommitted. It adds five enums and six tables (`billing_settings`, `time_entries`, `expenses`, `invoices`, `invoice_lines`, `payments`) with CHECKs, guard triggers, FORCE RLS and grants, plus three permission-catalog rows. Details are in `DATABASE_SCHEMA.md` §2 L. The Vitest setup applies it to `lexflow_test`. It has **not** been applied to `lexflow_db`, which now has 12 pending migrations. `lexflow_preview` was not checked in this update. No `migration-reviewer` result is recorded here. Existing firms get the new permissions only after `backend/scripts/sync-system-roles.ts` runs.
