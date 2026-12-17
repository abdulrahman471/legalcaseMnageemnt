# Security Architecture & Governance — LEXFLOW

## 1. Core Security Principles

1. **Multi-Tenant Isolation**: Every query and mutation enforces `organizationId` scoping from the authenticated server-side token/session, never trusting client-supplied tenant IDs without membership verification.
2. **Defense in Depth**: Strict Zod validation, Prisma parameterized queries (SQL injection prevention), output encoding/XSS protection, HTTP security headers (`helmet`), explicit CORS allowlist, and rate limiting on auth and public intake routes.
3. **Immutable Audit Trail**: `audit_logs` records actor, organization, action, resource ID, timestamp, IP/user-agent, and safe before/after metadata. Ordinary application APIs expose **read-only** access (`GET /api/v1/audit-logs`)—no update or delete endpoints.
4. **Synthetic Data Only**: Development, seeds, tests, and public demos use strictly fictional client and case records.

---

## 2. Authentication & Session Controls (Module A)

- **Password Hashing**: `bcrypt` (12+ rounds) or `argon2id`.
- **Token Security**: Short-lived JWT access tokens + rotated refresh tokens stored hashed in PostgreSQL/Redis with revocation on logout or password reset.
- **Cookies / CSRF**: When using `HttpOnly`, `Secure`, `SameSite=Lax` cookies for refresh tokens, enforce CSRF/Origin verification on state-changing auth routes.
- **Account Hardening**: Email verification tokens (time-limited), password reset tokens (hashed, single-use), optional TOTP 2FA, account suspension checks, and login history tracking.

---

## 3. Document Storage & PII Protection

- **Private Storage Only**: Uploaded legal documents live outside public web roots (private local vault in dev or private S3 bucket with signed/proxied streaming in production).
- **Upload Validation**: Enforce MIME-type verification, extension allowlists, file size caps, and sanitized storage keys.
- **Authorized Downloads**: `GET /api/v1/documents/:id/download` checks authentication, `organizationId`, RBAC permission, and case/client visibility, then logs the download in `audit_logs`.
- **PII Protection**: Sensitive personal fields (ID numbers, phone/email on client profiles, blacklisted contacts) are protected against unauthorized role exposure and excluded from error logs and unauthenticated endpoints.

---

## 4. Secrets & Integration Safety

- Zero secrets in code, git history, or error responses.
- Startup Zod configuration validation verifies core env vars without printing secret values.
- Third-party webhooks (`/api/v1/webhooks/:provider`) verify provider HMAC signatures and enforce idempotency keys.
