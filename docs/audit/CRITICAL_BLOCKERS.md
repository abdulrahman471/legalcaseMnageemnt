# LEXFLOW — Critical blockers (master audit, round 1)

**Date:** 2026-12-22 · **Code:** commit `b4024ff`.

A blocker is something that stops LEXFLOW 1.0 (a real firm onboarding, running confidential matters, hearings and billing every day). Each row has evidence from this audit.

## P0: fix or secure what exists

| ID | Blocker | Evidence | Who can unblock | Next action |
|---|---|---|---|---|
| SEC-DEP-01 | CI fails its dependency audit: 2 high advisories in the Prisma CLI chain | `pnpm audit --prod` today; `ci.yml` step `pnpm audit --audit-level high` | **You**: approve a dependency override or upgrade (release-age rule applies) | Prepare the exact override and show the diff for approval |
| CI-01 | CI has never been seen green on GitHub (`gh` is not signed in on this machine) | `.github/workflows/ci.yml`; `gh run list` needs login | **You**: check the Actions tab or sign in `gh` | Re-check after SEC-DEP-01 |
| DB-DEV-01 | `lexflow_db` is 11 migrations behind; 2 PAN values are plaintext there | [MIGRATION_STATUS.md](MIGRATION_STATUS.md) | **You**: approve backup → rehearse → apply → backfill | Run the rehearsal on a restored copy first (not on `lexflow_db`) |
| BAK-01 | No automated backups for any real deployment | `BACKUP_AND_RESTORE_RUNBOOK.md` (manual only) | Needs a hosting choice | Decide the hosting target |

Not a blocker any more: the obligations hardening review is complete (no P0–P2; its P3 is fixed in `b4024ff`).

## P1: essential workflows a firm needs for 1.0

| ID | Missing | Matrix rows |
|---|---|---|
| FIN-01 | Billing: time, expenses, GST invoices, payments, balances. *Update 2026-12-23:* backend built and tested (uncommitted); web UI in progress; retainers (109) not built | 105, 106, 107, 109, 110 |
| AUTH-12 | MFA | 130 |
| CONF-01 | Conflict-of-interest check at intake. *Update 2026-12-23:* `POST /conflicts/check` search built and tested (uncommitted); no intake module or stored decision; UI in progress | 14 |
| DEAD-01 | Limitation deadlines and court holiday calendar | 8 |
| RET-01 | Retention and legal hold | 56, 142 |
| IMP-01 | CSV import of existing clients and matters | 162 |
| PORTAL-01 | Client portal and approved client updates | 93, 103 |
| ORG-02 | Onboarding wizard | 198 |
| OCR-01 | PDF and scanned documents (blocked on dependency approval) | 45 |

## Decisions only you can make

1. The `lexflow_db` migration and PAN backfill (DB-DEV-01).
2. The dependency override for SEC-DEP-01, and the PDF/OCR packages.
3. The AI provider key and its terms.
4. PERM-D1/D2 (who may hand out advocate roles), INT-PLAIN (plaintext extracted text) and CLI-SCOPE (firm-wide client list).
5. The hosting target (backups, monitoring, data residency).
