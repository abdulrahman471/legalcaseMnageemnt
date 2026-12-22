# LEXFLOW — Master implementation matrix (227 requirements)

**Date:** 2026-12-22 · **Code measured:** commit `b4024ff` on `feat/release-1-mvp` (clean tree; paused billing work stashed, not counted).
**Update 2026-12-23:** rows 14, 105, 106, 107 and 110 were re-rated against the uncommitted working tree on top of `47684c7`. The billing backend and the conflict search are built and covered by backend tests; their web UI is in progress. They are rated *Partially implemented* until the UI exists and the work is committed. The totals below include this change.
**Denominator:** the 227 requirements of the LEXFLOW Master Development Blueprint (1–207, plus 208–227 added in the master execution programme). Each row has exactly one status.

**Status rules.**
- *Implemented and verified* means the code exists AND an automated test that was run today covers its core. Minor gaps are named in the row.
- *Implemented, unverified* means the code exists but no test covers it, or it runs only against a stand-in (for example the AI fake provider).
- A model or page alone never counts.

**Generated** from a single table, so the counts are computed from the rows.

## Totals (of 227)

| Status | Count |
|---|---|
| Implemented and verified | 14 |
| Implemented, unverified | 9 |
| Partially implemented | 60 |
| Implemented but broken | 1 |
| Not implemented | 123 |
| Blocked (external) | 14 |
| Not currently justified | 6 |
| **Total** | **227** |

Priority counts of the rows not yet verified: P0 3 · P1 63 · P2 79 · P3 52 · P4 16.

## By group

| Group | Verified | Unverified | Partial | Broken | Not impl. | Blocked | Not justified |
|---|---|---|---|---|---|---|---|
| 1. Case & matter management | 1 | 0 | 7 | 0 | 2 | 0 | 0 |
| 2. Client intake, CRM & identity | 0 | 0 | 3 | 0 | 7 | 0 | 0 |
| 3. Courts, hearings & filing | 2 | 0 | 4 | 0 | 5 | 1 | 0 |
| 4. Litigation & dispute management | 1 | 0 | 0 | 0 | 10 | 0 | 0 |
| 5. Documents, evidence & records | 1 | 0 | 2 | 0 | 8 | 2 | 0 |
| 6. Legal research & knowledge | 0 | 0 | 1 | 0 | 6 | 2 | 0 |
| 7. AI, agents & intelligent workflows | 3 | 4 | 4 | 0 | 5 | 0 | 0 |
| 8. Specialist practice editions | 0 | 0 | 0 | 0 | 11 | 0 | 0 |
| 9. Communication, portal & collaboration | 0 | 0 | 2 | 0 | 8 | 2 | 0 |
| 10. Legal finance & accounting | 0 | 0 | 4 | 0 | 7 | 1 | 1 |
| 11. Firm & workforce operations | 1 | 0 | 2 | 0 | 4 | 0 | 2 |
| 12. Enterprise identity, access & security | 3 | 0 | 4 | 0 | 6 | 1 | 0 |
| 13. Privacy, records & compliance | 0 | 0 | 2 | 0 | 7 | 1 | 0 |
| 14. Integrations, APIs & automation | 0 | 1 | 3 | 0 | 5 | 2 | 1 |
| 15. Reporting & analytics | 1 | 0 | 4 | 0 | 4 | 0 | 0 |
| 16. Mobile, accessibility & UX | 0 | 3 | 1 | 0 | 5 | 0 | 0 |
| 17. Engineering quality, DevSecOps & reliability | 1 | 1 | 10 | 1 | 3 | 1 | 0 |
| 18. Customer readiness & launch | 0 | 0 | 1 | 0 | 7 | 1 | 1 |
| 19. Continuity, governance & platform hygiene (added 208–227) | 0 | 0 | 6 | 0 | 13 | 0 | 1 |

