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
├── docs/                   # Audit, Architecture, Schema, API, Env, Security & Roadmap docs
├── infra/                  # Docker Compose & deployment configs
├── scripts/                # Verification, seed & operational scripts
├── .github/workflows/      # CI/CD pipelines (added in later phases)
├── AGENTS.md               # Project-wide engineering rules for AI-assisted development
├── .env.example            # Environment variable template
├── .gitignore
├── README.md
└── LICENSE
```

---

## Documentation Index

### Audit & Reference Discovery
- [Project Audit](docs/PROJECT_AUDIT.md) — Current workspace, Git, toolchain, and gap audit.
- [Reference Analysis](docs/REFERENCE_ANALYSIS.md) — Forensic comparison of JuridicAI, AnikaLegal Clerk, and Court Case Management.
- [Reference Feature Inventory](docs/REFERENCE_FEATURE_INVENTORY.md) — Source-verified feature catalog across all 3 repos.
- [Feature Traceability Matrix](docs/FEATURE_TRACEABILITY_MATRIX.md) — `REF-001`..`REF-037` provenance & destination mapping.
- [Feature Gap Analysis](docs/FEATURE_GAP_ANALYSIS.md) — Real-world law firm gaps (conflict checks, billing, deadlines, client portal, approvals).

### Product, Architecture & Data
- [Project Overview](docs/PROJECT_OVERVIEW.md) — Vision, end-to-end flow, and Levels 1–4.
- [Product Requirements](docs/PRODUCT_REQUIREMENTS.md) — Comprehensive requirements across 16 functional domains.
- [User Roles](docs/USER_ROLES.md) — 8 roles & granular RBAC permission matrix.
- [Product Sitemap](docs/PRODUCT_SITEMAP.md) — Complete frontend UX sitemap, states, and role gating.
- [Architecture](docs/ARCHITECTURE.md) — Modular monolith monorepo, 6-file backend pattern, and async/integration boundaries.
- [Database Schema](docs/DATABASE_SCHEMA.md) — Normalized 42-entity PostgreSQL design, ER diagram, and Prisma excerpt.
- [API Blueprint](docs/API_BLUEPRINT.md) — `/api/v1/` endpoint inventory, permissions, validation, and dependency map.

### Security, Environment & Delivery
- [API Credential Register](docs/API_CREDENTIAL_REGISTER.md) — External integration credentials, limits, and local independence.
- [Environment Setup](docs/ENVIRONMENT_SETUP.md) — Local toolchain, `.env.example` inventory, and Docker setup.
- [Security Architecture](docs/SECURITY_ARCHITECTURE.md) — Defense-in-depth, tenant isolation, and upload/audit security.
- [Threat Model](docs/THREAT_MODEL.md) — 13 threat vectors, mitigations, and verification tests.
- [Data Privacy](docs/DATA_PRIVACY.md) — Synthetic-data mandate, PII reveal, consent, and DPDP readiness.
- [Test Strategy](docs/TEST_STRATEGY.md) & [Test Report](docs/TEST_REPORT.md) — 12-layer QA plan and current baseline.
- [Implementation Roadmap](docs/IMPLEMENTATION_ROADMAP.md) — Levels 1–4 and Phases 0–14 execution plan.

---

## Development Rules & Data Privacy

- All contributors and AI agents must follow [AGENTS.md](AGENTS.md).
- **Synthetic Data Only**: During development and public demonstrations, use strictly fictional client names, phone numbers, and case details. Real legal records require production-grade encryption, backups, access audits, and legal compliance verification.

---

## License

This project is licensed under the [MIT License](LICENSE).
