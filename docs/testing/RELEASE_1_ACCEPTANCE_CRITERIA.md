# Release 1 — Acceptance Criteria

> **Status as of 2026-12-22.**
> **Release 1 definition:** [IMPLEMENTATION_ROADMAP.md](../IMPLEMENTATION_ROADMAP.md) Level 1. **Scenarios:** [SCENARIO_CATALOG.md](../product/SCENARIO_CATALOG.md). **Security gate:** [SECURITY_AND_PRIVACY_REQUIREMENTS.md](../security/SECURITY_AND_PRIVACY_REQUIREMENTS.md) §6.
>
> **Evidence keys:**
> - **API** = backend Vitest/Supertest suite: 79 tests in 8 files, 79/79 passing on 2026-12-22.
> - **E2E** = committed Playwright specs in `frontend/e2e/` (8 tests: smoke, permissions, isolation, lifecycle, workflows), 8/8 passing on 2026-12-22 against the API on the synthetic scratch database `lexflow_preview`, using Microsoft Edge (`PW_CHANNEL=msedge`).
> - **UI-flow (scratch)** = one-off scripted UI operations on 2026-12-22 that are **not** in the committed specs (custom role, court + bench + hall, document title edit, keyboard task move, blocked DONE). Dated record only, not a regression gate.
>
> CI (`.github/workflows/ci.yml`) runs the API and E2E suites but has **not yet run on GitHub**. Until it does, all evidence here is from local runs.

## 1. Definition of done (every feature)

A feature is "done" only when **all** of the following hold:
1. The UI works against real API responses (no hardcoded records).
2. The server validates input (Zod) and returns the uniform error envelope.
3. The data persists correctly in PostgreSQL.
4. Permissions are enforced **on the server**.
5. Cross-tenant access is prevented **and tested**.
6. Audit events are recorded where the workflow requires them.
7. Loading, empty and error states are implemented.
8. Automated tests pass.
9. The documentation matches the behaviour.
10. No unresolved critical security issue.

## 2. Build and run

| # | Criterion | Status | Evidence |
|---|---|---|---|
| B-1 | `pnpm --filter @lexflow/frontend build` exits 0 | ✅ | Vite build 2026-12-22 |
| B-2 | Frontend `tsc --noEmit` clean; ESLint 0 errors | ✅ | 6 warnings remain (react-hook-form + React Compiler "incompatible library", informational) |
| B-3 | Backend typecheck clean; migrations apply cleanly | ✅ | 2026-12-22: `tsc` clean; all 4 migrations applied from zero to a fresh throw-away database, then the demo seed ran (PAN stored encrypted) |
| B-4 | Fresh PostgreSQL bootstrap → migrate → seed works with non-superuser roles | ✅ | Throwaway container check 2026-12-21; fresh-database migrate + seed 2026-12-22 with the new `lexflow_system` role |
| B-5 | CI runs B-1…B-4 and the tests on every PR | ◐ | Workflow written (BL-CI01); first GitHub run pending |

## 3. Module criteria

