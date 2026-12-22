# LEXFLOW — Master project status (programme reconciliation)

**Date:** 2026-12-22 · **Branch:** `feat/release-1-mvp` · **Code:** `b4024ff` (the commits after it change docs only).
**Goal:** LEXFLOW 1.0, a dependable and secure platform that real advocates can use every day on confidential matters.

## 1. Where the programme actually stands

Rule 5 of the programme: a stage is complete only when its gate is met, with evidence.

| Stage | Gate | Status | Evidence / what is missing |
|---|---|---|---|
| 1 Repository audit | Verified inventory | **Complete** | [MASTER_IMPLEMENTATION_MATRIX.md](MASTER_IMPLEMENTATION_MATRIX.md) (227 rows) and [audit/MASTER_AUDIT_REPORT.md](audit/MASTER_AUDIT_REPORT.md). Tests run on `b4024ff`: backend 270 passed / 6 skipped, E2E 16/16 |
| 2 P0 blocker remediation | P0 resolved or formally blocked | **Current stage: blocked on your approval** | SEC-DEP-01 (dependency fix prepared, §3) and DB-DEV-01 (`lexflow_db` 11 migrations + PAN backfill). Both are changes you must authorise. BAK-01 waits on a hosting choice. CI-01: confirm a green Actions run |
| 3 Security & privacy | Security verification | Not started as a stage | Many controls are already verified ([audit/SECURITY_FINDINGS.md](audit/SECURITY_FINDINGS.md)); open: MFA, shared rate-limit store, secret scanning in CI, threat model update |
| 4 Core legal workflows | End-to-end core flows | Partial (in progress) | 2026-12-23, uncommitted: **billing backend built and tested** (time, expenses, GST invoices, payments, statement, summary, CSV; `billing.test.ts` 18, `billing-access.test.ts` 5) and the **conflict-of-interest search built and tested** (`conflicts.test.ts` 9). Their web UI is in progress, with no E2E yet. Still missing: deadlines, retention, import, portal, onboarding |
| 5 Database integrity | Migration and data verification | Partial; checked continuously | No drift; composite tenant FKs and CHECKs; `lexflow_db` behind |
| 6 Comprehensive QA | Test evidence | Partial | No frontend unit, load, concurrency-at-scale, cross-browser or accessibility tests |
| 7 UI/UX | Usability and accessibility | Not started | — |
| 8 AI intelligence | AI quality validation | Partial | Grounding and approval verified; no evaluation set; no live provider |
| 9 Premium / enterprise | Feature acceptance | Not started | — |
| 10 DevOps | Deployment readiness | Partial | Docker images and CI exist; no staging, monitoring or automated backups |
| 11 Pilot | Professional acceptance | Not started | Needs real users |
| 12 Commercial launch | Release approval | Not started | — |
| 13 Operations | Maintenance cycle | Not started | — |

**First unfinished stage: Stage 2.** By the programme's rules nothing from Stages 3–13 is started until Stage 2's blockers are resolved, or you formally accept them as blocked.

## 2. Requirement counts (denominator 227)

Updated 2026-12-23: rows 14, 105, 106, 107 and 110 moved from *Not implemented* to *Partially implemented* (backend built and tested, UI in progress). See the matrix header.

| Status | Count |
|---|---|
| Implemented and verified | 14 |
| Implemented, unverified | 9 |
| Partially implemented | 60 |
| Implemented but broken | 1 (CI audit step) |
| Not implemented | 123 |
| Blocked (external) | 14 |
| Not currently justified | 6 |

## 3. Stage 2 work prepared, waiting for approval

**SEC-DEP-01: dependency fix (not installed).** Add to the `overrides` in `pnpm-workspace.yaml`:

```yaml
overrides:
  effect: 3.22.6         # fixes GHSA-7589-6fvf-x4pw (ReDoS); published 2026-12-02, older than the 7-day rule
  deepmerge-ts: 8.0.2    # fixes the recursion advisory; published 2026-08-21
```

- **Risk:** `deepmerge-ts` 8 is a major version used inside `@prisma/config` 6.19.3. The override must be followed by `prisma generate`, `migrate status`, the full backend suite and an `api.Dockerfile --target migrate` build. If Prisma breaks, the alternative is a Prisma 7 upgrade, which is a larger, separately reviewed change.
- **Licences:** both packages are MIT.

