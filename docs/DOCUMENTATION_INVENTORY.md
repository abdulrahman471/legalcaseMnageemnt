# Documentation Inventory — LEXFLOW

**Audit Timestamp**: 2026-12-22  
**Project Repository**: `https://github.com/abdulrahman471/legalcaseMnageemnt`

---

## 1. Existing Documents Inventory

| Document | Path | Size (Bytes) | Last Modified (Local) | Purpose & Status |
| --- | --- | --- | --- | --- |
| Project Audit | `docs/PROJECT_AUDIT.md` | 5,837 | 2026-12-17 22:22 | Workspace, Git, toolchain, and gap audit (Finalized) |
| Reference Analysis | `docs/REFERENCE_ANALYSIS.md` | 8,173 | 2026-12-17 21:17 | Forensic comparison of JuridicAI, AnikaLegal Clerk, Court Case Mgmt (Finalized) |
| Reference Feature Inventory | `docs/REFERENCE_FEATURE_INVENTORY.md` | 11,397 | 2026-12-17 22:22 | 45 source-evidenced features (`REF-J01`–`J15`, `REF-K01`–`K19`, `REF-C01`–`C11`) (Finalized) |
| Feature Traceability Matrix | `docs/FEATURE_TRACEABILITY_MATRIX.md` | 19,724 | 2026-12-17 22:22 | 50 `REF-*` + 17 `LEX-*` mappings with `P0`–`P3` priorities & acceptance criteria (Finalized) |
| Feature Gap Analysis | `docs/FEATURE_GAP_ANALYSIS.md` | — | Updated in Gate 2 | 11 structured 12-point gap specs (`GAP-01`–`GAP-11`) |
| Project Overview | `docs/PROJECT_OVERVIEW.md` | 2,325 | 2026-12-17 21:17 | Vision, India-first scope, end-to-end flow, Levels 1–4 |
| Product Requirements | `docs/PRODUCT_REQUIREMENTS.md` | — | Updated in Gate 2 | 29 atomic `REQ-*` specs, 19 user journeys, business rules, NFRs, 9 open decisions |
| User Roles | `docs/USER_ROLES.md` | — | Updated in Gate 2 | 14 roles across 5 tiers & granular RBAC permission matrix |
| Product Sitemap | `docs/PRODUCT_SITEMAP.md` | — | Updated in Gate 2 | 18 frontend areas, routes, role gating, loading/empty/error states |
| Architecture | `docs/ARCHITECTURE.md` | — | Updated in Stage 1 | Modular monolith, stack evaluation, 8 Mermaid diagrams, 12 `Proposed` ADRs, cross-check |
| Database Schema | `docs/DATABASE_SCHEMA.md` | — | Finalized in Stage 1 | 54 PostgreSQL entities designed (33 implemented in Release 1 — `backend/prisma/schema.prisma`), composite tenant FKs, triggers, ER diagram, Prisma strategy |
| API Blueprint | `docs/API_BLUEPRINT.md` | — | Finalized in Stage 1 | `/api/v1/` endpoint inventory, envelopes, pagination, idempotency, Client Portal isolation |
| API Credential Register | `docs/API_CREDENTIAL_REGISTER.md` | 4,675 | 2026-12-17 21:17 | External integration credentials, limits, local alternatives, failure handling |
| Environment Setup | `docs/ENVIRONMENT_SETUP.md` | — | Finalized in Stage 1 | Node v24, pnpm workspaces, PG/Prisma/Docker setup, local storage, Redis R2, troubleshooting |
| Security Architecture | `docs/SECURITY_ARCHITECTURE.md` | — | Finalized in Stage 1 | 15 planned security control domains mapped to `REQ-*` and `THR-*` |
| Threat Model | `docs/THREAT_MODEL.md` | — | Finalized in Stage 1 | 12 structured threats (`THR-01`–`THR-12`) with risk, mitigations & verification tests |
| Data Privacy | `docs/DATA_PRIVACY.md` | — | Finalized in Stage 1 | Data categories, retention, legal holds, AI restrictions & compliance disclaimer |
| Test Strategy | `docs/TEST_STRATEGY.md` | — | Finalized in Stage 1 | 14 test categories with negative authorization tests & measurable acceptance criteria |
| Test Report | `docs/TEST_REPORT.md` | — | 2026-12-22 | Refreshed 2026-12-22: Release 1 results (backend 79/79, Playwright E2E 8/8); replaces the 2026-12-17 baseline |
| Implementation Roadmap | `docs/IMPLEMENTATION_ROADMAP.md` | 3,504 | 2026-12-17 21:17 | Levels 1–4 & Phases 0–14 execution plan |
| LegalTech Repository Research | `docs/research/LEGALTECH_REPOSITORY_RESEARCH.md` | — | 2026-12-22 | 13 repositories: matrix, licences, security findings, ideas-only adoption (extends Reference Analysis) |
| Indian Legal Source Register | `docs/research/INDIAN_LEGAL_SOURCE_REGISTER.md` | — | 2026-12-22 | Official eCourts/NJDG/SCR sources, CNR structure, DPDP 2023/2025 timeline, BSA s.63, product rules, unverified items |
| Real-World Workflows | `docs/product/REAL_WORLD_WORKFLOWS.md` | — | 2026-12-22 | Workflows A–N mapped to API, DB, permissions, audit, gaps |
| Scenario Catalog | `docs/product/SCENARIO_CATALOG.md` | — | 2026-12-22 | 36 normal/edge/failure scenarios with evidence-based status |
| FAQ | `docs/product/FAQ.md` | — | 2026-12-22 | Advocates, admins, staff, clients, support — current behaviour only; planned items labelled |
| Security & Privacy Requirements | `docs/security/SECURITY_AND_PRIVACY_REQUIREMENTS.md` | — | 2026-12-22 | Verified controls C-01…C-18, gaps SEC-GAP-01…10, DPDP mapping, incident minimum, release gates |
| Release 1 Acceptance Criteria | `docs/testing/RELEASE_1_ACCEPTANCE_CRITERIA.md` | — | 2026-12-22 | Definition of done, per-module criteria with dated evidence, exit checklist |
| Implementation Backlog | `docs/roadmap/IMPLEMENTATION_BACKLOG.md` | — | 2026-12-22 | **Authoritative prioritized backlog**; Master phases 0–10 ↔ Releases 1–4 crosswalk; 54 designed vs 33 built entities |
| Backup & Restore Runbook | `docs/operations/BACKUP_AND_RESTORE_RUNBOOK.md` | — | 2026-12-22 | PostgreSQL + document-vault backup, restore drill (`scripts/db-restore-drill.sh`), drill log (BL-OPS-01) |
| OpenAPI document | `docs/api/openapi.json` | — | 2026-12-22 | Generated from route definitions (`export-openapi`); current: 112 operations / 84 paths, matches the code |

