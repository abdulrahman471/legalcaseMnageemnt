# LEXFLOW — Next execution plan (after master audit round 1)

**Target:** LEXFLOW 1.0, a secure, tested product a real firm can pilot. No new P2–P4 features until the P0 and P1 items below are done or formally blocked.

## Round 2: P0 remediation (can start now)

| # | Task | Needs approval? | Done when |
|---|---|---|---|
| 1 | SEC-DEP-01: prepare a pnpm override (or Prisma upgrade) for `effect` ≥3.22.1 and `deepmerge-ts` ≥8; check the release-age rule; show the diff | **Yes**, before install | `pnpm audit --prod --audit-level high` exits 0; full suite green |
| 2 | DB-DEV-01 rehearsal: back up `lexflow_db`, restore into a new `lexflow_rehearsal`, apply the 11 migrations and the PAN backfill there, and run the verification queries | **Yes**, for the dump and the rehearsal database | Rehearsal log recorded; `lexflow_db` itself still untouched |
| 3 | DB-DEV-01 apply on `lexflow_db` | **Yes**, separately | `migrate status` up to date; 0 plaintext PAN |
| 4 | CI-01: confirm a green GitHub Actions run | You check the Actions tab | Run link recorded |

## Round 3: security hardening (no external accounts needed)

MFA (TOTP), a shared rate-limit store design, a secret-scanning step in CI (tool approval), re-verify document hashes on download, a CNR partial unique index, and an updated threat model.

## Round 4: core workflows for 1.0, in this order

1. **Billing**: resume the stashed work (`git stash list`, "WIP billing"). It needs a migration review and tenant review, tests, and E2E. *Update 2026-12-23:* resumed. The backend and its tests (`billing`, `billing-access`) are in the working tree, uncommitted. Still needed: the web UI (in progress), E2E, and migration and tenant reviews.
2. Conflict-of-interest check at intake. *Update 2026-12-23:* the search (`POST /conflicts/check`, `conflicts.test.ts`) is built, uncommitted. The UI is in progress; the intake link and stored decisions are still open.
3. Limitation deadlines and court holidays.
4. Retention and legal hold.
5. CSV import.
6. Onboarding wizard.
7. Client portal with approved updates.
8. Hearing participant UI (HEAR-PART).
9. Linked matters.

## Rounds 5–6: database and test completion

Load test, frontend unit tests, cross-browser and mobile E2E, a restore drill on a real-size copy.

## How each round reports

Files changed, migrations, commands with exact results, review-agent findings, updated rows in [MASTER_IMPLEMENTATION_MATRIX.md](../MASTER_IMPLEMENTATION_MATRIX.md), then commit and push.
