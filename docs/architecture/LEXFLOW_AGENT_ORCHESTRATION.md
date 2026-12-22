# LEXFLOW agent orchestration

How AI coding agents are used on this repository. It combines the agent capability register, the parallel execution model, the agent security policy and the agent roadmap. Facts are as of 2026-12-22.

## 1. Capability register

| Agent | Kind | Access | Use | Used on 2026-12-22 |
|---|---|---|---|---|
| Main session (Claude Code) | orchestrator | read/write, shell | Plans, edits code, runs tests, writes docs | yes |
| `tenant-isolation-reviewer` | project (`.claude/agents/`) | read-only + shell | Multi-tenant, RBAC and exposure review after backend changes | yes ×5: P0 fixes; phase-2 blockers; document intelligence; follow-up; obligation register (1 P1, 2 P3, all fixed). All findings fixed or registered (INT-SPLIT, INT-STALE-RACE, DOC-ORPHAN) |
| `migration-reviewer` | project | read-only + shell | Safety review of `backend/prisma` migrations | yes ×5: 180000/180100; 090000/090100; 090200 (found the FIFO "fair" claim and the lock-order window; both fixed); 120000 obligations (safe, P3 items now in 120100). 120100 hardening (resumed after a usage-limit stop: safe; P3 concurrent-edit 500 fixed with a row lock) |
| `ai-safety-reviewer` | project | read-only + shell | Matter assistant minimisation, injection, citations, audit | yes: document Q&A (injection tags, redaction, figures, consent text); findings fixed or registered (INT-OTHER-NAMES) |
| `integration-reviewer` | project | read-only + shell | Providers, configuration, secrets | no |
| `docs-sync-checker` | project | read-only + shell | Docs vs code before "done" | no |
| `test-writer` | project | read/write tests | New integration/E2E tests | no |
| `release-readiness-checker` | project | read-only + shell | Full local verification before merge | no (same checks run manually; see test evidence) |
| `Explore` | built-in | read-only | Wide inventories | yes: 4 module inventories |
| `general-purpose`, `Plan` | built-in | varies | Research, planning | general-purpose ×3: migration-safety review; PDF/OCR dependency research; roadmap docs |

**Not available:** Codex or other vendors' agents, local models, a live AI provider for product features. These are not claimed anywhere.

## 2. Parallel execution model

- **Only one writer at a time.** The main session is the only agent that edits files. Reviewers run read-only and can run in parallel.
- **Order for a change:** plan → implement → targeted tests → reviewer agents (tenant, migration, AI and so on, as relevant) → fixes → full suite → docs sync → report.
- **Ownership by path:**
  - `backend/prisma` needs migration-reviewer approval before a migration is applied anywhere;
  - `backend/src/modules/ai` and `frontend/src/features/ai` need the ai-safety-reviewer;
  - `backend/src/config` and `shared/{storage,email,ai}` need the integration-reviewer.
- **Handoffs** go through files in the repository (docs/audit) and test output, not through agent memory. A reviewer's finding counts only once it is reproduced, by a test or by a code reference.

## 3. Shared contracts that every agent must respect

- Six-file backend modules. Tenant work goes inside `withTenant`, and a transaction is never held open across a network call.
- The organisation, user and role come from the verified session (`req.member`), never from the request body.
- Access helpers: `caseAccessWhere`, `documentAccessWhere`, `taskAccessWhere`, `can()`, `assertGrantable`.
- Audit through `auditService`. Metadata names must avoid secret-like keys.
- The API contract is `docs/api/openapi.json`, regenerated after any route change.

## 4. Agent security policy

- Synthetic data only. Never print secrets or `.env` values, or log passwords, tokens, PAN or document contents.
- No commit, push, branch switch, reset, clean or force operation without the developer's explicit approval.
- No migration, seed, reset or backfill on `lexflow_db`. Run them only on `lexflow_test` and `lexflow_preview`. Do not bypass Prisma's AI consent check.
- No new dependency without review and approval (AGENTS.md rule 12).
- Do not weaken a control or change a test expectation to make a test pass. When an expectation changes on purpose, the report says so.
- Results are reported as they were run. A reviewer that was not run is not described as having run.

## 5. Agent roadmap

1. Run `release-readiness-checker` and `docs-sync-checker` before every merge request.
2. Run `ai-safety-reviewer` before the assistant is enabled with a real provider.
3. After CI exists on GitHub, have reviewers comment on pull requests instead of only running locally.
4. Matter intelligence is built for TXT/DOCX; when PDF/OCR dependencies are approved, run migration, tenant and AI-safety reviewers again on the parser changes.
5. Commits: since 2026-12-22 the developer approves commit and push after each verified step (never force-push, reset or clean).
