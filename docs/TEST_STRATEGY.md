# Testing & Acceptance Strategy — LEXFLOW

**Core Rule**: No `P0` or `P1` requirement is complete until its UI, API, PostgreSQL persistence, Zod validation, RBAC/tenant isolation, and automated tests pass. Never report tests as passing without executing them.

---

## 1. Test Categories, Scenarios & Measurable Acceptance Criteria

| Category | Tooling | Mandatory Scenarios & Negative Tests | Measurable Acceptance Criteria |
| --- | --- | --- | --- |
| **1. Unit Tests** | `Vitest` | Zod schemas, INR/GST decimal math, case lifecycle transitions, hearing overlap helper, SSRF URL validator | 100% pass on business-rule & validator suites |
| **2. Integration & DB Tests** | `Vitest` + `Prisma` (Test PG) | `$transaction` rollbacks (intake convert, payment, hearing outcome), composite tenant FKs, soft-delete filters | Cross-org FK insert rejected by PG; rollback leaves zero partial rows |
| **3. API Tests** | `Vitest` + `Supertest` | Every `/api/v1/` endpoint: `200`/`201` happy paths, `400`/`422` validation details, pagination, sort allowlists | Uniform `{ success, data/error }` envelope; zero stack traces in responses |
| **4. Tenant Isolation Tests** | `Supertest` | Org A user accesses Org B's client/case/hearing/document/invoice ID; Org A global search & CSV export | **100% of cross-tenant direct-ID requests return `404` or `403`**; 0 leaked rows |
| **5. RBAC & IDOR Tests** | `Supertest` | Positive & negative matrix across all 14 roles (`ORG_OWNER` down to `CLIENT_PORTAL_USER`) | Every unauthorized role/endpoint pair returns `403`; privilege-escalation fields ignored |
| **6. Document AuthZ Tests** | `Supertest` | Valid PDF upload, `.exe` (`415`), oversize (`413`), unauth download (`401`), cross-org (`404`), non-client-visible portal (`403`) | Private vault never exposes static URLs; valid download creates `DocumentAccessLog` |
| **7. Auth & Session Tests** | `Supertest` | Register, login, wrong password (`401`), email verify, password reset revokes all sessions, refresh rotation & reuse family revocation | Reused refresh token returns `401` and invalidates entire `tokenFamilyId` |
| **8. Financial Transaction Tests** | `Vitest` + `Supertest` | Hourly/fixed/retainer items, GST calculation, partial payment, overpayment (`422`), duplicate `Idempotency-Key`, refund cap | `paidAmount` matches sum of payments; negative/over-limit mutations rejected |
| **9. Hearing Conflict Tests** | `Supertest` | Overlapping advocate slot, overlapping courtroom slot, cancelled hearing excluded from conflict | `GET /hearings/conflicts` detects 100% of active overlaps within org |
| **10. Background Job Tests** | `Vitest` | Hearing/deadline reminder enqueue with `organizationId`, retry backoff, graceful fallback when Redis disabled | Jobs reject missing `organizationId`; retryable errors requeue cleanly |
| **11. Frontend Component Tests** | `Vitest` + Testing Library | Forms (Zod errors), loading/empty/error states, role-aware navigation, dark/light toggle | All critical feature components render & validate without console errors |
| **12. End-to-End (E2E) Tests** | `Playwright` | Firm Register -> Create Client -> Create Case & Parties -> Schedule Hearing -> Upload Doc -> Kanban Task -> Billing | Full browser flows pass against live test API + PostgreSQL |
| **13. Security & Audit Tests** | `Supertest` + DB | Rate limit (`429`), XSS escaping in notes, SQLi fuzzing in search, DB `UPDATE`/`DELETE` on `audit_logs` | PG triggers reject `UPDATE`/`DELETE` on `audit_logs`; 0 high-severity leaks |
| **14. Regression Tests** | GitHub Actions CI | Run `typecheck`, `lint`, `test`, `build`, `prisma migrate status` on every PR | Zero regressions permitted on `develop` or `main` |
