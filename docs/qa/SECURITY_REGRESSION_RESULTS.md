# LEXFLOW — Security regression results (QA round 6, 2026-12-22)

Every security test runs in the full backend suite (`lexflow_test`) as the restricted runtime role `lexflow_app`, not a superuser. The same five security and integrity files also passed on a **freshly migrated** database (`lexflow_test_fresh`: 50/50).

| Area | Test files | Result |
|---|---|---|
| Cross-tenant reads and writes, IDs from other firms, RLS under the runtime role | `tenant-isolation.test.ts`, `database-security.test.ts`, `isolation.spec.ts` (browser) | pass |
| Matter-level access, document privacy, AI only over permitted documents | `matter-access.test.ts`, `intelligence.test.ts`, `obligations.test.ts` | pass |
| RBAC, grant-subset rule, privilege escalation | `rbac.test.ts`, `privilege-escalation.test.ts`, `role-sync.test.ts` | pass |
| Sessions: refresh rotation, reuse detection, revocation, CSRF on refresh | `auth.test.ts`, `account-lifecycle.test.ts` | pass |
| Concurrent refresh with one token: at most one new session | `concurrency.test.ts` (new) | pass |
| PAN encryption, masking, audited reveal; backfill on an upgraded database | `pii-encryption.test.ts`; migration rehearsal | pass |
| Mass assignment (`.strict()` bodies), malformed input | `api-hygiene.test.ts`, `validation-regressions.test.ts`, `obligations.test.ts` | pass |
| Upload signature/MIME, malware scan hook, isolated text extraction | `malware-scan.test.ts`, `extraction.test.ts` | pass |
| Log and monitoring scrubbing | `monitoring-scrub.test.ts` | pass |
| Append-only audit and events; CHECK and trigger enforcement | `database-security.test.ts`, `obligations.test.ts`, `intelligence.test.ts` | pass |

**Open (unchanged, see [../audit/SECURITY_FINDINGS.md](../audit/SECURITY_FINDINGS.md)):**
- `pnpm audit`: 2 high advisories (needs your approval).
- No MFA.
- In-memory rate limiter.
- No secret scanner in CI.

No penetration test has been performed.
