# Security & Privacy Requirements — LEXFLOW

> **Status:** Living document, created 2026-12-22. Updated 2026-12-22: SEC-GAP-01, -02, -03 and -04 closed with tests; CI written (not yet run on GitHub); SEC-GAP-11 added; C-22 (malware scanning), C-23 (Sentry scrubbing) and C-24 (integration secrets) added, SEC-GAP-05/-06 partly mitigated.
> **Relationship to other documents:**
> - Consolidates the requirements and *verified* controls behind [SECURITY_ARCHITECTURE.md](../SECURITY_ARCHITECTURE.md), [THREAT_MODEL.md](../THREAT_MODEL.md) and [DATA_PRIVACY.md](../DATA_PRIVACY.md). Those documents remain the design references.
> - Legal basis: [INDIAN_LEGAL_SOURCE_REGISTER.md](../research/INDIAN_LEGAL_SOURCE_REGISTER.md).
>
> **Honesty rule:** a control is marked ✅ only when the code exists **and** an automated test or a recorded check exercised it. Passing tests do **not** make LEXFLOW certified or production-ready. That needs §7.

## 1. Principles

1. **Every matter is privileged by default.** Advocate–client communications are protected (BSA s.132; BCI Rules Part VI). No cross-tenant analytics. No AI training on tenant data. No platform-staff access except an audited break-glass procedure.
2. **The server decides.** Organization IDs, user IDs, roles and ownership sent by the browser are never trusted. Tenant scope comes from the authenticated membership.
3. **Defence in depth for tenant isolation.** Repository filters, PostgreSQL RLS and composite foreign keys each prevent cross-tenant access on their own.
4. **No public URLs for documents.** Files are only ever streamed after an authorization check, and every access is logged.
5. **No court data scraping.** No CAPTCHA bypass. Nothing in LEXFLOW claims official court data.
6. **Synthetic data only** in development, seeds, tests and demos.

## 2. Controls in place (Release 1)