Priorities: **P0** fix and secure what exists · **P1** essential legal workflows (LEXFLOW 1.0) · **P2** premium AI, litigation, automation · **P3** enterprise and specialist editions · **P4** commercial launch and expansion.

## 1. Case & matter management

| # | Requirement | Status | Priority | Evidence / gap |
|---|---|---|---|---|
| 1 | Complete matter lifecycle | Partially implemented | P1 | Statuses, stages, closure checklist, archive/restore: `cases.routes.ts`, `closure-adjournment.test.ts`, `release1-ops.spec.ts`. Reopen-after-closure not separately tested |
| 2 | Linked matters | Not implemented | P1 | `CourtCaseReference` holds court numbers only; no case-to-case link (appeal, connected petition) |
| 3 | Advanced party management | Partially implemented | P1 | `CaseParty` with roles and opposing counsel (`cases.routes.ts` parties). No witness/representative records |
| 4 | Custom matter fields | Not implemented | P3 | — |
| 5 | Jurisdiction configuration | Partially implemented | P1 | Court directory: types, courts, locations, courtrooms (`courts` module, `courts:manage`). Stages/categories are fixed enums |
| 6 | Intelligent lawyer assignment | Partially implemented | P2 | Manual assignment + workload view (`lawyers.routes.ts`, `handover.test.ts`); no rule-based suggestion |
| 7 | Matter task management | Implemented and verified | P1 | `tasks` module (dependencies, comments, archived read-only): `documents-tasks.test.ts`, `workflow-fixes.test.ts`, `lifecycle.spec.ts` |
| 8 | Deadline intelligence | Partially implemented | P1 | Task due dates, obligations with due dates and overdue alerts (`obligations.test.ts`). No limitation-period calculation, no court holidays |
| 9 | Matter calendar | Partially implemented | P1 | Hearing calendar + `.ics` export (`hearings.routes.ts`, `real-use.spec.ts`). No meetings or internal events |
| 10 | Matter closure & archiving | Partially implemented | P1 | Closure checklist, outcome required, archive read-only (`closure-adjournment.test.ts`). No closure approval or retention rules |

## 2. Client intake, CRM & identity

| # | Requirement | Status | Priority | Evidence / gap |
|---|---|---|---|---|
| 11 | Legal CRM (leads, prospects) | Not implemented | P2 | No intake/lead model |
| 12 | Online client intake | Not implemented | P2 | — |
| 13 | Client KYC management | Partially implemented | P1 | PAN encrypted AES-256-GCM, masked, audited reveal (`pii-encryption.test.ts`); no verification/renewal tracking |
| 14 | Conflict-of-interest checks | Partially implemented | P1 | `POST /conflicts/check` (`conflicts` module, uncommitted) searches clients, client contacts and case parties with normalised name matching, rates `CONFLICT`/`REVIEW`/`CLEAR`, hides matters the caller cannot open, audits `conflict.check`, always returns an advocate-review disclaimer: `conflicts.test.ts` (9). No stored decision, no intake link; UI in progress |
| 15 | Corporate ownership mapping | Not implemented | P3 | — |
| 16 | Engagement management | Not implemented | P1 | No engagement letter / retainer records |
| 17 | Authority & power-of-attorney registry | Not implemented | P2 | — |
| 18 | Communication consent registry | Partially implemented | P1 | `clients.consentRecordedAt` flag only |
| 19 | Secure client document collection | Not implemented | P2 | Needs client portal (93) |
| 20 | Client grievance management | Not implemented | P3 | — |

## 3. Courts, hearings & filing

