# LEXFLOW — Extended capabilities 51–110

> **Status date:** 2026-12-22. These 60 capabilities extend [ENTERPRISE_FEATURE_MATRIX.md](ENTERPRISE_FEATURE_MATRIX.md) (1–50). The statuses, foundations, priorities and phases follow the same rules.
>
> **Phases:**
> - **A:** Release 1.1 pilot.
> - **B:** Release 2, practice operations.
> - **C:** Release 3, intelligence.
> - **D:** Release 4, enterprise.
> - **S:** specialist editions. These are practice-area packages, sold or enabled per firm.
>
> ★ marks the 12 capabilities chosen for commercial value.
>
> No capability in this file is complete. A capability is PARTIALLY_IMPLEMENTED only where a named, tested part exists.

## 1. Build principles for 51–110

1. **No empty tables.** A migration for a capability is written when the capability is built, with RLS, composite foreign keys, grants and a reviewer pass. Unused tables add risk without value.
2. **Reuse before adding.** Four generic building blocks serve most of these 60 capabilities. Each is built once:
   - **Obligation**: a dated duty with an owner, evidence and a completion record. It serves 54, 55, 57, 60, 63, 82, 89 and 108.
   - **Register entry**: a typed, append-only record with an attachment, such as a receipt, a custody event or a deposit. It serves 53, 68, 83, 90, 92, 94 and 104.
   - **Bundle**: an ordered, numbered set of document versions with an index. It serves 52, 67 and 84.
   - **Practice profile**: configurable fields, stages and checklists per practice area. It serves 51, 71–80 and 103.
3. **Money stays in its own ledger.** Capabilities 91–100 sit on a double-entry ledger built after billing (feature 15), never on case tables. Trust money is never mixed with firm money.
4. **External data only through authorised channels.** No scraping of court portals. Cause lists come from imported files or a licensed feed.

## 2. Matrix

### A. Court operations and judicial procedures

| # | Capability | Status | Existing foundation | Priority · Phase | Depends on / external |
|---|---|---|---|---|---|
| 51 | Court & Tribunal Rule Profiles | NOT_IMPLEMENTED | `Court` master with type, state and halls (`courts` module) | P2 · B | Practice profile; rules verified by advocates |
| 52 ★ | E-Filing Package Builder | NOT_IMPLEMENTED | Document versions, categories | P1 · B | Bundle; PDF merging (dependency approval, as for feature 36); no e-filing portal API |
| 53 | Filing Acknowledgement Registry | PARTIALLY_IMPLEMENTED: filings tracked as obligations of type `FILING` with a reference (diary or filing number), due date, owner and proof document. No dedicated acknowledgement fields such as stamp or receipt numbers | Documents (category `NOTICE`/`OTHER`), case timeline | P1 · A | Register entry |
| 54 ★ | Registry Objection Resolution | PARTIALLY_IMPLEMENTED: objections tracked as `REGISTRY_OBJECTION` obligations with reference, cure date, owner, proof of re-filing, overdue alerts. No defect-code library or re-filing cycle count | Tasks with due dates, case events | **P1 · A** | Obligation |
| 55 | Service of Process Management | PARTIALLY_IMPLEMENTED: `SERVICE_OF_PROCESS` obligations with owner, due date and proof (e.g. AD card). Not yet per party or per mode of service | Parties (`CaseParty`), hearings | P1 · B | Obligation |
| 56 | Process Server Management | NOT_IMPLEMENTED | Team members, tasks | P2 · B | 55 |
| 57 | Certified Copy Management | PARTIALLY_IMPLEMENTED: `CERTIFIED_COPY` obligations with application reference, due date, proof. No fee ledger or limitation-period link | Hearing outcomes, documents | P2 · B | Obligation; ledger for fees |
| 58 | Court Fee & Stamp Duty Calculator | NOT_IMPLEMENTED | — | P2 · B | State-wise schedules verified by advocates; output marked "check before filing" |
| 59 ★ | Cause List Reconciliation | NOT_IMPLEMENTED | Daily board, `causeListItemNo`, court and hall on hearings (`e2e/real-use.spec.ts`) | **P1 · A** | Imported cause-list file (CSV or PDF text); licensed feed later |
| 60 ★ | Operative Order Compliance Register | VERIFIED_COMPLETE (manual entry): directions per matter with order date, due date, owner, comply or waive with a note or proof, reopen, firm-wide register with overdue/mine filters, overdue alerts in insights. Evidence: `backend/test/obligations.test.ts` (7), `frontend/e2e/compliance.spec.ts`. Directions are typed in; they are not read from the order automatically | Hearing outcomes, tasks, insights rules | **P1 · A** | Obligation |

### B. Advanced litigation and courtroom evidence