| # | Control | Implementation | Evidence |
|---|---|---|---|
| C-01 | Password hashing | Argon2id | `auth.test.ts` |
| C-02 | Session model | 15-min JWT access token in memory. Rotated refresh token in an HttpOnly cookie `lf_rt`. Reuse detection. | `auth.test.ts` |
| C-03 | CSRF on cookie-authenticated endpoints | Double-submit `lf_csrf` cookie + `X-CSRF-Token` header + Origin allow-list (`middleware/security.ts`) | `auth.test.ts` |
| C-04 | Account lockout | Locks after 5 failed logins | `auth.test.ts` |
| C-05 | Rate limits | Auth endpoints, the general API and document downloads, each with its own limiter. Returns 429 `RATE_LIMITED` | Code review. Per-route test pending (BL-SEC03) |
| C-06 | Tenant isolation (app layer) | Every repository query is scoped by `organizationId`, taken from the membership | `tenant-isolation.test.ts` |
| C-07 | Tenant isolation (DB layer) | FORCE RLS on 26 tenant tables. Runtime role `lexflow_app` is NOSUPERUSER/NOBYPASSRLS and owns no objects. Migrations run as non-superuser `lexflow_migrator`. The RLS bypass flag is honoured **only** for the separate `lexflow_system` login (identity flows: login, refresh, invite acceptance, session checks) and the schema owner; `lexflow_app` setting it has no effect (migration `20261222090000_restrict_rls_bypass`) | `database-security.test.ts`, `security-hardening.test.ts` (SEC-GAP-01 block) |
| C-08 | Membership re-checked on every request | Suspended or removed members lose access on their next request (`authenticate.ts`) | `security-hardening.test.ts` (BL-T03: same token refused after suspension, restored on reactivation) |
| C-09 | RBAC | Permission keys enforced per route. Case-level access via `cases:read` vs `cases:read_all` and assignment | `rbac.test.ts` |
| C-10 | Input validation | Zod on params, query and body of every route. Uniform error envelope with request ID | `api-hygiene.test.ts` |
| C-11 | Security headers | Helmet: CSP `default-src 'none'`, `frame-ancestors 'none'`, CORP same-site, HSTS in production. CORS allow-list with credentials | Code review |
| C-12 | Upload checks | Size limit (`MAX_UPLOAD_MB`, default 25). Extension, MIME type and **content signature** checked. One file per request. Stored type derived from the verified extension | `documents-tasks.test.ts`, `security-hardening.test.ts` (BL-T06: double extensions, no extension, no residue after rejection) |
| C-13 | Download hardening | Authorized stream sent as an attachment, with `nosniff` and no-store | `documents-tasks.test.ts` |
| C-14 | Document integrity | SHA-256 per version, computed on upload and never modified by the application. **Not** enforced immutable at the database level (`document_versions` has no append-only trigger and the runtime role holds UPDATE) | `documents-tasks.test.ts`; restore drill re-verifies every file against it |
| C-15 | Append-only audit log | Runtime and system roles have no UPDATE/DELETE privilege; a DB trigger also blocks UPDATE/DELETE through normal DML by the schema-owner role. (A superuser or owner could still disable the trigger; that is a DBA-level control.) | `database-security.test.ts` |
| C-16 | PII masking and encryption | PAN encrypted at rest with AES-256-GCM (random IV, record-bound AAD, key id for rotation; key from `PII_ENCRYPTION_KEY`). Only the last four are stored in clear for the masked display. Reveal is permission-gated (`clients:pii_reveal`) and audited. Neither plaintext nor ciphertext appears in API responses or audit diffs | `rbac.test.ts`, `security-hardening.test.ts` (SEC-GAP-03 block) |
| C-17 | Secrets | `.env` is git-ignored. Configuration is validated at boot (`config/env.ts`) | Code review |
| C-18 | Infrastructure | Postgres bound to 127.0.0.1. PUBLIC CONNECT/TEMP revoked. Redis is off by default | Fresh-container check, 2026-12-21 |
| C-19 | Refused-access audit | 403 → `access.denied`; 404 on a record URL → `access.not_found` (what URL tampering with another firm's ID produces); foreign `X-Organization-Id` → `access.denied_organization` (identity event, no tenant). Stores actor, method, route with IDs replaced, IDs, status, code — never body, query values or headers. Throttled per actor + route (60 s, per process) with a suppressed count | `security-hardening.test.ts` (SEC-GAP-02 block), `e2e/isolation.spec.ts` |
| C-20 | Backup and restore | `scripts/db-restore-drill.sh`: dump → restore into a new DB → identical row counts and content fingerprints, security controls, file checksums | Drill 2026-12-22 PASS ([runbook](../operations/BACKUP_AND_RESTORE_RUNBOOK.md) §5) |
| C-21 | Regression gate | `.github/workflows/ci.yml`: lint, typecheck, API tests on PostgreSQL 17 with the real role script, build, Playwright E2E, dependency audit | Written 2026-12-22. **Not yet executed on GitHub.** Its steps were run locally |
| C-22 | Malware scanning of uploads | `MALWARE_SCAN=clamav`: every initial upload **and** new version is streamed from memory to clamd (INSTREAM) after the type/signature checks and before anything is stored or any transaction opens (`shared/security/malware-scan.ts`, `documents.service.ts`). Infected → 422 `MALWARE_DETECTED`, nothing stored, audit `document.malware_blocked` with filename + signature name only (the signature is not returned to the client). Scanner unreachable/timeout/size-limit error → 503 `MALWARE_SCAN_UNAVAILABLE` (fail-closed, default) or accepted with a warning log when `MALWARE_SCAN_FAIL_CLOSED=false`. Off by default in development; production logs a warning when off | `malware-scan.test.ts` (fake clamd with the EICAR test string: clean, infected upload, infected new version, unreachable fail-closed and fail-open, no rows or files left). **Not yet run against a real ClamAV daemon** |
| C-23 | Error-monitoring privacy (Sentry) | Initialised only when a DSN is set. API reports **5xx only** from the central error handler (never 4xx), tagged with requestId, route pattern, status and a one-way hash of the organization id. Both SDKs run with `dataCollection` off (v11's replacement for `sendDefaultPii: false`), no session replay, no browser tracing, and a shared allow-list scrubber (`packages/shared/src/monitoring.ts`) that drops request bodies, query strings, cookies, non-allow-listed headers, users, `extra`, breadcrumb messages and stack-frame variables, and masks PAN, JWT, bearer tokens, emails, Aadhaar-like and mobile numbers in remaining text | `monitoring-scrub.test.ts` (event with a PAN, a JWT, an email and a case title). **Not yet run against a real Sentry project** |
| C-24 | Integration secrets handling | Provider settings validated at boot; missing settings are reported by variable **name** only. Integration status (startup log, `GET /organizations/current/integrations` for `org:manage`) never contains hosts, buckets, keys or DSNs. pino redacts API keys, access keys, DSNs and credentials; audit snapshots drop keys matching `api_key`, `access_key`, `dsn`, `credential`, `private_key`. `.env` and `.env.*` (except `.env.example`) and common key/credential files are git-ignored. Only the Sentry DSN (public by design) may be a `VITE_*` variable | `integrations-config.test.ts` |

## 3. Known gaps (must be closed or accepted explicitly)

| ID | Gap | Risk | Backlog | Target |
|---|---|---|---|---|
| ~~SEC-GAP-01~~ ✅ closed 2026-12-22 | ~~Any database session can set `app.rls_bypass`~~. Now honoured only for the `lexflow_system` login and the schema owner | Residual: a process holding the `lexflow_system` credentials can still lift RLS; keep that credential in the secrets store, separate from `DATABASE_URL` | BL-SEC02 | Done |
| ~~SEC-GAP-02~~ ✅ closed 2026-12-22 | ~~Denied access is not audited~~. See C-19 | Residual: throttle state is per process (multi-instance deployments log at most once per instance per minute per actor/route); no alerting yet | BL-R1-04 | Done |
| ~~SEC-GAP-03~~ ✅ closed 2026-12-22 | ~~PAN masked but not encrypted~~. See C-16 | Residual: legacy `clients.pan` column kept until every environment has run `pii:backfill --apply`, then to be dropped; key management is env-based until a KMS is chosen (BL-R4-06) | BL-SEC01 | Drop legacy column after backfill |
| ~~SEC-GAP-04~~ ✅ closed 2026-12-22 | ~~No backup/restore procedure tested~~. Runbook + scripted drill, first drill passed on the scratch DB | Residual: off-host copies, restore on another host and `lexflow_db` not yet drilled | BL-OPS-01 | Repeat before any pilot |
| SEC-GAP-05 ◐ | Uploaded files are stored unencrypted on local disk (`STORAGE_LOCAL_DIR`) | Medium in development. High in production. Mitigation available 2026-12-22: `STORAGE_PROVIDER=s3` (R2 encrypts at rest; optional SSE header for AWS), tested against MinIO only. Production logs a warning while storage is local | BL-R4-06 (object storage + server-side encryption) | Before production: enable R2 and verify encryption on the real bucket |
| SEC-GAP-06 ◐ | ~~No antivirus scanning of uploads~~. ClamAV gate built (C-22) | Residual: off by default; verified only with a fake clamd; needs a real clamd with current signatures in every shared environment | BL-SEC04 | Before pilot: run clamd and repeat the test against it |
| SEC-GAP-07 | No 2FA | Medium for owner and admin accounts | BL-R4-03 (candidate for R2) | R2 |
| SEC-GAP-08 ◐ | CI written (C-21) but not yet executed on GitHub | Medium until the first green run | BL-CI01 | R1 |
| SEC-GAP-09 | No breach-response runbook or incident record | High once the DPDP obligations commence (about 13 May 2027) | §5 | R2 |
| SEC-GAP-10 | No production check that refuses default or weak secrets | Medium | BL-SEC03 scope | Before production |
| SEC-GAP-11 | `pnpm audit --prod` reports 2 HIGH advisories, both transitive in the Prisma CLI's config loader: `effect` (GHSA-7589-6fvf-x4pw, ReDoS) and `deepmerge-ts` (GHSA-ggr8-5vv4-36mx, stack exhaustion). No request input reaches them | Low in practice (build/migrate-time tooling) | CI audit step is report-only until fixed; upgrade Prisma when a release ships the patched versions | R1 |

## 4. Privacy requirements (DPDP Act 2023 / Rules 2025)

The core obligations commence on about **13 May 2027** ([source register §3.6](../research/INDIAN_LEGAL_SOURCE_REGISTER.md)). LEXFLOW is most plausibly a **Data Processor** for each firm. This needs legal confirmation.

| Req | Requirement | Status |
|---|---|---|
| P-01 | Processor agreement (DPA) template for tenants, with security clauses (r.6(f)) | ✗ |
| P-02 | Encryption or masking of personal data (r.6(a)) | ◐ PAN encrypted at rest and masked (C-16). Uploaded files not yet encrypted at rest (SEC-GAP-05) |
| P-03 | Access control (r.6(b)) | ✅ C-06…C-09 |
| P-04 | Access logs with monitoring (r.6(c)) | ◐ audit, document access and refused-access logs exist (C-19). No alerting yet |
| P-05 | Backups (r.6(d)) | ◐ runbook and passing drill on the scratch DB (C-20); no scheduled off-host backups yet |
| P-06 | Keep logs and processing data ≥ 1 year (r.6(e), r.8(3)) | ✅ by default, since nothing purges. Document the retention policy before adding any purge job |
| P-07 | Breach handling: tell the tenant immediately so it can tell individuals without delay and the Board within 72 h (r.7) | ✗ §5 |
| P-08 | Data-principal requests: export, correct, erase per client within 90 days (r.14) | ◐ edit exists. Export and erase tooling is R2 (BL-R1-10 covers firm-level export) |
| P-09 | Published privacy contact or DPO (r.9) | ✗ product setting needed |
| P-10 | Children: verifiable guardian consent before any portal account for a minor (r.10) | n/a until the client portal (R3) |
| P-11 | Hosting in India by default; subprocessor register (r.15) | 📐 BL-R4-06 |
| P-12 | Retention vs legal hold: no erasure while a matter is active | 📐 design rule for any future purge |

## 5. Incident response (minimum, to be expanded in R2)

1. **Detect.** Audit-log review, rate-limit alerts, and error spikes tracked by request ID.
2. **Contain.** Revoke sessions (password reset revokes all), suspend the membership, rotate secrets.
3. **Record.** Incident record with: nature, extent, timing, likely consequences, mitigation, cause, and who was notified (fields from DPDP r.7(2)).
4. **Notify.** Tell the affected firm (tenant) without delay. The firm, as fiduciary, notifies individuals and the Board within the r.7 timelines. Advise them with counsel.
5. **Review.** Root cause, fix, and a regression test.

## 6. Release 1 security acceptance (exit gate)

- [x] Cross-tenant read and write by ID returns 404 or 403 at the API layer, and 0 rows at the DB layer (tested).
- [x] RLS cannot be bypassed by the runtime role, with or without the bypass flag (tested, SEC-GAP-01 closed).
- [x] Audit log rows cannot be modified or deleted (tested).
- [x] Documents are only downloadable through the authorized endpoint (tested).
- [x] SEC-GAP-01, -02 and -03 closed (tested 2026-12-22). The legacy plaintext PAN column must be backfilled in every environment.
- [x] Backup and restore drill performed and recorded (SEC-GAP-04): scratch DB, 2026-12-22.
- [ ] CI runs the security tests on every PR (SEC-GAP-08): workflow written, first GitHub run pending.
- [x] Two-tenant URL-tampering test through the UI (BL-T02): `e2e/isolation.spec.ts`, passing locally.

## 7. Before calling anything "production"

- External penetration test, with every critical and high finding closed.
- Encryption at rest for documents (PAN is done).
- Restore drill on the production setup, including an off-host copy and key recovery.
- Monitoring and alerting.
- DPA template.
- Privacy notice.
- Legal review of the items in source register §5.
- UAT with practising advocates using synthetic data.