| # | Requirement | Status | Priority | Evidence / gap |
|---|---|---|---|---|
| 21 | Court & tribunal rule profiles | Not implemented | P2 | — |
| 22 | E-filing package builder | Not implemented | P2 | — |
| 23 | Court e-filing connectors | Blocked (external) | P3 | Needs authorised court service access |
| 24 | Filing acknowledgement registry | Partially implemented | P1 | Obligation kind `FILING` with reference and proof (`obligations` module) |
| 25 | Registry objection management | Partially implemented | P1 | Obligation kind `REGISTRY_OBJECTION`; no defect codes or re-filing cycles |
| 26 | Service of process management | Partially implemented | P1 | Obligation kind `SERVICE_OF_PROCESS`; not per party or mode |
| 27 | Process server management | Not implemented | P2 | — |
| 28 | Cause list import & reconciliation | Not implemented | P1 | Internal daily board exists (`real-use.spec.ts`); no import |
| 29 | Advanced hearing management | Implemented and verified | P1 | Court/hall/bench, outcomes, adjournment chain, double-booking guard (`cases-hearings.test.ts`, `closure-adjournment.test.ts`, `workflows.spec.ts`). Gap: participant/attendance UI (HEAR-PART) |
| 30 | Court direction tracker | Implemented and verified | P1 | Obligation register with owners, due dates, comply/waive, overdue alerts (`obligations.test.ts` 7, `compliance.spec.ts`). Manual entry |
| 31 | Certified copy management | Partially implemented | P2 | Obligation kind `CERTIFIED_COPY`; no fee tracking |
| 32 | Court fee & stamp duty tools | Not implemented | P2 | State-specific schedules would need verified sources |

## 4. Litigation & dispute management

| # | Requirement | Status | Priority | Evidence / gap |
|---|---|---|---|---|
| 33 | Pleading issue matrix | Not implemented | P2 | — |
| 34 | Admission & denial matrix | Not implemented | P2 | — |
| 35 | Discovery & interrogatories | Not implemented | P2 | — |
| 36 | Witness management | Not implemented | P2 | — |
| 37 | Expert witness management | Not implemented | P3 | — |
| 38 | Trial exhibit management | Not implemented | P2 | — |
| 39 | Deposition management | Not implemented | P3 | — |
| 40 | Settlement management | Not implemented | P2 | — |
| 41 | Court order compliance | Implemented and verified | P1 | Same register as 30 (`obligations` module, tests above) |
| 42 | Appeal & revision management | Not implemented | P1 | Depends on linked matters (2) and limitation dates (8) |
| 43 | Litigation cost & relief tracking | Not implemented | P2 | — |

## 5. Documents, evidence & records

| # | Requirement | Status | Priority | Evidence / gap |
|---|---|---|---|---|
| 44 | Enterprise document management | Implemented and verified | P1 | Upload checks, visibility (private/team/client), versions, delete/restore, download log, local/S3 (`documents-tasks.test.ts`, `document-versions.test.ts`, `release1-ops.spec.ts`). No folders (categories instead) |
| 45 | OCR pipeline | Blocked (external) | P1 | PDF/scan/image reading blocked on dependency approval (release-age rule); TXT/DOCX done (`extraction.test.ts`) |
| 46 | Document version comparison | Not implemented | P2 | — |
| 47 | Legal template library | Not implemented | P1 | — |
| 48 | Document automation studio | Not implemented | P2 | — |
| 49 | Electronic signature integration | Blocked (external) | P3 | Needs a signing provider account |
| 50 | Evidence register | Not implemented | P2 | — |
| 51 | Evidence chain-of-custody | Partially implemented | P2 | Append-only `document_access_logs`; no custody transfer events |
| 52 | Digital evidence hash verification | Partially implemented | P2 | SHA-256 recorded at upload; no re-verify action |
| 53 | Audio/video transcript alignment | Not implemented | P3 | — |
| 54 | Exhibit bundle export | Not implemented | P2 | — |
| 55 | Secure document redaction | Not implemented | P2 | — |
| 56 | Legal hold management | Not implemented | P1 | — |

## 6. Legal research & knowledge