| Module | Criterion | Status | Evidence |
|---|---|---|---|
| **Auth** | Register firm, login, logout, refresh rotation, lockout, password reset, email verification | ✅ API | `auth.test.ts` |
| | Change password signs out other devices; device list with revoke | ◐ API (implemented, **no dedicated test**) · ◐ UI | Settings → Password & devices renders (UI-smoke); revoke and change not exercised in the UI |
| **Organization** | View firm details; edit requires `org:manage`; case-reference prefix validated | ✅ API · ✅ UI render | UI-smoke `/settings/organization` |
| **Members & roles** | Invite, resend, revoke, change role, suspend/reactivate; custom role with a permission matrix; built-in roles read-only | ◐ API · ◐ UI | API: invite + accept (test helper), suspend/reactivate (`security-hardening.test.ts`), owner-grant rules (`rbac.test.ts`); resend, change role and `POST /roles` have **no** dedicated test. E2E: invite + revoke (`workflows.spec.ts`). UI-flow (scratch): custom role created, permissions saved |
| **Clients** | Create individual/corporate; PAN encrypted at rest, masked, reveal audited; contacts; archive/restore | ✅ API · ✅ UI | API incl. PAN encryption (`security-hardening.test.ts`); E2E: client created in `lifecycle.spec.ts` |
| **Cases** | Register without CNR; parties; court/bench; lead advocate; stages; status with outcome; notes; timeline; archive | ✅ API · ✅ UI | `cases-hearings.test.ts`; E2E: case registered, timeline shown (`lifecycle.spec.ts`). Archive not exercised in the UI |
| **Hearings** | Schedule with advocate-conflict block + override reason; court-hall overlap warns; outcome (adjournment creates the next date); cancel with reason; date-history chain | ✅ API · ✅ UI | `cases-hearings.test.ts`; E2E: schedule → outcome (adjourned, follow-up created) with the browser in a non-IST time zone (`lifecycle.spec.ts`); conflict blocked until override reason, override audited (`workflows.spec.ts`). Cancel not exercised in the UI |
| **Calendar** | Month grid in IST, day agenda, previous/next month, "only my diary" | ✅ UI | UI-smoke |
| **Documents** | Upload (type/size/signature checked); authorized download; edit metadata; remove (soft); access log; SHA-256 shown | ✅ API · ✅ UI | API: `documents-tasks.test.ts`, `security-hardening.test.ts`. E2E: upload on a case, download through the API, SHA-256 shown (`lifecycle.spec.ts`). Remove not exercised in the UI |
| **Tasks** | Board + list; drag-and-drop **and keyboard** moves; DONE blocked by open prerequisites with an explanation; comments; dependencies | ✅ API · ✅ UI | UI-flow: keyboard move (200); blocked DONE → 422, toast names the prerequisite, card reverts |
| **Team** | Advocate and staff profiles; workload with capacity; advocate detail with matters and upcoming hearings | ◐ API (used by test helpers; no dedicated test) · ✅ UI render | E2E smoke `/team`, `/team/:id` |
| **Courts** | Directory with type/state filters; firm-added courts editable, shared entries read-only; add bench and court hall | ◐ API (no dedicated test) · ✅ UI render | E2E smoke `/courts`, `/courts/:id`; UI-flow (scratch): court + bench + hall created (201 ×3) |
| **Audit** | Filter by action, record type, member, dates; before/after/context; masked PII; refused access recorded | ◐ API (403 and recorded actions tested; filters and masking not asserted) · ✅ UI | `rbac.test.ts`, `security-hardening.test.ts`; E2E: action filter shows `access.not_found` (`isolation.spec.ts`) |
| **Notifications** | Bell + page; mark read / all read; only same-origin deep links followed | ✅ API · ✅ UI render | UI-smoke `/notifications` |
| **Dashboard** | KPIs, hearings by day (chart + table view), cases by status, my tasks, recent activity | ✅ UI render | UI-smoke `/dashboard` |
| **Global search** | Cases, clients, documents, tasks; authorized records only | ✅ API | Search behind Ctrl K |

## 4. Cross-cutting

| # | Criterion | Status |
|---|---|---|
| X-1 | Firm A cannot read or write Firm B records by ID (API) | ✅ `tenant-isolation.test.ts` |
| X-2 | Same through the UI (URL tampering) | ✅ `e2e/isolation.spec.ts` (404 page, nothing of Firm A shown, attempt audited) |
| X-3 | A paralegal's forbidden action is refused by the server; the UI hides or disables it with a reason | ✅ API (`rbac.test.ts`) · ◐ UI (403 page for forbidden routes tested for general staff in `permissions.spec.ts`; per-button sweep per role pending) |
| X-4 | Suspended member loses access on the next request | ✅ `security-hardening.test.ts` (BL-T03) |
| X-5 | All dates shown and entered in IST | ✅ E2E with the browser set to America/New_York: 10:30 IST stays 10:30 (checked in the database) |
| X-6 | Every visible button works or is disabled with a reason | ◐ verified on the routes above; full per-role sweep pending |
| X-7 | Keyboard: dialogs trap focus and close on Escape; board operable by keyboard | ✅ UI-smoke/UI-flow |
| X-8 | Responsive layout (mobile/tablet) | ◐ layouts are responsive by design; not yet screenshot-tested at small widths |

## 5. Release 1 exit checklist

- [x] All Release 1 pages exist and render real data.
- [x] Backend suite green (79/79).
- [x] UI flows committed as Playwright specs (BL-T01, BL-T02), 8/8 green locally.
- [ ] Same specs green in CI (BL-CI01: first GitHub run pending).
- [ ] Security gate in [SECURITY_AND_PRIVACY_REQUIREMENTS.md §6](../security/SECURITY_AND_PRIVACY_REQUIREMENTS.md): only the CI item remains.
- [x] Remaining UI write paths exercised: upload, invite, hearing outcome submit, schedule with conflict override.
- [x] Docs re-synced: `openapi.json` re-export, `TEST_REPORT.md` (BL-D01).
- [ ] New migrations applied to the dev database `lexflow_db` (or dev DB reset) — owner decision.
- [ ] Product-owner review of the scenario catalog statuses.