| # | Capability | Status | Existing foundation | Priority · Phase | Depends on / external |
|---|---|---|---|---|---|
| 61 | Pleading Issue Matrix | NOT_IMPLEMENTED | Document passages with page references (`document_chunks`) | P2 · C | 36 |
| 62 ★ | Admission & Denial Matrix | NOT_IMPLEMENTED | Same, plus parties | P1 · B | 61 (shared grid) |
| 63 | Discovery & Interrogatory Management | NOT_IMPLEMENTED | Tasks, documents | P2 · B | Obligation |
| 64 | Witness Availability Management | NOT_IMPLEMENTED | Parties, hearings, calendar | P2 · B | — |
| 65 | Witness Statement Approval | NOT_IMPLEMENTED | Document versions, AI-answer approval pattern | P2 · B | 18 (general approvals) |
| 66 | Expert Witness Management | NOT_IMPLEMENTED | Parties | P3 · B | 64 |
| 67 ★ | Trial Exhibit Bundle Generator | NOT_IMPLEMENTED | Document versions | P1 · B | Bundle; PDF stamping (dependency approval) |
| 68 ★ | Evidence Chain-of-Custody | NOT_IMPLEMENTED | Append-only `document_access_logs`, SHA-256 at upload | P1 · B | Register entry (append-only trigger) |
| 69 | Evidence Authenticity Verification | PARTIALLY_IMPLEMENTED | SHA-256 stored at upload (`documents.service.ts`) but never re-verified (DOC-HASH) | P1 · B | Verify on download plus a certificate export |
| 70 | Audio/Video Transcript Alignment | NOT_IMPLEMENTED | — | P3 · C | Speech provider or self-hosted model (external) |

### C. Specialist practice editions (practice profile + domain records)

| # | Edition | Status | Foundation | Priority · Phase |
|---|---|---|---|---|
| 71 | Criminal Litigation (bail, remand, surety, charge sheet) | NOT_IMPLEMENTED | Case category `CRIMINAL`, hearings | P2 · S |
| 72 | Family Law (maintenance, custody, visitation) | NOT_IMPLEMENTED | Parties, hearings | P3 · S |
| 73 ★ | Property & Title Litigation (title chain, encumbrances, land records) | NOT_IMPLEMENTED | Documents, chronology | P2 · S |
| 74 | Employment & Labour | NOT_IMPLEMENTED | — | P3 · S |
| 75 | Tax Litigation (demands, appeals, stays) | NOT_IMPLEMENTED | Tribunals in court master | P3 · S |
| 76 | Intellectual Property (oppositions, infringement) | NOT_IMPLEMENTED | — | P3 · S |
| 77 ★ | Insolvency & Restructuring (claims, CoC voting, resolution plans) | NOT_IMPLEMENTED | — | P2 · S |
| 78 | Arbitration Management | NOT_IMPLEMENTED | Hearings (non-court venue needed) | P3 · S |
| 79 | Consumer Disputes | NOT_IMPLEMENTED | Court master (commissions) | P3 · S |
| 80 | Insurance Litigation | NOT_IMPLEMENTED | — | P3 · S |

### D. Client, external counsel and third parties

| # | Capability | Status | Existing foundation | Priority · Phase | Depends on / external |
|---|---|---|---|---|---|
| 81 | Beneficial Ownership Registry | NOT_IMPLEMENTED | Organisation clients | P3 · D | — |
| 82 | Continuous Client KYC | NOT_IMPLEMENTED | Encrypted PAN, consent flag | P2 · B | Obligation; KYC provider optional (external) |
| 83 | Authority & Power of Attorney Registry | NOT_IMPLEMENTED | Vakalatnama document category | P2 · B | Register entry |
| 84 ★ | Multi-Party Legal Data Rooms | NOT_IMPLEMENTED | Document visibility, matter access, audit | P2 · D | External-user identity (46), MFA (25) |
| 85 | Co-Counsel Collaboration | NOT_IMPLEMENTED | Team assignment, handover | P2 · B | 84 |
| 86 | Translation & Interpreter Management | NOT_IMPLEMENTED | Document versions | P3 · B | — |
| 87 | Client Grievance Management | NOT_IMPLEMENTED | — | P3 · B | Obligation |
| 88 | Engagement Scope Control | NOT_IMPLEMENTED | — | P2 · B | 15 (billing) |
| 89 | Client Document Collection Campaigns | NOT_IMPLEMENTED | Record check (missing information) | P2 · B | Client portal (46), email |
| 90 | Communication Consent Registry | NOT_IMPLEMENTED | `Client.consentRecorded` flag only | P1 · B | Register entry; needed before WhatsApp (35) |

### E. Legal finance and commercial operations (after billing, feature 15)

| # | Capability | Status | Priority · Phase | Notes |
|---|---|---|---|---|
| 91 ★ | Client Trust Accounting | NOT_IMPLEMENTED | P2 · B | Separate ledger and reconciliation; Bar Council and State rules to be confirmed by you |
| 92 | Court Deposits & Security Registry | NOT_IMPLEMENTED | P2 · B | Register entry plus ledger |
| 93 | Litigation Disbursement Management | NOT_IMPLEMENTED | P1 · B | With billing |
| 94 | Court-Awarded Cost Recovery | NOT_IMPLEMENTED | P2 · B | Hearing outcome → receivable |
| 95 | Alternative Fee Agreements | NOT_IMPLEMENTED | P2 · B | Within Bar Council limits on fees |
| 96 | External Counsel Invoice Audit | NOT_IMPLEMENTED | P3 · D | Corporate legal teams |
| 97 | Matter Budget Variance Control | NOT_IMPLEMENTED | P3 · B | Needs 14 (time) and 93 |
| 98 | Multi-Payer Allocation | NOT_IMPLEMENTED | P3 · D | — |
| 99 | India Tax-Ready Billing Reports (GST/TDS) | NOT_IMPLEMENTED | P1 · B | Exports for a chartered accountant; not tax advice |
| 100 | Settlement Proceeds Distribution | NOT_IMPLEMENTED | P3 · B | Trust ledger (91) |