| # | Requirement | Status | Priority | Evidence / gap |
|---|---|---|---|---|
| 57 | Legal research engine | Blocked (external) | P2 | Needs licensed legal databases |
| 58 | Citation verification | Partially implemented | P2 | AI answers are checked against record/document passages (`intelligence.test.ts`, `ai-assistant.test.ts`); no external law sources |
| 59 | Legal precedent library | Not implemented | P2 | — |
| 60 | Legal knowledge graph | Not implemented | P3 | — |
| 61 | Internal firm knowledge base | Not implemented | P2 | Case notes only |
| 62 | Source freshness tracking | Not implemented | P2 | — |
| 63 | Legal update monitoring | Blocked (external) | P3 | Needs a legal-update feed |
| 64 | Jurisdiction & citation database | Not implemented | P3 | — |
| 65 | Multilingual legal glossary | Not implemented | P3 | — |

## 7. AI, agents & intelligent workflows

| # | Requirement | Status | Priority | Evidence / gap |
|---|---|---|---|---|
| 66 | Matter memory | Not implemented | P2 | Each question is stateless by design |
| 67 | Automatic case chronology | Implemented and verified | P2 | From records and document text (`intelligence.test.ts`, `intelligence.spec.ts`) |
| 68 | Case risk intelligence | Partially implemented | P2 | "Needs attention" rules and record check (`insights.test.ts`) |
| 69 | Hearing preparation copilot | Implemented, unverified | P2 | `hearing_brief` drafts with citations, tested with a fake provider only; no AI key configured |
| 70 | Contract intelligence | Not implemented | P3 | — |
| 71 | Multi-agent legal workforce | Not implemented | P3 | — |
| 72 | AI task automation | Not implemented | P3 | — |
| 73 | Legal document summarisation | Implemented, unverified | P2 | Record summaries / document Q&A, fake provider only |
| 74 | Intelligent document extraction | Partially implemented | P2 | Dates for chronology; no party/amount/case-number extraction |
| 75 | Matter-specific AI question answering | Implemented, unverified | P2 | `POST /intelligence/cases/:id/ask`, cited passages, fake provider only |
| 76 | AI drafting assistant | Implemented, unverified | P2 | Client update / summary drafts (`ai-assistant.test.ts`), fake provider only |
| 77 | AI permission boundaries | Implemented and verified | P0 | Only documents the caller may open; answers hidden from members who cannot open every source (`intelligence.test.ts`) |
| 78 | Human approval workflows | Implemented and verified | P2 | DRAFT → APPROVED/REJECTED by an advocate, write-once trigger (`intelligence.test.ts`) |
| 79 | AI evaluation framework | Not implemented | P2 | No curated eval set |
| 80 | AI grounding & hallucination controls | Partially implemented | P2 | Citation check + PII redaction (`ai-text-safety.test.ts`); no claim-level verification |
| 81 | AI model & prompt governance | Partially implemented | P2 | Per-request nonce against injection, model recorded; no provider-change evaluation |

## 8. Specialist practice editions

| # | Requirement | Status | Priority | Evidence / gap |
|---|---|---|---|---|
| 82 | Criminal litigation suite | Not implemented | P3 | — |
| 83 | Family law suite | Not implemented | P3 | — |
| 84 | Property & title litigation | Not implemented | P3 | — |
| 85 | Employment & labour | Not implemented | P3 | — |
| 86 | Tax litigation | Not implemented | P3 | — |
| 87 | Intellectual property | Not implemented | P3 | — |
| 88 | Insolvency & restructuring | Not implemented | P3 | — |
| 89 | Arbitration management | Not implemented | P3 | — |
| 90 | Consumer dispute suite | Not implemented | P3 | — |
| 91 | Insurance litigation | Not implemented | P3 | — |
| 92 | Regulatory & administrative litigation | Not implemented | P3 | — |

## 9. Communication, portal & collaboration

