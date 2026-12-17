# LEXFLOW — Legal Case & Law Firm Management System

> **Status**: Phase 1 — Repository & Architecture Foundation  
> **Target Domain**: Indian law firms and courts (with multi-tenant architecture and extensible role support for broader legal professionals and court workflows in future phases).

**LEXFLOW** is a full-stack law firm and legal case management platform built to unify client intake, case lifecycles, advocate assignments, court hearing tracking, document management, billing, tasks, and audit logging in one connected system.

---

## Problem Statement

Many legal practices rely on fragmented spreadsheets, chat threads, paper diaries, and disconnected drives to track court dates, client records, case filings, and fee invoices. This leads to missed hearing updates, inconsistent case timelines, poor visibility into lawyer workload, and weak access controls over sensitive legal files.

LEXFLOW replaces fragmented tracking with a single relational, role-aware platform tailored to Indian legal workflows (District Courts, High Courts, Supreme Court of India, Tribunals, CNR/case numbers, next hearing dates, and INR billing).

---

## Core Application Modules

1. **Dashboard** — Active cases, upcoming hearings, pending tasks, revenue metrics, and recent firm activity.
2. **Client Management** — Client profiles (individuals & corporate entities), KYC/contact details, and linked cases.
3. **Case Management** — Case registration, CNR/filing numbers, court & bench details, assigned advocates, case categories, stages, status, and limitation/filing deadlines.
4. **Lawyer & Staff Management** — Advocate profiles, bar council/enrolment metadata, staff roles, case assignments, and workload visibility.
5. **Hearing Management** — Cause-list/hearing scheduling, court hall & judge details, hearing outcomes/orders, next hearing dates, and reminders.
6. **Document Management** — Case-linked document upload, categorization (pleadings, vakalatnama, orders, evidence), preview, and controlled download.
7. **Billing & Payments** — Fee agreements, itemized invoices (INR), court/filing expenses, payments, and outstanding balances.
8. **Tasks & Notifications** — Task assignments, filing deadlines, hearing reminders, and activity notifications.
9. **Security & Audit** — Role-based access control (RBAC), organization-level tenant isolation, secure file access, and immutable audit logs.

---

## Technology Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React, TypeScript, Vite, Tailwind CSS, shadcn/ui, React Router, TanStack Query |
| **Backend** | Node.js, Express, TypeScript, Zod validation, JWT/RBAC |
| **Database** | PostgreSQL, Prisma ORM |
| **Supporting Infra (Later Phases)** | Redis (caching & background jobs), S3-compatible Object Storage, Vitest, Playwright, GitHub Actions |

---

## Repository Structure

```text
lexflow-legal-case-management/
├── frontend/               # React + TypeScript SPA (feature-based structure)
├── backend/                # Node.js + Express + Prisma modular REST API
├── docs/                   # Architecture, requirements, schema, security & roadmap docs
├── .github/workflows/      # CI/CD pipelines (added in later phases)
├── AGENTS.md               # Project-wide engineering rules for AI-assisted development
├── .env.example            # Environment variable template
├── .gitignore
├── README.md
└── LICENSE
```

---

## Documentation Index

- [Project Overview](docs/PROJECT_OVERVIEW.md) — Vision, inspirations, domain scope, and module connectivity.
- [Requirements](docs/REQUIREMENTS.md) — Functional and non-functional requirements across all 9 modules.
- [Architecture](docs/ARCHITECTURE.md) — System boundaries, backend 6-file module pattern, frontend feature layout, and multi-tenancy.
- [Database Schema](docs/DATABASE_SCHEMA.md) — Conceptual ER relationships, core entities, tenant isolation, and auditability rules.
- [API Documentation](docs/API_DOCUMENTATION.md) — REST conventions, error envelope, auth headers, and planned endpoints.
- [Security](docs/SECURITY.md) — Authentication, RBAC, tenant isolation, document protection, and synthetic-data policy.
- [User Roles](docs/USER_ROLES.md) — Firm roles, permissions matrix, and future external/court role extensibility.
- [Roadmap](docs/ROADMAP.md) — Phased implementation plan from Phase 1 (Foundation) to Phase 9 (AI Integration).

---

## Development Rules & Data Privacy

- All contributors and AI agents must follow [AGENTS.md](AGENTS.md).
- **Synthetic Data Only**: During development and public demonstrations, use strictly fictional client names, phone numbers, and case details. Real legal records require production-grade encryption, backups, access audits, and legal compliance verification.

---

## License

This project is licensed under the [MIT License](LICENSE).