### F. Platform, data governance and usability

| # | Capability | Status | Existing foundation | Priority · Phase |
|---|---|---|---|---|
| 101 ★ | Legacy Data Migration Workbench | NOT_IMPLEMENTED | Zod validation, duplicate checks, owner JSON export | **P1 · A** (CSV/Excel clients and matters first) |
| 102 | Duplicate Record Resolution | PARTIALLY_IMPLEMENTED | Duplicate **detection** for clients and CNR (`real-use.test.ts`); no merge | P2 · B |
| 103 | Tenant Custom Data Models | NOT_IMPLEMENTED | — | P2 · D (practice profile) |
| 104 | Data Provenance & Import Lineage | NOT_IMPLEMENTED | Audit log | P1 · A (with 101) |
| 105 | Multilingual Interface & Legal Glossary | NOT_IMPLEMENTED | — | P2 · B (Hindi first) |
| 106 | Accessibility Framework | PARTIALLY_IMPLEMENTED | Labelled controls and roles, exercised by every E2E selector; no automated accessibility audit | P2 · B |
| 107 | Offline Encrypted Workspace | NOT_IMPLEMENTED | — | P3 · D (needs 42) |
| 108 | Records Retention & Disposal | NOT_IMPLEMENTED | `retentionDays`, `retentionUntil` columns, unused (RET-04/05/06) | **P1 · A** (with 47) |
| 109 | Privacy Rights Request Centre (DPDP) | NOT_IMPLEMENTED | Owner export, PAN reveal audit | P1 · B |
| 110 | Training & Sandbox Environments | PARTIALLY_IMPLEMENTED | Synthetic seed (two fictional firms), `lexflow_preview` scratch DB; no per-tenant sandbox | P2 · B |

**Totals for 51–110 (updated 2026-12-22 after the obligation register):** VERIFIED_COMPLETE **1** (60) · PARTIALLY_IMPLEMENTED **8** (53, 54, 55, 57, 69, 102, 106, 110) · NOT_IMPLEMENTED **51**. Parts of 52, 58, 70, 82 and 84 also need an external dependency or approval, named in the tables.

## 3. Database plan (written now, migrated when each capability is built)

PostgreSQL 17 with RLS is sufficient for all 110 capabilities. Nothing here needs a different database. Storage needs grow mainly in object storage (files), not in PostgreSQL.

| Building block | Tables (all tenant-scoped, forced RLS, composite FKs to the matter) | Serves |
|---|---|---|
| Obligation | `obligations` (source: order/objection/request…, owner, due, status), `obligation_evidence` (document version link), completion recorded in `case_events` | 54, 55, 57, 60, 63, 82, 87, 89, 108 |
| Register entry | `register_entries` (type, matter, payload JSON validated by Zod per type, attachment), append-only trigger | 53, 68, 83, 90, 92, 94, 104 |
| Bundle | `bundles`, `bundle_items` (ordered document versions, exhibit numbers), generated file stored as a document version | 52, 67, 84 |
| Practice profile | `practice_profiles`, `custom_field_defs`, `custom_field_values` (typed, indexed) | 51, 71–80, 103 |
| Ledger | `ledger_accounts` (firm/trust separated), `ledger_entries` (double entry, immutable), `invoices`, `receipts` | 15, 91–100 |
| Import | `import_jobs`, `import_rows` (mapping, outcome, lineage) | 101, 102, 104 |

**Scale notes for later:**
- Partition `audit_logs` and `case_events` by month above about 50 million rows.
- `document_chunks` grows with document text and is the largest table. Keep its full-text index, and add `pgvector` only when semantic search is approved.
- Read replicas are not needed for a pilot.

## 4. Recommended build order (no external accounts needed)

1. **Phase A, next:**
   - fix the broken workflows (CASE-CLIENT, TASK-ARCH, UNASSIGN-01);
   - build the Obligation block → **60 Operative Order Compliance**, **54 Registry Objections**, **53 Filing Acknowledgements**;
   - **59 Cause List Reconciliation** from an imported CSV;
   - **101/104** import of clients and matters from CSV;
   - **108** retention and legal hold.
2. **Phase B:**
   - billing and the ledger (15, 93, 99), then **91** trust accounting;
   - the Bundle block → **67** exhibit bundles and **52** e-filing packages, once PDF dependencies are approved;
   - **62** admission/denial matrix;
   - **68/69** chain of custody and hash verification;
   - **90** consent registry.
3. **Editions (S):** **73** property and **77** insolvency first, on the practice-profile block.
