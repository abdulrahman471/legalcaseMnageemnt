# LEXFLOW release readiness (Release 1 + matter intelligence, 2026-12-22)

> The definitive measurement is [LEXFLOW_PROJECT_COMPLETION_REPORT.md](LEXFLOW_PROJECT_COMPLETION_REPORT.md). This checklist is kept in step with it.

**Verdict: ready for an internal pilot on synthetic data after the approvals in §3. Not ready for real client data or production.** Evidence: `LEXFLOW_TEST_EVIDENCE.md`. Open findings: `LEXFLOW_REMAINING_GAPS.md`.

## 1. Checklist

| # | Item | Status | Evidence / blocker |
|---|---|---|---|
| 1 | Backend tests pass | VERIFIED_COMPLETE | 260 passed, 6 skipped (live S3), exit 0 |
| 2 | Lint and typecheck clean | VERIFIED_COMPLETE | 0 errors; both `tsc` exit 0 |
| 3 | Frontend production build | VERIFIED_COMPLETE | exit 0 |
| 4 | Browser E2E of core journeys | VERIFIED_COMPLETE (Edge, desktop) | 15/15 incl. matter intelligence; mobile and other browsers not run |
| 5 | Tenant isolation (API + RLS) | VERIFIED_COMPLETE | tenant-isolation, database-security (every `organizationId` table forced RLS) |
| 6 | Role and permission enforcement | VERIFIED_COMPLETE for Release 1 roles | rbac, privilege-escalation; policy decisions PERM-D1/D2 await confirmation |
| 7 | Authentication hardening | PARTIALLY_IMPLEMENTED | Lockout, rate limits, rotation, email verification with grace period (AUTH-10 fixed); no MFA (AUTH-12) |
| 8 | PAN protection | VERIFIED_COMPLETE on test/preview | AES-256-GCM, masked by default, reveal audited; **`lexflow_db` not yet backfilled** |
| 9 | Migrations safe and reviewed | VERIFIED_COMPLETE on `lexflow_test`, `lexflow_preview` | Reviewed by migration-reviewer; 9 migrations pending on `lexflow_db` (approval; see `operations/MIGRATION_ASSESSMENT_2026-12.md`) |
| 10 | Backup and restore | VERIFIED_COMPLETE (local drill, earlier) | Runbook; pre-migrate backup step now documented |
| 11 | AI assistant safety | IMPLEMENTED_UNVERIFIED with a real model | Off by default; fake-provider tests only; no API key configured |
| 12 | Docs in sync | VERIFIED_COMPLETE for changed areas | OpenAPI regenerated, schema/roles/AI/ops docs updated; older docs listed in gaps §E |
| 13 | CI/CD | IMPLEMENTED_UNVERIFIED | Workflows exist, never run on GitHub |
| 14a | Document intelligence (TXT/DOCX) | VERIFIED_COMPLETE | `extraction`, `intelligence` suites, `intelligence.spec.ts`; PDF/OCR BLOCKED (dependency approval) |
| 14b | Docker images | VERIFIED_COMPLETE (build) | api, migrate, web exit 0; extraction child smoke-tested in the image |
| 14 | Production deployment | BLOCKED | No target chosen; needs your decision and credentials |

## 2. Must fix before real client data

MFA (AUTH-12), retention/legal hold (RET-04/05/06), CASE-CLIENT and TASK-ARCH bugs, INT-PLAIN decision, a real AI provider review if the assistant is enabled, and running CI once. TEAM-08, AUTH-10, RBAC-09 and DOC-TX are fixed (gaps register §A).

## 3. Approvals needed from you

See [LEXFLOW_PROJECT_COMPLETION_REPORT.md §10](LEXFLOW_PROJECT_COMPLETION_REPORT.md). Commit and push are approved by you for each verified step (2026-12-22).