| # | Requirement | Status | Priority | Evidence / gap |
|---|---|---|---|---|
| 93 | Client portal | Not implemented | P1 | `CLIENT_PORTAL_USER` role exists with no permissions |
| 94 | Secure matter messaging | Not implemented | P2 | — |
| 95 | Email-to-matter | Blocked (external) | P3 | Needs a mail provider |
| 96 | WhatsApp Business integration | Blocked (external) | P3 | Needs a WhatsApp Business account |
| 97 | Notification preferences | Partially implemented | P1 | In-app notifications only (`notifications` module); preferences planned |
| 98 | Translation & interpreter management | Not implemented | P3 | — |
| 99 | Multi-party data rooms | Not implemented | P3 | — |
| 100 | Co-counsel collaboration | Not implemented | P2 | Internal handover only |
| 101 | Meeting & consultation management | Not implemented | P1 | — |
| 102 | Client document request campaigns | Not implemented | P2 | — |
| 103 | Client status reporting | Partially implemented | P1 | AI client-update draft (unverified live); no send to client |
| 104 | Communication history | Not implemented | P2 | — |

## 10. Legal finance & accounting

| # | Requirement | Status | Priority | Evidence / gap |
|---|---|---|---|---|
| 105 | Billable time tracking | Partially implemented | P1 | `time` module (`/time-entries`, uncommitted), migration `20261224090000_billing`; own vs firm visibility, rates, frozen once invoiced: `billing.test.ts`, `billing-access.test.ts`. No timer; UI in progress |
| 106 | Legal billing (invoices, payments, balances) | Partially implemented | P1 | `billing` module (uncommitted): GST invoices with draft/issue/cancel, per-financial-year numbering, payments with receipts and voids, balances, statement, summary; database triggers freeze issued invoices: `billing.test.ts` (18), `billing-access.test.ts` (5). No PDF, refunds, fee agreements or reminders; UI in progress |
| 107 | Tax-ready billing reports (GST/TDS) | Partially implemented | P1 | `GET /invoices/export` CSV register (taxable value, CGST, SGST, IGST, reverse-charge GST, client GSTIN, place of supply), tested in `billing.test.ts`. No TDS, no GSTR formats; the tax logic still needs professional validation |
| 108 | Client trust accounting | Not currently justified | P3 | Needs a separately approved financial design (your instruction) |
| 109 | Retainer management | Not implemented | P1 | — |
| 110 | Matter expense management | Partially implemented | P1 | `/expenses` (court fee, stamp paper, filing, certified copy, process fee, travel, clerkage…), billed as non-taxable disbursement lines: `billing.test.ts`. No receipts upload or approval; UI in progress |
| 111 | Court deposits & security registry | Not implemented | P2 | — |
| 112 | External counsel invoice audit | Not implemented | P3 | — |
| 113 | Matter budget control | Not implemented | P2 | — |
| 114 | Settlement distribution | Not implemented | P3 | — |
| 115 | Alternative fee agreements | Not implemented | P2 | — |
| 116 | Multi-payer allocation | Not implemented | P3 | — |
| 117 | Payment provider integrations | Blocked (external) | P4 | Needs a payment gateway account |

## 11. Firm & workforce operations

| # | Requirement | Status | Priority | Evidence / gap |
|---|---|---|---|---|
| 118 | Staff workload management | Implemented and verified | P1 | Workload per advocate (`lawyers.routes.ts`, `handover.test.ts`) |
| 119 | Expertise directory | Partially implemented | P2 | Advocate profiles (`lawyers` module); no skills search |
| 120 | Resource allocation | Not implemented | P2 | — |
| 121 | Staff availability management | Not implemented | P2 | — |
| 122 | Internal task approval | Not implemented | P2 | — |
| 123 | Knowledge & training management | Not currently justified | P4 | Not needed for 1.0 |
| 124 | Performance reporting | Partially implemented | P2 | Dashboard counts only |
| 125 | Office resource management | Not currently justified | P4 | Not needed for 1.0 |
| 126 | Branch administration | Not implemented | P3 | No branch model (roles mention branch scoping for later) |

## 12. Enterprise identity, access & security

