# Feature Matrix — LEXFLOW

**Classification Legend**:
- `Implemented and verified` — Built across DB, API, UI, and passing tests.
- `Implemented but not tested` — Built but lacks automated test verification.
- `Partially implemented` — Some layers exist; incomplete.
- `Missing` — Not yet implemented (planned in roadmap).
- `Blocked by configuration` — Cannot run without external/environment setup.
- `Not applicable` — Out of scope for LEXFLOW.

**Current Overall Status**: All application features are currently **`Missing`** (workspace is at Phase 1 foundation; no runtime packages or database tables exist yet).

---

## Module-by-Module Feature Matrix

| Module | Feature / Capability | Current Status | Originating Reference | Dependencies | Target Phase |
| --- | --- | --- | --- | --- | --- |
| **A. Auth & Users** | Register, login, logout, bcrypt/argon2 hashing | Missing | JuridicAI, Court Case Mgmt | PostgreSQL, Prisma, Express, JWT | Phase 5 |
| **A. Auth & Users** | Refresh token rotation & session revocation | Missing | JuridicAI | Redis or DB token store | Phase 5 |
| **A. Auth & Users** | Forgot/reset password & email verification | Missing | Court Case Mgmt (roadmap), Clerk | Email adapter (optional console fallback in dev) | Phase 5 / 10 |
| **A. Auth & Users** | Optional 2FA (TOTP), login history, account suspension | Missing | JuridicAI, Court Case Mgmt (roadmap) | Auth module | Phase 5 / 12 |
| **A. Auth & Users** | RBAC + permission-based access + user invitations | Missing | JuridicAI | `Role`, `Permission`, `OrganizationMember` | Phase 5 |
| **B. Organizations** | Create firm org, settings, branding, team management | Missing | JuridicAI | Auth, Prisma | Phase 5 |
| **B. Organizations** | Branches/offices & subscription-ready schema | Missing | JuridicAI, Clerk (`office`) | `Organization` | Phase 5 / 6 |
| **B. Organizations** | Organization-level tenant isolation | Missing | JuridicAI | Auth context + Repository scoping | Phase 5 |
| **C. Clients** | Client CRUD, individual/corporate profiles, search/filter | Missing | Clerk, LEXFLOW spec | Auth, Org isolation | Phase 6 |
| **C. Clients** | Conflict-of-interest check, verification status, PII protection | Missing | JuridicAI (`pii`), LEXFLOW spec | `Client`, `CaseParty` | Phase 6 / 12 |
| **C. Clients** | Client portal (restricted read access) | Missing | Court Case Mgmt (`clientcase`), LEXFLOW | Auth + RBAC | Phase 6 / 8 |
| **D. Cases** | Case CRUD, unique ref, court/CNR no., configurable lifecycle | Missing | Court Case Mgmt, Clerk (`issue`) | `Client`, `Court`, `Organization` | Phase 6 |
| **D. Cases** | Multi-lawyer assignment, opposing party/counsel, related cases | Missing | Court Case Mgmt, LEXFLOW spec | `CaseParty`, `CaseLawyer` | Phase 6 |
| **D. Cases** | Search, multi-filter, sort, pagination, archive/restore, export | Missing | Court Case Mgmt, JuridicAI | `Case` indexes | Phase 6 / 11 |
| **E. Lawyers & Staff** | Lawyer profiles, bar enrollment, practice areas, workload | Missing | LEXFLOW spec | `User`, `LawyerProfile`, `CaseLawyer` | Phase 6 |
| **F. Courts & Hearings** | Court directory (types, locations, benches) | Missing | LEXFLOW India-first spec | `Court`, `CourtLocation` | Phase 7 |
| **F. Courts & Hearings** | Hearing CRUD, outcomes, adjournments, next hearing date | Missing | Court Case Mgmt | `Case`, `Court` | Phase 7 |
| **F. Courts & Hearings** | Daily/weekly/monthly calendar & conflict detection | Missing | Court Case Mgmt (roadmap), LEXFLOW | `Hearing` | Phase 7 |
| **G. Documents** | Upload/download/preview, categories, size/MIME validation | Missing | Clerk (`upload`), Court Case Mgmt (roadmap) | Local/S3 storage | Phase 8 |
| **G. Documents** | Versioning, retention policy, soft delete, download audit logs | Missing | JuridicAI, Clerk | `Document`, `DocumentVersion`, `AuditLog` | Phase 8 / 12 |
| **H. Notes & Timeline** | Private & client-visible threaded notes, mentions, `CaseEvent` | Missing | Court Case Mgmt, Clerk (`issue_note`, `issue_event`) | `Case`, `CaseNote`, `CaseEvent` | Phase 7 / 8 |
| **I. Tasks & Workflow** | Task CRUD, priorities, comments, overdue detection, Kanban | Missing | JuridicAI (`dnd-kit`), Clerk (`issue_date`) | `Case`, `User` | Phase 8 |
| **J. Billing & Finance** | Fee structures, hourly/fixed invoices, items, taxes (INR) | Missing | LEXFLOW spec | `Client`, `Case`, `Invoice` | Phase 9 |
| **J. Billing & Finance** | Expenses, partial payments, balances, refunds, PDF invoice | Missing | LEXFLOW spec | `Invoice`, `Payment`, `Expense` | Phase 9 |
| **K. Integrations** | Modular Email/SMTP, MS Graph, SharePoint, Slack, Twilio, Webhooks | Missing | Clerk | BullMQ/Redis, Integration adapters | Phase 10 |
| **L. Contact & Intake** | Public contact form, intake forms, blacklist, duplicate check, conversion | Missing | Clerk (`intake`, `blacklist`), Court Case Mgmt (`contact`) | `ClientIntake`, `ContactBlacklist` | Phase 10 |
| **M. Dashboard & Analytics** | Real DB stats (cases, hearings, workload, revenue, collections) | Missing | JuridicAI, Court Case Mgmt | Core modules + Recharts | Phase 11 |
| **N. Notifications** | In-app & email reminders (hearings, deadlines, tasks, payments) | Missing | Clerk (`notify`), Court Case Mgmt (roadmap) | BullMQ + Redis | Phase 10 |
| **O. Search & Reports** | Global search, CSV/PDF reports (cases, hearings, billing, audit) | Missing | JuridicAI (`exports`), Court Case Mgmt (roadmap) | All modules | Phase 11 |
| **P. Audit & Security** | Immutable `AuditLog`, rate limits, CORS, CSRF, XSS, retention | Missing | JuridicAI, Court Case Mgmt | Middleware + `AuditLog` | Phase 5 / 12 |
| **AI Capabilities** | Document summarization, RAG search, hearing prep assistant | Missing | JuridicAI, LEXFLOW spec | Core stable + Human review | Phase 14 |