---

## 2. Missing / Pending Artifacts (Scheduled for Later Phases)

- **Backup & restore runbook**: written as `docs/operations/BACKUP_AND_RESTORE_RUNBOOK.md` (2026-12-22). Hosted production backup / PITR remains BL-R4-06.
- **`.github/workflows/ci.yml`**: workflow exists (written 2026-12-22) but has not yet run on GitHub.

---

## 3. Document Dependency Graph

```text
REFERENCE_ANALYSIS.md -> REFERENCE_FEATURE_INVENTORY.md -> FEATURE_TRACEABILITY_MATRIX.md
                                                                    |
FEATURE_GAP_ANALYSIS.md --------------------------------------------+--> PRODUCT_REQUIREMENTS.md
                                                                                |
USER_ROLES.md + PRODUCT_SITEMAP.md <--------------------------------------------+
        |                                                                       |
        v                                                                       v
ARCHITECTURE.md + SECURITY_ARCHITECTURE.md + THREAT_MODEL.md ---------> DATABASE_SCHEMA.md -> API_BLUEPRINT.md
                                                                                                    |
                                                                                                    v
                                                                                    IMPLEMENTATION_ROADMAP.md + TEST_STRATEGY.md
```

---

## 4. Resolved Conflicts & Open Decisions

### Resolved Conflicts
1. **Priority Alignment**: `FEATURE_TRACEABILITY_MATRIX.md` and `PRODUCT_REQUIREMENTS.md` aligned to the Section 8 baseline (`P0`: Auth, Tenant Isolation, RBAC, Users, Clients, Lawyers/Staff, Cases/Parties, Audit; `P1`: Courts, Hearings, Deadlines, Documents, Tasks, Search, Notifications, Dashboard; `P2`: Intake, Conflict Checks, Billing/Invoices/Payments/Expenses, Reports/Exports, Client Comms; `P3`: Client Portal, Doc Approval/Versioning, Multi-office Branches, Advanced Analytics, External Integrations, Legal Research, AI).
2. **Reference Attribution**: Corrected `REF-004` (refresh rotation is LEXFLOW-added), `REF-008` (PDF export is LEXFLOW-added), and `REF-C09`/`C10`/`C11` (schema-only/stubs/roadmap).

### Open Product Decisions (Do Not Assume Without Firm Confirmation)
1. **Invoice Numbering & GST Configuration**: Should invoice prefixes (`INV-FY26-0001`) and GST SAC/rate defaults be configurable per `Organization` in Phase 9? *(Recommended: Yes, org-level settings.)*
2. **Online Payment Gateway**: Which Indian payment provider (e.g., Razorpay) will be supported if online invoice checkout is enabled in Phase 9/10? *(Core manual payment recording works with zero gateway keys.)*
3. **AI Provider (Phase 14)**: Which LLM/embedding provider will be used for RAG & summarization once core modules are stable? *(Deferred to Phase 14.)*