| # | Requirement | Status | Priority | Evidence / gap |
|---|---|---|---|---|
| 127 | Multi-tenant architecture | Implemented and verified | P0 | RLS FORCE + tenant policy on every tenant table, composite tenant FKs, separate DB roles (`tenant-isolation.test.ts`, `database-security.test.ts`, `isolation.spec.ts`) |
| 128 | Multi-branch management | Not implemented | P3 | — |
| 129 | Enterprise SSO | Not implemented | P3 | — |
| 130 | Advanced MFA | Not implemented | P1 | No MFA at all |
| 131 | Fine-grained permissions | Partially implemented | P1 | Roles (12 + custom), matter-level access, document visibility (`rbac.test.ts`, `matter-access.test.ts`); no field-level |
| 132 | Ethical walls | Partially implemented | P2 | Assigned-only matter access unless `cases:read_all`; no explicit walls |
| 133 | Data loss prevention | Partially implemented | P2 | Download log, audited PAN reveal and `.ics` detail; no export controls |
| 134 | Access governance | Not implemented | P2 | No periodic access review |
| 135 | Tamper-evident audit records | Partially implemented | P1 | Append-only audit tables (DB triggers, no UPDATE/DELETE grants); no hash chain |
| 136 | Session lifecycle management | Implemented and verified | P0 | Refresh rotation, reuse detection, revocation, logout (`auth.test.ts`, `account-lifecycle.test.ts`) |
| 137 | Abuse & rate-limit protection | Implemented and verified | P0 | Auth and AI rate limits (`security-hardening.test.ts`); in-memory store, single instance only |
| 138 | API access governance | Not implemented | P3 | No API keys for integrations |
| 139 | Data residency configuration | Blocked (external) | P3 | Depends on hosting choice |
| 140 | Enterprise feature entitlements | Not implemented | P4 | — |

## 13. Privacy, records & compliance

| # | Requirement | Status | Priority | Evidence / gap |
|---|---|---|---|---|
| 141 | Data classification | Partially implemented | P2 | Document visibility levels, PII fields encrypted |
| 142 | Retention & disposal policies | Not implemented | P1 | — |
| 143 | Privacy rights request centre | Not implemented | P1 | DPDP Act duties |
| 144 | Data processing register | Not implemented | P2 | — |
| 145 | Privacy/security incident register | Not implemented | P2 | — |
| 146 | Backup retention governance | Blocked (external) | P1 | Needs the production hosting/backup service |
| 147 | Complete data portability | Partially implemented | P1 | Owner JSON export of records (`organizations.service.ts`); documents not included |
| 148 | Data provenance & import lineage | Not implemented | P2 | — |
| 149 | Verified disposal records | Not implemented | P2 | — |
| 150 | Compliance evidence register | Not implemented | P3 | — |

## 14. Integrations, APIs & automation

| # | Requirement | Status | Priority | Evidence / gap |
|---|---|---|---|---|
| 151 | Public developer API | Partially implemented | P3 | Versioned REST `/api/v1` with OpenAPI (144 operations); no external API keys |
| 152 | Webhook framework | Not implemented | P3 | — |
| 153 | Court information connectors | Blocked (external) | P3 | Needs authorised data sources |
| 154 | Accounting integrations | Not implemented | P3 | — |
| 155 | Calendar integrations | Partially implemented | P2 | `.ics` export only |
| 156 | E-signature integrations | Blocked (external) | P3 | Needs provider account |
| 157 | Cloud storage integrations | Implemented, unverified | P1 | S3 provider implemented; live S3 tests skipped (no endpoint) |
| 158 | External identity & business integrations | Not implemented | P3 | — |
| 159 | Visual workflow builder | Not implemented | P3 | — |
| 160 | Reliable background job framework | Partially implemented | P1 | Extraction worker: claim tokens, timeouts, cool-down (`extraction.test.ts`); no general queue or dead-letter |
| 161 | Integration marketplace | Not currently justified | P4 | Not needed for 1.0 |
| 162 | Legacy migration workbench | Not implemented | P1 | CSV import of clients/matters not built |

