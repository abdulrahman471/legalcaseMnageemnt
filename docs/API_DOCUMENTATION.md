# API Documentation — LEXFLOW (Phase 1 Conventions & Planned Endpoints)

> **Status**: Phase 1 API conventions and module endpoint map. Detailed request/response payloads and OpenAPI specifications will be expanded as each module is planned and implemented (Phases 3–6).

---

## 1. Base URL & Versioning

- **Local Development**: `http://localhost:5000/api/v1`
- **Content-Type**: `application/json` (except `multipart/form-data` for document uploads)
- **Authentication**: `Authorization: Bearer <access_token>` (HTTP-only cookie or Bearer token finalized in Phase 4)

---

## 2. Standard Response & Error Envelopes

### Success Envelope
```json
{
  "success": true,
  "data": {},
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 42
  }
}
```
*(The `meta` object is included on paginated list responses.)*

### Error Envelope
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": []
  }
}
```

---

## 3. Planned Endpoint Groups

| Module | Base Path | Primary Operations |
| --- | --- | --- |
| **Health** | `/api/v1/health` | Service & PostgreSQL readiness check |
| **Auth** | `/api/v1/auth` | Register firm/owner, login, refresh token, logout, current user (`/me`) |
| **Organizations** | `/api/v1/organizations` | View/update current law firm profile & settings |
| **Users & Lawyers** | `/api/v1/users`, `/api/v1/lawyers` | Invite firm members, manage roles, advocate profiles, workload metrics |
| **Clients** | `/api/v1/clients` | Create, list (search/filter/paginate), view, update, archive clients |
| **Cases** | `/api/v1/cases` | Create, list, view details, update status/stage, assign lawyers, case timeline |
| **Hearings** | `/api/v1/hearings` | Schedule hearing, list upcoming hearings, log outcome & next date |
| **Documents** | `/api/v1/documents` | Upload case file, list/filter documents, authorized preview/download, archive |
| **Tasks** | `/api/v1/tasks` | Create, assign, filter, update task status & due dates |
| **Billing** | `/api/v1/invoices`, `/api/v1/payments` | Create invoices, add line items, record payments, compute balances |
| **Notifications** | `/api/v1/notifications` | List unread alerts, mark as read |
| **Audit Logs** | `/api/v1/audit-logs` | Query firm audit trail (Owner/Admin restricted) |