**DB-DEV-01: `lexflow_db` rehearsal (not run).**
1. `pg_dump` `lexflow_db` to `~/lexflow-backups`.
2. Restore into a new `lexflow_rehearsal`.
3. Apply the 11 migrations there.
4. Run `backfill-pii.ts` there: dry run, then apply.
5. Verify the 2 PAN values decrypt to their originals and no plaintext remains.
6. Only after that, a separate approval to repeat on `lexflow_db`.

Procedure: [operations/MIGRATION_ASSESSMENT_2026-12.md](operations/MIGRATION_ASSESSMENT_2026-12.md).

## 4. Authoritative documents (one copy each)

Rule 6 names 13 documents. Where an equivalent already exists it stays authoritative and is **not** duplicated.

| Required document | Authoritative file |
|---|---|
| MASTER_PRODUCT_ROADMAP | [roadmap/ENTERPRISE_FEATURE_MATRIX.md](roadmap/ENTERPRISE_FEATURE_MATRIX.md) (1–50) and [roadmap/EXTENDED_CAPABILITIES_51_110.md](roadmap/EXTENDED_CAPABILITIES_51_110.md), reconciled into the 227-row matrix |
| MASTER_IMPLEMENTATION_MATRIX | [MASTER_IMPLEMENTATION_MATRIX.md](MASTER_IMPLEMENTATION_MATRIX.md) |
| MASTER_PROJECT_STATUS | this file |
| ARCHITECTURE_AND_SYSTEM_DESIGN | [ARCHITECTURE.md](ARCHITECTURE.md), [architecture/](architecture/) |
| DATABASE_AND_MIGRATION_STATUS | [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md), [audit/MIGRATION_STATUS.md](audit/MIGRATION_STATUS.md) |
| SECURITY_AND_PRIVACY_ASSESSMENT | [audit/SECURITY_FINDINGS.md](audit/SECURITY_FINDINGS.md), [SECURITY_ARCHITECTURE.md](SECURITY_ARCHITECTURE.md), [THREAT_MODEL.md](THREAT_MODEL.md), [DATA_PRIVACY.md](DATA_PRIVACY.md) |
| AI_QUALITY_AND_GOVERNANCE | [security/AI_ASSISTANT.md](security/AI_ASSISTANT.md), [architecture/DOCUMENT_INTELLIGENCE.md](architecture/DOCUMENT_INTELLIGENCE.md) |
| TESTING_AND_QUALITY_REPORT | [audit/TEST_EXECUTION_REPORT.md](audit/TEST_EXECUTION_REPORT.md), history in [audit/LEXFLOW_TEST_EVIDENCE.md](audit/LEXFLOW_TEST_EVIDENCE.md) |
| PRODUCTION_READINESS_CHECKLIST | [audit/LEXFLOW_RELEASE_READINESS.md](audit/LEXFLOW_RELEASE_READINESS.md) |
| DEPLOYMENT_AND_DISASTER_RECOVERY | [operations/RELEASE_AND_DEPLOY.md](operations/RELEASE_AND_DEPLOY.md), [operations/BACKUP_AND_RESTORE_RUNBOOK.md](operations/BACKUP_AND_RESTORE_RUNBOOK.md) |
| COMMERCIAL_LAUNCH_PLAN | Not written: Stage 12 has not started |
| KNOWN_ISSUES_AND_TECHNICAL_DEBT | [audit/LEXFLOW_REMAINING_GAPS.md](audit/LEXFLOW_REMAINING_GAPS.md), [audit/CRITICAL_BLOCKERS.md](audit/CRITICAL_BLOCKERS.md) |
| RELEASE_HISTORY | [RELEASE_HISTORY.md](RELEASE_HISTORY.md) |

## 5. Work held back

*Superseded 2026-12-23:* the billing work resumed in Stage 4 and is now in the working tree, uncommitted. That covers migration `20261224090000_billing`, the `time` and `billing` modules, `packages/shared/src/billing.ts` and the tests. The Vitest setup applies the migration to `lexflow_test`; it has not been applied to `lexflow_db`. `git stash list` still shows `stash@{0}` "WIP billing" (the 2026-12-22 snapshot).