## 15. Reporting & analytics

| # | Requirement | Status | Priority | Evidence / gap |
|---|---|---|---|---|
| 163 | Operational command center | Implemented and verified | P1 | Dashboard + insights (`insights.test.ts`, `smoke.spec.ts`) |
| 164 | Case portfolio analytics | Partially implemented | P2 | Counts by status on the dashboard |
| 165 | Financial intelligence | Not implemented | P1 | Needs billing |
| 166 | Lawyer utilisation analytics | Not implemented | P2 | Needs time tracking |
| 167 | Deadline & hearing analytics | Partially implemented | P2 | Daily board, overdue counts |
| 168 | Outcome reporting | Not implemented | P2 | — |
| 169 | Custom report builder | Not implemented | P3 | — |
| 170 | Audit analytics | Partially implemented | P2 | Audit viewer with filters (`audit` module) |
| 171 | AI cost analytics | Partially implemented | P2 | Usage counters recorded in audit metadata; no report |

## 16. Mobile, accessibility & UX

| # | Requirement | Status | Priority | Evidence / gap |
|---|---|---|---|---|
| 172 | Responsive application | Implemented, unverified | P1 | Tailwind responsive layouts; never tested on mobile |
| 173 | Mobile courtroom companion | Not implemented | P2 | — |
| 174 | Encrypted offline workspace | Not implemented | P3 | — |
| 175 | Smart notification centre | Partially implemented | P1 | In-app notifications |
| 176 | Voice assistant & dictation | Not implemented | P3 | — |
| 177 | Accessibility framework | Implemented, unverified | P1 | Labelled controls (E2E uses `getByLabel`); no accessibility audit |
| 178 | Multilingual interface | Not implemented | P2 | — |
| 179 | Cross-browser compatibility | Implemented, unverified | P1 | E2E run in Edge only |
| 180 | Customisable workspaces | Not implemented | P3 | — |

## 17. Engineering quality, DevSecOps & reliability

| # | Requirement | Status | Priority | Evidence / gap |
|---|---|---|---|---|
| 181 | Automated CI/CD | Implemented but broken | P0 | `.github/workflows/ci.yml` exists, but its `pnpm audit --audit-level high` step would fail today (2 high advisories, see SECURITY_FINDINGS). It has never been seen green on GitHub |
| 182 | Environment isolation | Partially implemented | P1 | Separate local DBs (dev, test, preview, shadow) and roles; no staging |
| 183 | Comprehensive automated testing | Partially implemented | P1 | Backend 270 tests, E2E 16; no frontend unit tests |
| 184 | Performance & load testing | Not implemented | P1 | — |
| 185 | System monitoring | Partially implemented | P1 | Health endpoints; no uptime/latency monitoring |
| 186 | Error tracking | Implemented, unverified | P1 | Sentry wired behind a DSN with scrubbing (`monitoring-scrub.test.ts`); no DSN configured |
| 187 | Centralised structured logging | Partially implemented | P1 | Structured logs with secret scrubbing; no central store |
| 188 | Backup automation | Not implemented | P0 | Manual `pg_dump` procedure only (`BACKUP_AND_RESTORE_RUNBOOK.md`) |
| 189 | Restoration verification | Partially implemented | P1 | One restore drill recorded on scratch data (runbook §5) |
| 190 | Disaster recovery | Not implemented | P1 | — |
| 191 | Deployment rollback | Partially implemented | P1 | Rollback notes in every migration; image tags (`RELEASE_AND_DEPLOY.md`); never exercised |
| 192 | Infrastructure as code | Partially implemented | P2 | Docker images + `docker-compose.prod.yml`; no cloud IaC |
| 193 | Dependency, secret & supply-chain scanning | Partially implemented | P0 | `pnpm audit` in CI (fails today), pinned action SHAs, 7-day release-age rule; no secret scanner in CI |
| 194 | Independent penetration testing | Blocked (external) | P1 | Needs an authorised external assessor |
| 195 | Threat modelling | Partially implemented | P1 | `docs/THREAT_MODEL.md` exists; not updated for intelligence/obligations |
| 196 | Secure file processing | Implemented and verified | P0 | Signature/MIME checks, optional ClamAV, isolated extraction child (`malware-scan.test.ts`, `extraction.test.ts`) |
| 197 | Background processing reliability | Partially implemented | P1 | As 160 |

