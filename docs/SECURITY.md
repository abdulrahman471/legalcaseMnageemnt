# Security Architecture & Privacy Controls — LEXFLOW

## 1. Synthetic Data Policy (Mandatory in Development)

Because LEXFLOW handles sensitive legal workflows:
- **Use strictly fictional client names, phone numbers, addresses, PAN/GSTIN placeholders, CNR numbers, and case facts** during development, seeding, testing, and public demos.
- Never commit real client documents, court records, or production credentials to the repository.

---

## 2. Authentication & Session Security (Phase 4)

- **Password Hashing**: `bcrypt` (configurable salt rounds via `BCRYPT_SALT_ROUNDS`, default `12`) or `argon2id`. Never store or log plaintext passwords.
- **Token Lifecycle**: Short-lived access tokens + rotated refresh tokens with revocation support.
- **Brute-Force Protection**: Rate limiting on `/auth/login` and sensitive endpoints.

---

## 3. Authorization & Multi-Tenant Isolation

- **Organization Isolation**: Every protected query and mutation enforces `organizationId = req.auth.organizationId` at the service/repository layer. Cross-tenant IDs must return `404 Not Found` or `403 Forbidden` without leaking record existence.
- **RBAC Enforcement**: Route middleware + service-level permission checks verify both role capability and case-level assignment where applicable.

---

## 4. Input Validation & Database Safety

- **Zod Validation**: All route params, query strings, and JSON payloads are validated with strict Zod schemas before entering services. Unknown fields are stripped/rejected.
- **SQL Injection Prevention**: All database access uses Prisma parameterized queries (no unsafe raw string interpolation).

---

## 5. Document Access Security

- Files are **never** served directly from an unauthenticated public static directory.
- Uploads validate MIME type, extension allowlist, and maximum file size.
- Downloads/previews pass through an authorized backend endpoint that verifies:
  1. Authenticated user belongs to the document's `organizationId`.
  2. User's role (and case assignment, if restricted) permits viewing the document.
  3. Access is logged in `AuditLog`.

---

## 6. Security Audit Logging

Immutable audit records capture `organizationId`, `actorUserId`, `action`, `resourceType`, `resourceId`, `ipAddress`, `userAgent`, and timestamp for:
- Authentication events (login success/failure, password reset)
- Role or user status changes
- Case creation, status updates, and lawyer reassignments
- Document upload, download, and deletion/archival
- Invoice creation, voiding, and payment recording
