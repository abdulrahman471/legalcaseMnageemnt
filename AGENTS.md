# LEXFLOW — AI Agent Development Rules & Architecture Contract

> **Scope**: Project-wide engineering rules for AI coding agents and contributors working on `lexflow-legal-case-management`.
> **Confirmed Configuration**:
> - **Target Legal System**: Indian law firms and courts (District & Sessions Courts, High Courts, Supreme Court of India, Tribunals; CNR/case numbering, court halls/benches, INR billing).
> - **Target Users**: Law firm owners, advocates/lawyers, and legal staff primarily; designed with clean role and tenant abstractions to support external legal professionals and court administration workflows in future phases.
> - **Data Policy**: Use **only synthetic/fictional data** in development, seeds, tests, and public demos. Never commit real client or case records.

---

## Core Project Development Rules

1. **Follow the approved project architecture.** Do not invent new top-level architectures or bypass module boundaries while generating code.
2. **Use TypeScript throughout frontend and backend.** Enforce strict typing (`strict: true`); avoid `any`.
3. **Use PostgreSQL with Prisma ORM.** All relational data, migrations, transactions, and constraints live in `backend/prisma/`.
4. **Keep frontend and backend separate.** `frontend/` and `backend/` communicate strictly via versioned REST JSON APIs over HTTPS.
5. **Follow modular architecture.**
   - Backend modules under `backend/src/modules/<module>/` follow the 6-file pattern:
     - `<name>.routes.ts` — API endpoints and route-level middleware
     - `<name>.controller.ts` — HTTP request parsing and response formatting only
     - `<name>.service.ts` — Business logic, authorization checks, and transaction orchestration
     - `<name>.repository.ts` — Prisma database queries and persistence
     - `<name>.validation.ts` — Zod schemas for request params, query, and body
     - `<name>.types.ts` — TypeScript DTOs and domain interfaces
   - Frontend features under `frontend/src/features/<feature>/` own their UI components, hooks, API clients, and types.
6. **Never put database logic inside controllers.** Controllers must delegate to services, and services must delegate persistence to repositories.
7. **Validate all incoming API requests.** Every endpoint must validate params, query strings, and request bodies with Zod before reaching business logic.
8. **Implement authentication and authorization.** Every protected endpoint must verify identity (JWT/session), enforce RBAC permissions, and scope queries by `organizationId` (tenant isolation).
9. **Never expose secrets in source code.** Use environment variables documented in `.env.example`; never commit `.env` files, credentials, or private keys.
10. **Write reusable components.** Keep shared UI primitives in `frontend/src/components/` and shared backend utilities in `backend/src/shared/`.
11. **Handle errors consistently.** Use centralized error classes and Express error-handling middleware returning a uniform JSON error envelope.
12. **Do not implement unapproved features.** Stick to the current development phase in `docs/IMPLEMENTATION_ROADMAP.md` and ask before adding unscheduled dependencies or modules.
13. **Update documentation when architecture changes.** Keep `docs/` (`DATABASE_SCHEMA.md`, `API_BLUEPRINT.md`, `ARCHITECTURE.md`, `USER_ROLES.md`, `FEATURE_TRACEABILITY_MATRIX.md`, `IMPLEMENTATION_ROADMAP.md`) in sync with code changes.
14. **Test changes before marking a feature complete.** Verify API endpoints, validation, tenant isolation, and UI flows before merging a feature branch into `develop`.

---

## Module Development Cycle

For every module, follow this sequence:
1. Understand the requirement (`docs/PRODUCT_REQUIREMENTS.md`, `docs/PRODUCT_SITEMAP.md` & `docs/USER_ROLES.md`).
2. Plan the module and identify database changes (`docs/DATABASE_SCHEMA.md` & `docs/API_BLUEPRINT.md`).
3. Update Prisma schema and create a migration (from Phase 3 onward).
4. Implement backend (`types` -> `validation` -> `repository` -> `service` -> `controller` -> `routes`) and register routes.
5. Implement frontend (`types` -> API hooks -> UI components -> routes).
6. Review generated code against these rules.
7. Run the application and automated tests.
8. Fix bugs, update docs if needed, and commit on the appropriate `feature/*` branch.

---

## Git & Branching Workflow

- `main`: Stable, release-ready snapshots.
- `develop`: Active integration branch.
- `feature/<module-name>`: Feature branches (e.g., `feature/authentication`, `feature/client-management`).
- Test features thoroughly before merging into `develop`.