## 18. Customer readiness & launch

| # | Requirement | Status | Priority | Evidence / gap |
|---|---|---|---|---|
| 198 | Organisation onboarding wizard | Not implemented | P1 | ORG-02 |
| 199 | Isolated demonstration environment | Partially implemented | P4 | Synthetic seed data; no hosted demo |
| 200 | User documentation | Not implemented | P1 | Developer docs only |
| 201 | Customer support system | Not implemented | P4 | — |
| 202 | Support service targets | Not currently justified | P4 | Business decision before launch |
| 203 | Subscription & billing system | Not implemented | P4 | — |
| 204 | Customer feedback system | Not implemented | P4 | — |
| 205 | Product usage analytics | Not implemented | P4 | — |
| 206 | Release notes & change management | Not implemented | P4 | No CHANGELOG |
| 207 | Pilot & user acceptance testing | Blocked (external) | P1 | Needs real advocates and authorised data |

## 19. Continuity, governance & platform hygiene (added 208–227)

| # | Requirement | Status | Priority | Evidence / gap |
|---|---|---|---|---|
| 208 | Business continuity plan | Not implemented | P1 | — |
| 209 | Vendor & third-party risk management | Partially implemented | P2 | `docs/API_CREDENTIAL_REGISTER.md` and integration flags list each provider; no risk assessments |
| 210 | Formal change advisory process | Not implemented | P4 | Single developer today |
| 211 | Legal data source licensing registry | Not implemented | P2 | Needed before any research source (57) |
| 212 | Court data quality monitoring | Not implemented | P2 | Depends on imports (28, 153) |
| 213 | Data reconciliation engine | Not implemented | P2 | Depends on imports (28, 162) |
| 214 | Billing dispute management | Not implemented | P2 | Depends on billing (106) |
| 215 | Customer service health dashboard | Not implemented | P4 | — |
| 216 | Release compatibility management | Partially implemented | P1 | Versioned `/api/v1`, OpenAPI export, forward-only migrations with rollback notes; no compatibility checks |
| 217 | Product experimentation framework | Not currently justified | P4 | Not needed for 1.0 |
| 218 | AI red-team evaluation | Partially implemented | P2 | Injection and redaction tests (`ai-text-safety.test.ts`, `intelligence.test.ts`); no adversarial eval set |
| 219 | Legal template approval governance | Not implemented | P2 | Depends on template library (47) |
| 220 | Business continuity simulation | Not implemented | P2 | — |
| 221 | Customer offboarding workflow | Partially implemented | P1 | Owner JSON export and member deactivation (`account-lifecycle.test.ts`); no firm-level offboarding |
| 222 | Tenant usage isolation & quotas | Partially implemented | P2 | Per-user/IP rate limits; no per-firm quotas |
| 223 | Search relevance evaluation | Not implemented | P2 | — |
| 224 | Accessibility regression automation | Not implemented | P1 | No axe/a11y checks in CI |
| 225 | Regional legal configuration packs | Not implemented | P3 | — |
| 226 | Product entitlement audit | Not implemented | P4 | Depends on plans (140, 203) |
| 227 | Long-term technical debt register | Partially implemented | P1 | `docs/audit/LEXFLOW_REMAINING_GAPS.md` (defects and debt); no architecture-risk section |

