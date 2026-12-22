# LEXFLOW — Security findings (master audit, round 1)

**Date:** 2026-12-22 · **Code:** commit `b4024ff`, clean tree · **Method:** reading the code, automated tests run today, `pnpm audit`, a secret pattern scan, and earlier independent reviews by the project's review agents.

**Not done:** no penetration test has been performed, and none is claimed. Every finding below is either backed by a test or command run today, or marked as from code reading.

The full defect history stays in [LEXFLOW_REMAINING_GAPS.md](LEXFLOW_REMAINING_GAPS.md). This file lists what is **open now**, ordered by priority.

## 1. Verified controls (tests run today: 270 passed, 6 skipped)

| Control | Evidence |
|---|---|
| Tenant isolation | RLS `ENABLE` + `FORCE` with `tenant_isolation` on every tenant table, composite `(organizationId, id)` FKs, separate `lexflow_app` / `lexflow_system` / `lexflow_migrator` roles. Tests: `tenant-isolation.test.ts`, `database-security.test.ts`, `matter-access.test.ts`, `isolation.spec.ts` |
| Authentication and sessions | Password hashing, lockout, refresh rotation with reuse detection, revocation, email verification, reset. Tests: `auth.test.ts`, `account-lifecycle.test.ts` |
| Authorisation (RBAC and grant-subset) | `rbac.test.ts`, `privilege-escalation.test.ts`, `role-sync.test.ts` |
| PAN encryption | AES-256-GCM, masked responses, audited reveal; key held outside the database. Test: `pii-encryption.test.ts` |
| Request hygiene | Zod `.strict()` bodies (mass assignment rejected), uniform errors, rate limits. Tests: `api-hygiene.test.ts`, `validation-regressions.test.ts`, `security-hardening.test.ts` |
| File handling | Signature and MIME checks, optional ClamAV, text extraction in an isolated child process. Tests: `malware-scan.test.ts`, `extraction.test.ts` |
| Logs and monitoring | Secret and PII scrubbing. Test: `monitoring-scrub.test.ts` |
| AI | Only documents the caller may open are used; injection nonce; human approval with a write-once trigger. Tests: `intelligence.test.ts`, `ai-assistant.test.ts`, `ai-text-safety.test.ts` |
| Transactions | No network call inside a tenant transaction. Test: `transaction-guard.test.ts` |

## 2. Open findings

| ID | Priority | Finding | Evidence | Fix / owner |
|---|---|---|---|---|
| SEC-DEP-01 | **P0** | `pnpm audit --prod` reports **2 high** advisories: `effect` ≤3.22.0 (ReDoS, GHSA-7589-6fvf-x4pw) and `deepmerge-ts` <8.0.0 (stack exhaustion). Both come in through `prisma` → `@prisma/config`, i.e. the Prisma CLI used for migrations, not request handling. The CI step `pnpm audit --audit-level high` therefore fails. | Command run today | A pnpm `overrides` entry, or a Prisma upgrade once a fixed version is old enough. Either one is a dependency change that **needs your approval** (AGENTS.md rule 12) and must pass the 7-day release-age rule |
| DB-DEV-01 | **P0 (your database)** | `lexflow_db` has **11 pending migrations**, including `restrict_rls_bypass`, `client_pan_encryption` and `ai_assistant_settings`. Until they are applied, the RLS-bypass restriction and identity-table hardening are absent there, and its **2 client PAN values are stored in plain text**. | `prisma migrate status` (read-only) and a read-only count, today | Backup → rehearse on a copy → apply → PAN backfill, per `docs/operations/MIGRATION_ASSESSMENT_2026-12.md`. **Needs your approval** |
| AUTH-12 | P1 | No MFA | Schema and auth routes | Build TOTP before any real client data |
| RL-MEM | P1 | Rate-limit counters live in process memory; with more than one API instance each has its own counters | `middleware/security.ts` | Shared store (Redis) before scaling out |
| SEC-SCAN-01 | P1 | No secret scanner runs in CI. Today's pattern scan found no keys, and no `.env` is tracked | `git grep` today; `git ls-files` | Add a secret-scanning step (new tool, so needs approval) |
| INT-PLAIN | P2 | Extracted document text and AI answers are stored as plain text (protected by RLS, like the files themselves) | Schema | Owner decision |
| CLI-SCOPE | P2 | Every holder of `clients:read` can list all firm clients | `clients.repository.ts` | Product decision |
| DOC-HASH | P2 | SHA-256 stored at upload, never re-verified | `documents.service.ts` | Verify on download |
| CNR-UNIQ | P2 | No database uniqueness on CNR (warning only) | Schema | Partial unique index after a data check |
| AUD-05 | P2 | Identity events without a firm are not viewable in the app | Inventory | Platform-admin view |
| INT-STALE-RACE, INT-SPLIT, DOC-ORPHAN, CE-TRUNC, DEF-PRIV | P3 | See the gap register | — | — |
| THREAT-01 | P2 | `docs/THREAT_MODEL.md` predates document intelligence and obligations | File dates | Update in round 3 |

## 3. Needs an external party

- Independent penetration test.
- Review of the AI provider's terms and data-processing contract.
- DPDP Act 2023 legal review.
