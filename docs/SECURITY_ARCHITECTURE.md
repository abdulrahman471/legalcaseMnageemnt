# Security Architecture — LEXFLOW

> **Implementation Status**: All controls below are **Design / Planned (Not Yet Implemented)** and will be verified via automated security, RBAC, and tenant-isolation tests starting in Release 1.

---

## 1. Security Control Matrix (Mapped to Requirements & Threats)

| Domain | Planned Security Control | Related `REQ-*` | Mitigates `THR-*` |
| --- | --- | --- | --- |
| **Password Hashing** | `bcrypt` (`>= 12` rounds) or `argon2id`; never log or return `passwordHash`. | `REQ-AUTH-001` | `THR-05` |
| **Auth & Refresh Rotation** | 15m JWT access token + 7d refresh token hashed in `user_sessions`; rotation on every refresh; reuse of a rotated token revokes the entire `tokenFamilyId`. | `REQ-AUTH-003` | `THR-06`, `THR-07` |
| **Cookie & CSRF Protection** | When refresh tokens are stored in cookies: `HttpOnly`, `Secure` (prod), `SameSite=Lax` + Origin/Referer verification and CSRF token check on cookie-authenticated mutations. | `REQ-AUTH-003` | `THR-06` |
| **Session Revocation & Recovery** | `DELETE /auth/sessions/:id` revokes individual sessions; password reset (`PasswordResetToken`, 1h single-use SHA-256 hash) revokes **all** user sessions. | `REQ-AUTH-002`, `REQ-AUTH-003` | `THR-06` |
| **Optional MFA (Release 2)** | TOTP-based 2FA (`UserTwoFactorAuth`) with AES-256-GCM encrypted secret and hashed recovery codes. | `REQ-AUTH-004` | `THR-06` |
| **CORS & HTTP Headers** | `helmet` security headers (CSP, `X-Content-Type-Options: nosniff`, HSTS in prod) + strict CORS origin allowlist (`APP_URL`). | `REQ-ORG-001` | `THR-06` |
| **RBAC & Resource AuthZ** | Server-side `requirePermission(...)` + resource-level checks (assigned matters, `CLIENT_PORTAL_USER` restricted to own `clientId` + `isClientVisible = true`). | `REQ-ORG-002`, `REQ-PORTAL-001` | `THR-02`, `THR-04` |
| **Multi-Tenant Isolation & IDOR** | `organizationId` resolved from verified `OrganizationMembership` (never request body); composite tenant FKs in PostgreSQL + optional transaction-scoped `SET LOCAL app.tenant_id` RLS. | `REQ-ORG-001` | `THR-01`, `THR-02` |
| **Input Validation & SQLi/XSS** | Strict Zod schemas stripping unknown keys; Prisma parameterized queries + allowlisted sort columns; React JSX escaping + HTML sanitization on rich text. | `REQ-CASE-001`, `REQ-NOTE-001` | `THR-04`, `THR-08` |
| **SSRF Protection** | Outbound webhook/integration URLs (R2/R3) validate HTTPS schemes and block private/loopback IP ranges (`127.0.0.1`, `169.254.169.254`, `10.0.0.0/8`). | `REQ-INTAKE-001` | `THR-10` |
| **Rate Limiting** | Dedicated rate limits on `/auth/*`, `/intakes/public/*`, and `/documents/:id/download`. | `REQ-AUTH-001`, `REQ-INTAKE-001` | `THR-06` |
| **File Upload & Private Storage** | MIME + extension allowlist (`pdf`, `docx`, `png`, `jpg`, `txt`), configurable size limit, optional malware-scan adapter, UUID storage keys outside web root, authorized streaming with `Content-Disposition: attachment` + `DocumentAccessLog`. | `REQ-DOC-001`, `REQ-DOC-002` | `THR-03`, `THR-08` |
| **Encryption & Secrets** | TLS 1.2+ in transit; encrypted DB volumes/backups & `configEncrypted` secrets at rest; `.env` excluded via `.gitignore`; Pino log redaction for tokens/passwords. | `REQ-ORG-001` | `THR-05`, `THR-11` |
| **Immutable Audit Log** | Append-only `audit_logs` protected by PostgreSQL `BEFORE UPDATE` / `BEFORE DELETE` triggers + zero `PATCH`/`DELETE` APIs. | `REQ-AUDIT-001` | `THR-09` |
| **Admin Access Boundaries** | `SUPER_ADMIN` manages platform tenant health/lifecycle only; cannot browse confidential firm documents without explicit audited support authorization. | `REQ-ORG-001` | `THR-10` |
