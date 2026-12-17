# Testing & Acceptance Strategy — LEXFLOW

**Core Rule**: A feature is complete **only** when its frontend UI, backend API, PostgreSQL persistence, Zod validation, RBAC/tenant authorization, and automated tests all pass. Never claim tests passed without running them.

---

## 1. Test Pyramid & Tooling

| Test Layer | Tooling | Scope & Mandatory Cases |
| --- | --- | --- |
| **1. Unit Tests** | `Vitest` | Zod validators, INR/tax/balance calculations, case lifecycle transition guards, conflict-name matching, error formatters. |
| **2. Integration & DB Tests** | `Vitest` + `Prisma` (test DB) | Transactions (intake conversion, payment reconciliation, hearing outcome), unique constraints, soft deletes, cascade/restrict rules. |
| **3. API Tests** | `Vitest` + `Supertest` | Every `/api/v1/` endpoint: `200`/`201` happy paths + `400`/`422` validation errors + pagination/filtering/sorting. |
| **4. Auth & Session Tests** | `Supertest` | Registration, login, invalid credentials, refresh rotation, reuse detection, logout revocation, suspended account rejection. |
| **5. RBAC Authorization Tests** | `Supertest` | Positive & negative matrix across all 8 roles (`FIRM_OWNER` through `CLIENT_PORTAL`) on sensitive endpoints. |
| **6. Tenant Isolation Tests** | `Supertest` | Org A user querying/mutating/downloading Org B's clients, cases, hearings, documents, invoices, or audit logs -> `404`/`403`. |
| **7. File Upload & Document Security** | `Supertest` | Valid PDF/image upload, oversized rejection (`413`), disallowed MIME rejection (`415`), private download auth, `document_access_logs` entry. |
| **8. Workflow & Hearing Tests** | `Supertest` | Intake -> conflict check -> atomic conversion; hearing conflict detection; hearing outcome updating `cases.nextHearingDate`. |
| **9. Billing Calculation Tests** | `Vitest` + `Supertest` | Line-item totals, GST calculation, partial payments, overpayment rejection, refund adjustment, status transitions. |
| **10. Notification & Job Tests** | `Vitest` | BullMQ job payload enqueueing (mocked Redis or integration Redis), retry logic, notification read/unread state. |
| **11. Security Tests** | `Supertest` + `Playwright` | Rate limiting, XSS escaping in notes, SQLi fuzzing in search/sort, HMAC webhook signature rejection, immutable audit logs. |
| **12. End-to-End (E2E) Tests** | `Playwright` | Critical browser flows: Firm Sign-up -> Create Client -> Create Case -> Schedule Hearing -> Upload Document -> Generate Invoice. |

---

## 2. CI Quality Gate (`.github/workflows/`)

Every pull request into `develop` / `main` must pass:
1. `pnpm -r typecheck` (`tsc --noEmit`)
2. `pnpm -r lint` (`eslint`)
3. `pnpm --filter backend test` (Vitest + Supertest against test Postgres)
4. `pnpm --filter frontend test` & `pnpm -r build`
5. `npx prisma migrate status` / schema validation
6. Playwright E2E smoke suite (Phase 13)
