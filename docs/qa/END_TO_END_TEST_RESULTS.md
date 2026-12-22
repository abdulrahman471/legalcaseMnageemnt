# LEXFLOW — End-to-end test results (QA round 6, 2026-12-22)

Real browser → Vite → API → PostgreSQL (`lexflow_preview`, RLS on). All three database URLs are rewritten to `lexflow_preview` and checked by a guard before each run.

| Run | Browser / size | Specs | Result |
|---|---|---|---|
| Audit run (`b4024ff`) | Edge, desktop 1440×900 | 9 specs, 16 tests | **16/16 passed** (4.5 min) |
| Cross-browser | **Google Chrome**, desktop | 10 specs incl. the new `accessibility.spec.ts` | **19/19 passed** (6.9 min) |
| Responsive, first attempt | Edge; desktop + Pixel 7 + tablet 820×1180 | `accessibility.spec.ts`, `smoke.spec.ts` | 13 passed, **2 failed**: smoke on mobile and tablet exceeded the 60 s test budget (QA6-02) |
| Responsive, after the test fix | Edge; desktop + mobile + tablet | `smoke.spec.ts` | **6/6 passed** (3.4 min) |

Accessibility on mobile and tablet: 3/3 passed on each size in the first responsive run.

## Journeys covered (your scenario list)

| # | Scenario | Covered by | Status |
|---|---|---|---|
| 1 | Firm registration and setup | API tests (`auth.test.ts`); E2E uses the seeded firm | API verified; no browser test of registration |
| 2 | Admin and staff invitations | `workflows.spec.ts` (invite, revoke) | Verified |
| 3 | Client registration | `lifecycle.spec.ts`, `real-use.spec.ts` (duplicate warning) | Verified |
| 4 | Conflict checking | — | **Not built** (matrix row 14). *Update 2026-12-23:* API search built with backend tests (`conflicts.test.ts`); the UI is in progress, so there is still no browser test |
| 5 | Matter creation and assignment | `lifecycle.spec.ts`, `release1-ops.spec.ts` (handover) | Verified |
| 6 | Document and evidence upload | `lifecycle.spec.ts`, `release1-ops.spec.ts` (versions, delete/restore), `intelligence.spec.ts` | Verified (no evidence register) |
| 7 | Hearing creation and rescheduling | `lifecycle.spec.ts`, `workflows.spec.ts` (double-booking), `release1-ops.spec.ts` (adjournment) | Verified |
| 8 | Tasks and deadlines | `lifecycle.spec.ts`, `compliance.spec.ts` (overdue obligation) | Verified |
| 9 | Recording proceedings | `release1-ops.spec.ts` (outcome, adjournment) | Verified |
| 10 | Document generation and approval | AI drafts and review: API tests with a fake provider only | Unverified in the browser (no AI key) |
| 11 | Invoices and expenses | — | **Not built** (paused work in progress) |
| 12 | Client communication | — | **Not built** (no portal or outbound messages) |
| 13 | Closure and reopening | `release1-ops.spec.ts` (closure checklist) | Closure verified; reopening not browser-tested |
| 14 | Data export | API test (owner export) | API verified |
| 15 | Audit-history verification | `isolation.spec.ts` (denied attempts audited), API tests | Verified |

**Failure scenarios in the browser:** another firm's URLs (404 and audited), forbidden pages for staff (403 page), duplicate client and CNR warnings, double-booking refused without a reason. Concurrency and malformed input are covered at the API layer.

**Not run:** Firefox and Safari/WebKit (need browser downloads), real phones (emulation only).
