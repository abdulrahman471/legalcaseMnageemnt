# LEXFLOW — Test coverage matrix (QA round 6, 2026-12-22)

Coverage is mapped feature by feature to the test files that exercise it. **No line-coverage percentage is reported:** measuring one needs `@vitest/coverage-v8`, a new dependency that needs your approval.

- **API** = backend integration tests (Vitest + Supertest, real PostgreSQL, restricted roles).
- **E2E** = Playwright in a real browser against `lexflow_preview`.

| Area | API tests | E2E | Gaps |
|---|---|---|---|
| Sign-in, refresh, logout, sessions, lockout | auth, account-lifecycle, security-hardening, concurrency | smoke, accessibility | No MFA (not built) |
| Invites, members, roles, grants | rbac, role-sync, privilege-escalation, account-lifecycle, concurrency | permissions | — |
| Tenant isolation / RLS | tenant-isolation, database-security, transaction-guard | isolation | — |
| Clients (PAN encryption, masking, reveal) | pii-encryption, real-use, validation-regressions | real-use, workflows | — |
| Matters: create, assign, archive, handover | cases-hearings, matter-access, handover, workflow-fixes, concurrency | lifecycle, workflows | — |
| Hearings, conflicts, adjournment, outcome | cases-hearings, closure-adjournment, concurrency | lifecycle, release1-ops | — |
| Tasks | documents-tasks, workflow-fixes, concurrency | workflows | — |
| Documents, versions, upload safety, extraction | documents-tasks, document-versions, malware-scan, extraction, storage-s3 | workflows | Live S3 tests skipped (no endpoint); no real ClamAV |
| Compliance obligations | obligations, concurrency | compliance | — |
| Matter assistant / AI safety | ai-assistant, ai-text-safety, intelligence | intelligence | No live AI provider (fake provider) |
| Insights / dashboard | insights | smoke | — |
| Integrations and configuration | integrations-config, monitoring-scrub | — | — |
| API hygiene (strict bodies, error envelope) | api-hygiene, validation-regressions | — | — |
| Migrations (fresh and upgrade with PAN backfill) | round 6 rehearsal on disposable databases | — | `lexflow_db` itself is not migrated (needs your approval) |
| Performance | round 6 measurement script | — | No load test beyond 10 concurrent users |
| Accessibility | — | accessibility | No axe scan; no screen reader |
| Browsers | — | Edge, Chrome; mobile and tablet emulation | No Firefox/WebKit (browser downloads need your approval) |
| Frontend unit and component tests | — | — | **None.** Needs `@testing-library/react` + `jsdom` (your approval) |
| Billing: time, expenses, GST invoices, payments, statement, summary, CSV (added 2026-12-23, uncommitted) | billing (18: GST arithmetic, own vs firm time, edit rights, numbering per financial year, payments and voids, cancel and release, cross-firm refusal, IGST state check, concurrent issue and payment races, summary/statement/CSV formula neutralising, database guards below the API, no rows without a tenant), billing-access (5: matter-scoped invoices, time and expenses, partial statement, restricted CSV, oversized line 422) | — | Web UI in progress, so no E2E. No test of the bank-details audit redaction. Tax treatment not professionally validated |
| Conflict-of-interest search (added 2026-12-23, uncommitted) | conflicts (9: name normalisation, typos and transpositions, common surnames and initials, conflict and review ratings, restricted matters, excluded matter, other firm invisible, audit and validation) | — | Web UI in progress, so no E2E. Searches only the firm's own records |
