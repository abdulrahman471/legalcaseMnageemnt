# LEXFLOW — Release history

No version has been released or deployed. LEXFLOW 1.0 is the first planned release; its gates are in [MASTER_PROJECT_STATUS.md](MASTER_PROJECT_STATUS.md).

This file records development milestones on branch `feat/release-1-mvp`. The commit history is the source; earlier docs-only commits are summarised.

| Date | Commit | Milestone |
|---|---|---|
| 2026-12-17 | `9b38a41`–`f2a889e` | Phase 0–1 documentation baseline: audits, architecture, ADRs |
| 2026-12-22 | `797ec0c` | pnpm monorepo, shared domain package, local database |
| 2026-12-22 | `8278174` | Release 1 schema: tenant RLS, append-only audit, seeds |
| 2026-12-22 | `deed885`, `425ba51` | Release 1 REST API (tenant isolation, RBAC, audit) and its integration tests |
| 2026-12-22 | `a728ebd` | Least-privilege migration role, hardened Postgres bootstrap |
| 2026-12-22 | `915b600` | Release 1 frontend, integrations, AI assistant, insights, CI/CD, PAN encryption |
| 2026-12-22 | `3205b54` | Post-audit remediation; document intelligence (TXT/DOCX) |
| 2026-12-22 | `12a9c25` | Workflow fixes: archived-matter tasks, lead on unassign, documents follow client |
| 2026-12-22 | `156e2ad`, `b4024ff` | Compliance obligation register (court directions, objections, service, copies) |
| 2026-12-22 | `47ccb96` | Master audit round 1 (207 requirements) |
| 2026-12-22 | this commit | Programme reconciliation: 227 requirements, stage gates, Stage 2 approvals prepared |

## Migrations in order

| Migration | Purpose |
|---|---|
| `20261221184607_init` | Release 1 schema |
| `20261221184700_security_rls_triggers_grants` | RLS, append-only triggers, grants |
| `20261222090000_restrict_rls_bypass` | RLS bypass limited to the system role |
| `20261222090100_client_pan_encryption` | PAN ciphertext columns (backfill script separate) |
| `20261222140000_ai_assistant_settings` | AI settings, off by default |
| `20261222180000_restrict_app_identity_access` | Identity tables: least privilege |
| `20261222180100_users_tenant_insert_guard` | Guard on user inserts |
| `20261223090000`–`090300` | Document intelligence and its hardening |
| `20261223120000`, `120100` | Obligations and their hardening |
