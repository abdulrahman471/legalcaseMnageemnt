# LEXFLOW final execution report: security hardening and gap closure (2026-12-22)

> **Superseded for current status** by [LEXFLOW_PROJECT_COMPLETION_REPORT.md](LEXFLOW_PROJECT_COMPLETION_REPORT.md) (remediation + document intelligence phase). The text below records the earlier security-hardening phase; its "Matter Intelligence not done" note is out of date: TXT/DOCX intelligence is now built, PDF/OCR is blocked on dependency approval.

## 1. Environment and Git

- Branch `feat/release-1-mvp`, HEAD `915b600` (pushed to `origin` and `llexiflow`). **All changes below are uncommitted**; nothing was committed, pushed, reset or cleaned.
- PostgreSQL 17 in Docker (`lexflow-postgres`). Databases touched: `lexflow_test` (Vitest), `lexflow_preview` (scratch, E2E), `lexflow_shadow` (diff). **`lexflow_db` was not touched.**
- No dependency was added or upgraded.

## 2. Migration report

| Migration | `lexflow_test` | `lexflow_preview` | `lexflow_db` |
|---|---|---|---|
| `20261221184607_init`, `20261221184700_security_rls_triggers_grants` | applied | applied | applied |
| `20261222090000_restrict_rls_bypass`, `20261222090100_client_pan_encryption`, `20261222140000_ai_assistant_settings` | applied | applied | **pending** |
| `20261222180000_restrict_app_identity_access` (new) | applied | applied | **pending** |
| `20261222180100_users_tenant_insert_guard` (new) | applied | applied | **pending** |

Both new migrations are additive except for privilege revocation. They were reviewed by the `migration-reviewer` agent: no blockers, and its suggestions (lock timeout, qualified policy column) went into 180100. Rollback SQL is in that review. 180000 was briefly edited after being applied to `lexflow_test`; the edit was reverted to the applied text, and the change was moved into 180100 instead.

## 3. What changed, by finding

Details, root causes and tests: `LEXFLOW_REMAINING_GAPS.md` §A.

- **Privilege escalation (P0):** a subset rule for every grant path (`roles.service.ts`, `users.service.ts`).
- **Brute force (P0):** rate limit on signed-in auth routes, and change-password counts toward the lockout. The counter is atomic (`app.ts`, `security.ts`, `auth.routes.ts`, `auth.service.ts`).
- **Identity tables exposed to the runtime role (P0):** column-level grants, a revoke on sessions and tokens, an insert guard, and forced RLS on `role_permissions` (2 migrations, `schema.prisma`, `users.repository.ts`).
- **Matter-level leaks (P1):**
  - client-only documents (`documents.service.ts`);
  - task assignees without case access (`tasks.service.ts`, `cases.*`);
  - handover onto inaccessible matters (`lawyers.*`, `HandoverDialog.tsx`, `team/api.ts`);
  - outcome on a closed case (`hearings.service.ts`).
- **PAN backfill silent no-op (P1):** a role guard (`pii-backfill.ts`).
- **AI assistant (P2/P3):**
  - name leak via the timeline;
  - client-update minimisation;
  - empty-output rejection;
  - audit of all failures;
  - per-member rate limit after auth (`ai.*`, `router.ts` `afterAuth`, `MatterAssistant.tsx`, `AiSettingsCard.tsx`).
- **Lint error:** fixed in `MatterAssistant.tsx`.

Tests: 2 new files and 4 extended (`LEXFLOW_TEST_EVIDENCE.md` §3).

Docs:
- `DATABASE_SCHEMA.md`, `USER_ROLES.md` §4, `security/AI_ASSISTANT.md`;
- `ENVIRONMENT_SETUP.md` §4.1 and §5 (7 migrations, backup first, `--key-id`, P3009);
- `operations/RELEASE_AND_DEPLOY.md` (backup step, rollback compatibility, P3009);
- `TEST_REPORT.md` §0, OpenAPI regenerated;
- new `docs/audit/*` and `docs/architecture/LEXFLOW_AGENT_ORCHESTRATION.md`.

## 4. Results

Backend: 200 passed, 6 skipped. Lint: 0 errors. Typecheck: clean. Build: OK. E2E: 14/14. OpenAPI: 130 operations. Two independent read-only reviews (ai-safety-reviewer, tenant-isolation-reviewer) ran after the fixes; their findings are fixed or listed as open (AI-06 to AI-08, HEAR-02, TASK-ACC-02, DOC-ACC-02; open: DOC-TX, HAND-02, HAND-03). Exact commands are in `LEXFLOW_TEST_EVIDENCE.md`.

## 5. Not done in this phase (and why)

- **Matter Intelligence slice** (upload → extraction → chronology → Q&A): it needs new text-extraction/OCR dependencies, which AGENTS.md rule 12 requires approval for, and the roadmap places it in Release 3. The current assistant drafts are source-linked only to matter records, not document pages.
- **Open P1 items** that need product decisions (TEAM-08, AUTH-10, RBAC-09, retention): listed in the gaps register.
- **Mobile and cross-browser QA, performance and load testing:** not run.
- **Production deployment:** not authorised and no target chosen.
