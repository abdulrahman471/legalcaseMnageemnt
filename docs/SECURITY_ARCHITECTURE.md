# Security Architecture — LEXFLOW

## 1. Defense-in-Depth Layers

1. **Network & HTTP Layer**: `helmet` security headers, strict CORS allowlist (`APP_URL`), JSON body size limits, rate limiting on `/auth/*` and `/intakes/public/*`.
2. **Authentication Layer**: `bcrypt` (`>=12` rounds) or `argon2id` password hashing; short-lived JWT access tokens; rotated, hashed refresh tokens stored in `user_sessions`; optional TOTP 2FA; session revocation on password reset/logout/suspension.
3. **Tenant & Authorization Layer**: Every protected request resolves `organizationId` from verified `organization_members` (`ACTIVE`) and checks RBAC permission keys (`requirePermission`) + object-level rules (e.g., `CLIENT_PORTAL` restricted to own linked cases/invoices).
4. **Validation & Persistence Layer**: Strict Zod schemas on `params`, `query`, and `body` stripping unknown keys; Prisma ORM parameterized queries (zero string-interpolated SQL); ACID transactions for sensitive state transitions.
5. **Document & Secret Layer**: Private vault outside web root (`STORAGE_LOCAL_DIR` or private S3 bucket), MIME/magic-byte + extension + size validation, optional malware-scanner hook, authorized streaming downloads logged to `document_access_logs` + `audit_logs`, startup Zod env validation.
6. **Immutable Audit Layer**: Append-only `audit_logs` capturing `organizationId`, `actorUserId`, `action`, `resourceType`, `resourceId`, `beforeJson`, `afterJson`, `ipAddress`, `userAgent`, `createdAt` with zero update/delete API endpoints.
