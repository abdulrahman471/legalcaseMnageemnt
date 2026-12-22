# LEXFLOW: researched ideas not yet fully built

_Purpose: a complete backlog of every idea from the owner's research that LEXFLOW has not fully built, so no idea is lost._

_Created 2026-12-23 on branch `feat/release-1-mvp`. The research comes from the owner's pasted notes in the development conversation: hackathon winners in India and abroad, the top-15 shortlist, the five flagship combinations, the 40 additional ideas, the 80-idea catalogue, the open-source references, agent frameworks, MCP, automation, document intelligence, governance, UI/UX and the target API catalogue. Statuses were checked against the code in `backend/src/modules/`, `backend/src/shared/`, `backend/prisma/schema.prisma` and `frontend/src/features/` on that date. Built work and its evidence are in [INNOVATION_MAP.md](INNOVATION_MAP.md)._

---

## How to use this file

1. **When a new idea arrives**, add a row to the right theme table. Fill in every column, add each new source to the existing row if the idea is already listed, and give the row the next free ID in that theme (for example `CI-27`).
2. **When an idea is fully built**, delete its row here. Add it to [Already built (for reference)](#already-built-for-reference) with the commit hash or module path, and update the matching row in `INNOVATION_MAP.md`.
3. **When work starts or stops**, change the Status and the "Blocker / next step" cell. Name a real blocker, such as a licence, credentials, partner onboarding, a dependency approval (AGENTS.md rule 12) or an AI evaluation set.
4. **Do not invent.** Each row must trace back to the research or to the owner. Do not add legal facts, such as section numbers, limitation periods or court fees, unless they come from an official source checked by an advocate. Use synthetic data only.

**Status values**

- **Not started**: nothing in the code yet.
- **Partial**: some of it exists. The row says what exists and what is missing. Rows marked "being built now" are Batch 2 work in progress.
- **Blocked**: the next step depends on something outside the code, and the row names it.
- **Rejected**: we will not build it, and the row gives the reason.

**Priority** reflects two things: the impact for Indian law firms, and whether it can be built without outside credentials, licences or partners. A blocked idea can still be High if its impact is very large; the row then says what must happen first.

### Source key

Named projects (ClauseWise, Cura, NyayaVault and so on) are written out in full. The research notes' own sections are shortened as follows:

| Code | Section of the research notes |
|---|---|
| T15 | Part VIII: "The 15 ideas I would shortlist" (numbered 1–15) |
| 5C | Part IX: "Five combinations that could make LEXFLOW exceptional" |
| PX | Part X: "What we should actually do with our existing project" (domain expansions and proposed services) |
| 40-n | Part III: "40 additional ideas worth evaluating", idea n |
| 80-n | Part VII: "The expanded 80-idea research catalogue", idea n |
| SEL | Part V: "The 15 features I would actually select" and the five flagships (Legal Intelligence Engine, Case Intelligence Graph, Smart Hearing Assistant, Document Integrity Vault, Workflow Intelligence) |
| NOT | Part V: "What I would NOT implement yet" |
| API | "The complete API architecture I recommend" (sections A–J) |
| INT | Part IV "External APIs and data integrations" and the "External integrations worth planning" table |
| AG | "AI agents and multi-agent architectures": Agent Control Centre and "The agents I would actually build" |
| AUT | "Complete automation" (A: lifecycle, B: documents, C: scheduled, D: communication, E: visual builder) |
| DI | "Document intelligence, OCR, evidence and legal research": the eight-step document pipeline |
| MCP | "MCP servers, APIs and integrations" |
| GOV | "Agent monitoring, permissions, security and audit" |
| UX | "Exceptional UI/UX": eight interfaces and five UX details |
| ARCH | "The architecture I recommend" and "The most important technical choices" |
| PRI | "What I would build first" (P0–P3) and "Three features that could make LEXFLOW stand out" |
| HK9 | Hackathon Part 9: the combinations table and "My top five opportunities" |

---

## 1. Case intelligence

| Idea | Sources | What it adds to LEXFLOW | Status | Blocker / next step | Priority |
|---|---|---|---|---|---|
| **CI-01** Case relationship graph: appeals, connected matters, interim applications, parent and child cases, linked orders | T15-9, 40-1, 40-8 (appeal dependency tracker), 80-32 (litigation dependency graph), API D (related cases, parent/child cases, case dependency graph), SEL flagship 02, Nyaya / graph research | One view of every proceeding connected to a matter | **Partial**, being built now | Exists: `case_links` table (migration `20261224100000_case_links`), `/cases/:id/links`, `/cases/:id/graph` and the `relations` module. Next: Graph tab UI, tests and the tenant-isolation review | High |
| **CI-02** Case Intelligence Graph / Legal Intelligence Graph. One graph of cases, parties, documents, events, hearings, statutes, judgments, citations, arguments and tasks. Clicking a node opens its source | 5C-1, PRI ("three features" #1), HK9 (JuriSpark + Oversight + Bridge; top-five #2), JuriSpark, OpenContracts, Stella, Sandhan (shared-party links only), 80-47 (document relationship mapping), PX (CaseGraphService) | Lets the advocate ask "show everything connected to this hearing". Strong differentiator | **Partial** | Exists: case-to-case links and shared-party links (being built). Missing: document, event, authority and argument nodes, and source jump. Next: add document↔order↔hearing edges from the firm's own record. Authority nodes wait for CI-01 in Research (licensed corpus). Use PostgreSQL first; Neo4j only if needed (PL-08) | High |
| **CI-03** Case chronology and event intelligence: a verified timeline from documents and orders | T15-6, 40-2, 80-33, 80-9 (NyayaSarthi), AG (Chronology agent: "propose timeline entries"), PRI P1-6, PX (ChronologyService), BITS / NyayaSarthi | A dated history the advocate can trust | **Partial** | Exists: `/intelligence/cases/:id/timeline` (from the record and dates in documents). Missing: proposed entries an advocate approves or rejects, and entries from PDFs or scans (DE-01) | High |
| **CI-04** Case stage intelligence, case journey and procedural roadmap (e.g. Prepare → Filing → Scrutiny → Listing → Hearing → Order → Next step) | 40-3, 80-34, Court Navigator, JusticeGPS (procedural flowcharts, configurable court workflows), Know Your Rights (visible decision steps) | Shows the stage, what is outstanding and the next action, with no outcome prediction | **Partial**, being built now | Exists: `/insights/cases/:id/journey` (rule-based stages and next steps). Missing: per-court and per-matter-type procedure templates that a firm configures and an advocate reviews | High |
| **CI-05** Adjournment pattern analytics | 40-4, 80-36, LexAI / Jurius (adjournment indicators) | Shows repeated adjournments and their reasons across the firm's matters | **Partial** | Exists: adjournment reason and adjournment chain on each hearing. Missing: firm-wide descriptive report. Descriptive only, with no "adjournment risk" prediction (see RJ-01) | Medium |
| **CI-06** Limitation deadline engine | 40-6, 40-37, API E (deadline calculation, limitation-period alerts), PX (DeadlineEngineService) | Calculates legal deadlines from configurable rules, verified by an advocate | **Not started** | Next: build a rule engine where the firm enters each rule with its source reference. Ship no built-in periods until an advocate verifies them against official text. Depends on DC-04 (holiday calendar) | High |
| **CI-07** Case similarity search: similar matters within the firm's own records | 40-7, 80-35 | Reuse of past work on similar facts and provisions | **Not started** | Next: start with PostgreSQL full-text search over matters the user can open. Semantic search waits for PL-06 | Medium |
| **CI-08** Workload balancer, smart advocate allocation and workload forecasting | 40-10, 80-40, 80-64, T15-14, PX (Team → expertise and workload), SIH LexAI, Code4Change | Spreads work by capacity and expertise | **Partial**, being built now | Exists: `/insights/workload` (per-advocate load bands). Missing: assignment suggestions by expertise, and forecasts from hearing schedules and stages | Medium |
| **CI-09** Differentiated case-flow classification (fast, medium or complex track by complexity and urgency) | 80-1, LexAI / Jurius (SIH1279 as reported by the team) | Triage support for intake and partners | **Not started** | Next: transparent rule-based tags that partners can override. Decision support only | Medium |
| **CI-10** Case DNA: a structured profile of facts, parties, laws, reliefs and procedural history | 80-31 | Better search, similarity and drafting inputs | **Partial** | Exists: parties, court, references, stage and outcome. Missing: structured facts, reliefs claimed and provisions invoked | Medium |
| **CI-11** Mediation suitability and settlement workspace: offers, counteroffers, approvals | T15-8, 40-33, 80-4, 80-74, SEL-9, Nyaya Setu (IIIT Bangalore), PX (MediationWorkflowService) | Supports ADR and Lok Adalat pathways. Rules apply first, and humans decide | **Not started** | Exists: SETTLED as a case outcome only. Next: settlement-offer log with approvals; suitability flags from firm-configured rules | Medium |
| **CI-12** Dispute-cost and litigation-versus-settlement scenarios, and litigation expense forecasting | No Human Intelligence (Hack the Law 2025), Discovery AI (cost estimate), 80-75 | Cost estimates from the firm's own assumptions | **Not started** | Next: deterministic calculator over the firm's own rates and expenses. Not a prediction of the result (RJ-01) | Low |
| **CI-13** Bail reckoner (bail-related calculation help) | 80-2, SIH1702 / Judicio | Helps criminal practitioners with calculations | **Not started** | Every rule must come from official text checked by an advocate. No advice on the merits | Low |
| **CI-14** Case lifecycle extras: transfer between courts, settlement record, reopening history | API D | Completes the lifecycle | **Partial** | Exists: status, stage, archive and restore, handover, SETTLED outcome. Missing: an explicit court-transfer event and a structured settlement record | Medium |
| **CI-15** Assets and medical-complaint legal knowledge graphs | Stanford CodeX 2026 finalists (Aliter, Aperio, Continuum; the notes do not say which project built which) | Specialist matter graphs | **Not started** | Revisit after CI-02 | Low |

## 2. Research and citations

| Idea | Sources | What it adds to LEXFLOW | Status | Blocker / next step | Priority |
|---|---|---|---|---|---|
| **RC-01** Legal citation knowledge graph linking judgments, statutes, cited authorities and arguments | T15-1, 40-21, 80-21, SEL-4, IIIT Allahabad LexAI (dynamic citation graph, OCR and citation extraction), OpenContracts (citation edges) | Shows how authorities support or challenge an argument | **Blocked** | Needs a licensed judgment corpus (Indian Kanoon API or another licensed provider) so citations are never invented | High |
| **RC-02** Citation verification engine: does the authority exist, and does the passage support the proposition? | 40-22, SEL-3, AG (Citation Verification agent), API I (`/intelligence/citations/verify`), LexEdge (citation and completeness quality gate), Mike, PRI P1-8, PX (CitationVerificationService) | Trustworthy legal AI | **Partial** | Exists: the matter assistant refuses citations it cannot support and cites matter-document pages (`docs/security/AI_ASSISTANT.md`). Missing: checking external authorities. Blocked on the licensed corpus (RC-01) | High |
| **RC-03** Citation pinpoint checker (exact page and paragraph) | 80-52 | Catches wrong pinpoints before filing | **Blocked** | Licensed corpus (RC-01) | Medium |
| **RC-04** Precedent treatment monitor (followed, distinguished, overruled) and precedent heat maps | T15-7, 40-23, 80-51, JusticeGPS (precedent heat maps), LexAI research | Warns when a relied-on authority has later treatment | **Blocked** | Licensed corpus with verified treatment data. Never inferred by AI alone | Medium |
| **RC-05** Legal research copilot and multi-agent research workspace: issue decomposition, retrieval, counterargument, citation check, memo | T15-13, 40-24, 5C-5, SEL-15, PRI P2-12, HK9 (Precedent AI + Dialogue AI + CounterClaim Eagle; top-five #3), Precedent AI, Dialogue AI, CounterClaim Eagle (rebuttals only), LexOrchestrator (eight agents, adversarial review), NyayaPaksh (research tied to case records), Commercial court research engine (80-8), Legal Mitra, The Justice Indexers (Council of Europe), UX-6 (Legal Research Workspace), PX (LegalResearchService) | Source-grounded research memos | **Blocked** | Needs a licensed research source, an agent-framework decision (AU-06) and an AI evaluation set | High |
| **RC-06** Counterargument generator and courtroom argument simulation | 80-54, 80-24 (BITS Pilani), Dialogue AI, CounterClaim Eagle | Stress-tests an argument before the hearing | **Blocked** | AI evaluation set and licensed sources. Could start on the matter's own documents only | Medium |
| **RC-07** Argument support matrix / argument strength mapper | 40-26, 80-53 | Supporting and opposing authorities for each proposition | **Blocked** | Licensed corpus (RC-01) | Medium |
| **RC-08** Research memorandum generator, legal question decomposition and research quality evaluator | 80-58, 80-59, 80-60, Precedent AI | Structured notes with citations and quality scores | **Blocked** | AI evaluation set and licensed sources | Medium |
| **RC-09** Firm research memory and collaborative research: shared notes, highlighted paragraphs, reusable arguments, Word export with paragraph references, access controls for sensitive research | 40-25, Oversight (Singapore LIT 2019), LIT Legal Mind (persistent matter memory) | Firm knowledge is not lost between matters | **Partial** | Exists: case notes, and stored AI answers per matter with approve/reject. Missing: a research-note entity with highlights, reuse across matters and export. Can be built now on firm data | Medium |
| **RC-10** AI hallucination auditor: a separate verification stage with risk scores and a report; also teaching lawyers to spot hallucinations | T15-12, 40-30, 80-27, Hallucin8, Hallucinated Autopsy (WashU), LexAI (internal reasoning consistency checks), JusticeGPS (self-refinement loop, confidence scoring), HK9 (Agent Governance: ClauseWise + Tracy AI + Hallucin8) | Every AI memo passes an independent check before it is marked ready | **Partial** | Exists: citation refusal, page citations and human approval of AI outputs. Missing: a separate auditor pass, risk scoring and a report. Needs an AI evaluation set | High |
| **RC-11** Statute and regulatory change monitoring: detect amendments and flag affected research, matters and contracts | 40-27, 80-55, Lawrion (eLegal), Law Croissant, Risk IQ, China Life (regulatory gap analysis), EDITH (regulatory disclosure checking), Futurist Law Lab (compliance agent) | Review tasks when the law changes | **Blocked** | Needs an authorised legislation and regulatory feed (India Code terms review, IN-03) | Low |
| **RC-12** Searchable legislation and compliance explorer with entity filters | Just 3 (Hack the Law 2025), 80-56 (legal provision cross-reference), API I (legal provision mapping) | Navigate Acts, sections and rules with sources | **Blocked** | Official statute text under permitted terms (IN-03) | Medium |
| **RC-13** IPC → BNS transition assistant | 40-28, SEL-11, NyayaMitra, API I | Maps old criminal-law references to the new provisions, with verification | **Blocked** | Must be built from the official text and checked by an advocate before release. No unverified table will ship | High |
| **RC-14** Jurisdiction-aware research filter (by court and jurisdiction) | 80-57 | Relevant authorities only | **Blocked** | Licensed corpus (RC-01) | Medium |
| **RC-15** Multilingual legal research across Indian languages | 40-29, NyayaPaksh, Supreme Court Hackathon 2024 (multilingual case information) | Research in the client's or court's language | **Blocked** | Licensed corpus, and an evaluation set for each language | Medium |
| **RC-16** Judgment summarisation | API I, Supreme Court Hackathon 2024 (judgment summaries) | Quick reading of long judgments | **Partial** | Exists: questions answered from uploaded TXT and DOCX with page citations. Missing: PDF reading (DE-01) and an evaluated summary mode | Medium |
| **RC-17** Knowledge graph of legal professionals; lawyer profiles from court appearances | 80-23 (BITS Pilani), LegalMe / Lawgic (Singapore LIT 2019) | Expertise discovery | **Blocked** | Licensed corpus, plus a privacy review, because these are profiles of third parties | Low |
| **RC-18** Specialist evidence review with doctrine-aware final analysis | Warhol (Stanford CodeX 2026, copyright pattern only) | Reusable pattern: external evidence → specialist analysis → doctrine review | **Blocked** | AI evaluation set and licensed sources | Low |

## 3. Documents and evidence

| Idea | Sources | What it adds to LEXFLOW | Status | Blocker / next step | Priority |
|---|---|---|---|---|---|
| **DE-01** Reading PDFs and scans: text layer, OCR fallback for scanned pages and images, layout, tables and reading order | DI steps 2–3, Docling (MIT), Sound Suite (OCR fallback), SEL-1 and SEL flagship 01 (Legal Intelligence Engine), PRI P0-3, 80-14 (OCR-based verification, Nyaay), NyayaVault (OCR) | Most court papers are PDFs or scans; almost all document intelligence depends on this | **Blocked** | Exists: TXT and DOCX reading, and a queue with retries (`shared/extraction`). PDF and OCR readers report `EXTRACTOR_NOT_INSTALLED`. Needs a dependency approval (PDF/OCR library, or a Docling service with its licence checked) | High |
| **DE-02** Source spans: the page and text position of every extracted value, so a user can click a date and see it in the document | DI ("one particularly important technical decision"), OpenContracts, UX ("source-linked AI answers") | Verifiable extraction | **Partial** | Exists: page-level citations for search and answers. Missing: character offsets or coordinates and highlighting in a viewer. Offsets for text formats can be stored now | High |
| **DE-03** Smart document classification (petition, order, affidavit, agreement, evidence) | 40-11, SEL-6, AG (Document Intelligence agent), AUT B, PX (DocumentIntelligenceService), Cura | Saves filing time, and feeds checklists and bundles | **Not started** | Next: rule-based suggestions from extracted text, confirmed by a human. No AI needed to start | High |
| **DE-04** Document metadata extraction: case number, parties, dates, sections, court; structured petition information | 40-12, DI step 4, Supreme Court Hackathon 2024 (challenge 1), API I | Turns documents into structured legal data | **Partial** | Exists: date and direction extraction (`shared/extraction/dates.ts`, `directions.ts`). Missing: parties, case numbers, provisions and court, each with source spans and human review | High |
| **DE-05** Document scrutiny and completeness: missing fields, defective formats, inconsistent information | T15-4, 80-6, 80-44, Supreme Court Hackathon 2024 (registry scrutiny) | Catches defects before filing | **Not started** | Next: firm-configurable templates for each document type, checked against DOCX now and PDFs after DE-01 | High |
| **DE-06** Missing-document detector from case-type checklists | 40-20, AUT B, DI, Cura (flags missing files), AUT A (hearing approaching → missing-document alerts) | Nothing is missing on the hearing day | **Partial** | Exists: `no_documents` and `unreadable_documents` gaps, and the `NO_PLEADING` readiness check. Missing: configurable checklists for each case type | High |
| **DE-07** Cross-document contradiction detector: dates, names, amounts and statements | T15-10, 40-14, 80-43, PRI P1-9, Sound Suite (contradiction tool), LIT Legal Mind | Finds inconsistencies across affidavits, petitions and evidence | **Blocked** | Needs entity extraction with source spans (DE-01, DE-02, DE-04) and an AI evaluation set | High |
| **DE-08** Pleading comparison engine: disputed facts between opposing pleadings | 80-46 | Faster issue framing | **Blocked** | Same as DE-07 | Medium |
| **DE-09** Version diff intelligence: compare two drafts and explain what changed | 40-15, API F (version comparison), AUT B (version comparison) | Safe review of redlines | **Not started** | Exists: version history and hashes. Next: a text diff of extracted text between versions (TXT and DOCX now) | High |
| **DE-10** Duplicate document detection | AUT B, DI step 5 | Stops the same file being filed twice | **Not started** | A SHA-256 is stored for every version, but no duplicate warning was found in the code. Next: warn on upload when the hash matches | Medium |
| **DE-11** Automatic naming and metadata on upload | AUT B, Cura (renaming) | Tidy records | **Not started** | After DE-03 and DE-04 | Low |
| **DE-12** Court-ready bundle builder and verified case foundation pack: indexed, bookmarked, paginated bundle, exhibit list and source-linked review report | T15-2, 40-18, 80-17, 5C-2 (Court-Ready Intelligence), OTT / TrialMap (LexisNexis Asia 2026), NyayaVault (court-bundle export), AUT B (draft index and exhibit list), API I (evidence indexing), PRI ("Next: court-ready document bundles") | Saves hours before every hearing | **Not started** | Next: an indexed ZIP and printable index can be built now. A merged, paginated PDF needs a dependency approval (PDF library) | High |
| **DE-13** Bundle of authorities: citations mapped to the right pages | 80-18, ZRP (LexisNexis Asia 2026) | Authorities ready for court | **Blocked** | Licensed corpus (RC-01) | Medium |
| **DE-14** Legal drafting assistant and Document Automation Studio: petitions, notices, agreements and affidavits from templates and case facts; precedent-based drafting | 40-19, 80-11, 80-45 (smart affidavit generator), SIH1285 (Courtroom Cartel, ZenithZest), Revax, Mike (drafting), Prism Legal OS, Legal Mitra (templates), AcidFyre ClauseBot (consistent drafting), `ENTERPRISE_FEATURE_MATRIX.md` #17 | First drafts in minutes, always reviewed by an advocate | **Partial** | Exists: AI drafts (`case_brief`, `hearing_prep`, `client_update`, `next_steps`) with human review. Missing: template assembly with merge fields from the record, which needs no AI or credentials | High |
| **DE-15** Plain-language document explanation and source-linked summaries, including privacy-policy and EULA changes | 80-12, 80-20, LegalSummary.AI (University of Delhi), Pact (SIH1588), Supreme Court Hackathon 2024 (court-document understanding), AUT B | Clients and juniors understand documents | **Partial** | Exists: page-cited questions over matter documents. Missing: a reviewed summary mode. Needs an AI evaluation set | Medium |
| **DE-16** Evidence chain of custody: custody transfers, verification history, controlled export | 40-16, 80-15, 5C-3, SEL flagship 04, NyayaVault, PRI P2-14 (Evidence Integrity Vault), HK9 (top-five #5 Evidence & Trust Centre) | Defensible evidence handling | **Partial** | Exists: SHA-256 re-verification (`/documents/:id/integrity`), copy check, access log, versions and uploader (commit `8498780`). Missing: explicit custody-transfer events, per-document verification history view and controlled export. No legal-admissibility claim | High |
| **DE-17** Tamper-evident audit: a hash chain over audit and evidence events | 40-17, NyayaVault (hash-chain audit), VaultX / SIH1284 (eVault), GOV (audit that cannot be silently rewritten), Mike (tamper-evident exports) | Makes any after-the-fact edit detectable | **Partial** | Exists: append-only audit and per-version hashes. Missing: hash chaining and a verify-chain endpoint. Blockchain is rejected (RJ-03) | Medium |
| **DE-18** Digital evidence certificate export | 80-16, NyayaVault, Suraksha Docs | A record of hash, time and custody for a file | **Not started** | Any statutory certificate wording must come from an advocate. Do not claim admissibility | Medium |
| **DE-19** Certified-copy workflow: request → receive → verify → deliver | 40-36, One Click E-Certified (ILTN Vibeathon 2026), JudyCopy (JusticeTech Nigeria) | Tracks certified copies of court records | **Partial** | Exists: copy verification against stored hashes (`/documents/verify-copy`). Missing: request tracking | Medium |
| **DE-20** Intelligent redaction and anonymisation before sharing | 80-48, AUT B, Stella (anonymisation) | Safe sharing of documents | **Partial** | Exists: redaction and pseudonymisation of data before it reaches the AI provider (`shared/ai/redact.ts`, `pseudonymise.ts`). Missing: redaction suggestions on documents before sharing | Medium |
| **DE-21** Contract clause risk scanner | 40-13, SEL-14, API I (`/intelligence/contract/review`), LegalSummary.AI, CerebrumX, AI-ngels, Risk IQ (red/amber/green scores) | Flags unusual or risky clauses | **Blocked** | AI evaluation set | Medium |
| **DE-22** Organisation review playbooks: flag deviations from approved clauses and suggest the firm's alternatives | SideKick, CLAUSIF.AI (Global Legal Hackathon Singapore 2019), LQ.AI (contract playbooks), API I (`/intelligence/contract/compare`) | Consistent firm standards | **Not started** | Next: firm-maintained clause library, with deterministic text comparison first | Medium |
| **DE-23** Tabular extraction across a set of documents | Stella, OpenSpecter (tabular review) | Compare many documents at once | **Blocked** | DE-01 and an AI evaluation set | Medium |
| **DE-24** Handwritten document recognition | 80-41 | Reads handwritten records | **Blocked** | OCR dependency (DE-01) and an evaluation set | Low |
| **DE-25** Multilingual translation that preserves original passages | 80-42 | Indian-language records side by side | **Blocked** | Translation provider credentials and an evaluation set | Medium |
| **DE-26** Evidence media analysis: transcribe audio and video, timestamps, metadata | 80-50 | Searchable recordings | **Blocked** | Transcription provider credentials and a dependency approval | Low |
| **DE-27** Digital evidence capture with provenance (online content) | T15-15, 80-30, Stanford Provable | Preserves online evidence with hash and time | **Blocked** | Needs a design that does not give the server open internet access (GOV), and a dependency approval for capture | Medium |
| **DE-28** Privilege analysis | Sound Suite | Flags possibly privileged documents | **Blocked** | AI evaluation set | Low |
| **DE-29** Document sharing: permission overrides per document, secure expiring links, watermarking | API B ("permission-aware document sharing"), API F (share, permissions, expiring links, watermarking) | Controlled sharing outside the matter team | **Partial** | Exists: documents follow matter access (`documentAccessWhere`), including client-only KYC files. Missing: per-document overrides, expiring links and watermarks | Medium |
| **DE-30** Retention policies and legal hold | API F, GOV, 40-38 | Meets retention duties and prevents deletion during disputes | **Partial** | Exists: soft delete keeps the stored file. Missing: retention schedules, a legal-hold flag and deletion after expiry | Medium |
| **DE-31** Document tagging | API F | Flexible filing | **Not started** | No tag model was found | Low |
| **DE-32** Firm knowledge from approved redlines: capture why seniors corrected a draft | 80-29, Bridge (Stanford CodeX 2026), HK9 (Legal Team Learning: Bridge + Lexathon + LexMentorAI), LQ.AI (reusable skills) | Keeps institutional knowledge | **Not started** | Needs DE-09 (diff) and review comments on document versions | Medium |
| **DE-33** Junior lawyer training simulator: drafting, review, negotiation and client-communication practice on sample matters | Lexathon / Grow to Court, LexMentorAI (Vibe Legal), Hallucinated Autopsy | Training on synthetic matters | **Not started** | Needs synthetic sample matters and an AI evaluation set | Low |
| **DE-34** Template and research marketplace inside the firm | 80-78 | Reuse of approved templates | **Not started** | After DE-14 | Low |
| **DE-35** Handbook localisation across jurisdictions | JurisPont (LexisNexis Asia 2026) | Multi-jurisdiction document variants | **Not started** | Low value for a single-jurisdiction firm | Low |

## 4. Deadlines and courts

| Idea | Sources | What it adds to LEXFLOW | Status | Blocker / next step | Priority |
|---|---|---|---|---|---|
| **DC-01** Order-to-deadline automation: extract directions and dates from orders, propose tasks and obligations, advocate approves, team notified, every step audited | T15-11, 80-38, 80-62, AG (Order Intelligence agent), AUT A (new court order), PRI P1-6/7 and "one complete workflow", Nasir.AI, Court Navigator (document decoder), HK9 (Autonomous Case Preparation) | The template workflow for all later automation | **Partial**, being built now | Exists: `orders` module, `shared/extraction/directions.ts`, proposals approved before creation. Missing: scanned or PDF orders (DE-01) and the notify step (AU-02) | High |
| **DC-02** eCourts case tracking by CNR: status, hearings, orders and cause lists, with source and last-sync time recorded | SEL-5, INT (eCourts "very high", first integration), 80-5, API E (cause-list monitoring), AG (Case Monitoring agent), NyayaMitra (cause-list tracking), CourtSync (eCourts information), FreedomTrackNG (status monitoring), PX (authorised eCourts) | Real-world Indian relevance; ends manual status checks | **Blocked** | Exists: CNR and case references stored and checked manually (`frontend/src/features/cases/cnr.ts`). Needs authorised access and terms. A third-party API such as eCourtsIndia needs a terms, coverage and pricing review. No scraping (RJ-07) | High |
| **DC-03** NJDG pendency and judicial analytics | INT (NJDG), 80-3, Code4Change / Lawgorithm, NyayaMitra (NJDG insights) | Context on court pendency | **Blocked** | Authorised NJDG data access | Low |
| **DC-04** Court holiday calendar | API E | Correct deadline and hearing planning | **Not started** | Next: a holiday list the firm maintains for each court. No data is preloaded unless it comes from an official source | High |
| **DC-05** Scheduled reminders and escalation: next hearing, deadline, overdue-task escalation | API E, API G (escalation rules, deadline escalation), 80-63, AUT C (configurable limitation reminders), AUT D | Prevents missed dates | **Partial** | Exists: in-app notifications and needs-attention checks (`TASK_OVERDUE`, `OBLIGATION_OVERDUE`, `NEXT_DATE_MISSING`…). Missing: scheduled sending. Blocked on the queue/worker decision (AU-01); `notifications.service.ts` defers this to Release 2 | High |
| **DC-06** Calendar sync with Google and Microsoft, and calendar invitations | INT (Google Calendar high), API E, AUT D, INT "Calendar + messaging" third integration | Hearings in the calendar advocates already use | **Partial** | Exists: iCalendar export (`/hearings/calendar.ics`). OAuth sync is blocked on provider credentials | Medium |
| **DC-07** Executable contract intelligence: obligations, payment milestones, renewals, SLA and breach alerts as deterministic rules, with scenario runs | T15-3, 5C-4 (Contract Execution Engine), 80-28, HK9 (Contract Intelligence; top-five #4 Executable Obligations), PRI P3-17, ClauseWise, Nasir.AI, Risk IQ, PX (ContractIntelligenceService) | Contracts and settlements become monitored objects | **Partial** | Exists: deterministic obligations engine for court directions (`obligations` module). Missing: contract-clause → rule extraction (blocked on an AI evaluation set) and scenario simulation. Manual rule entry could be built now | Medium |
| **DC-08** Legal notice response tracker: notices, deadlines, drafts, delivery | 80-72 | No notice reply is missed | **Partial** | Exists: obligations can hold a due item. Missing: a notice entity with drafts and delivery proof | Medium |
| **DC-09** Supreme Court judgments, notices and cause lists | INT | Direct court resources | **Blocked** | Authorised access and terms review | Medium |
| **DC-10** Court registry conversational assistant | 80-7, SIH1700 | Registry support | **Not started** | For a later court-administration phase (AGENTS.md target users) | Low |

## 5. Clients and communication

| Idea | Sources | What it adds to LEXFLOW | Status | Blocker / next step | Priority |
|---|---|---|---|---|---|
| **CC-01** Client self-service portal: authorised case progress, documents, invoices, pending requirements, next steps | 40-31, SEL-12, PRI P3-19, PX (Clients → portal), ARCH (experience layer), Client Compass (WashU), Pocket Lawyers | Fewer status calls and a better client experience | **Not started** | Needs a new external user type, separate authentication and a security review. No outside credentials | High |
| **CC-02** Client document request and collection: checklist, client uploads, missing items flagged | 80-73, Cura (Stanford CodeX 2026), HK9 (Autonomous Case Preparation) | Documents arrive complete and organised | **Not started** | Builds on CC-01 and DE-06. Cura's multi-source agents (Drive, QuickBooks, Plaid) are out of scope; see IN-11 | High |
| **CC-03** Automated case intake: intake forms → structured client and case → duplicate and conflict check → missing-information list → lawyer approval → response draft | 80-67, API C (intake forms), AUT A (new enquiry), AG (Case Intake agent), Discovery AI (matter brief), AIxPravo (first response with conflict check), Miranda AI (structured summary) | Faster, safer onboarding | **Partial** | Exists: duplicate checks for clients and cases, and the conflict engine (`conflicts` module). Missing: intake form, enquiry record and response draft | High |
| **CC-04** KYC and AML risk review at intake | API C (KYC/document verification), AIxPravo (money-laundering risk) | Onboarding compliance | **Partial** | Exists: KYC documents stored with matter access. Missing: verification workflow and risk checklist. DigiLocker verification is blocked (IN-04) | Medium |
| **CC-05** Client consent management and privacy centre: consent purposes, withdrawal, access requests, controlled export | 40-38, API C (client consent management) | Data-protection compliance | **Partial** | Exists: `consentRecordedAt` on clients, owner data export, PAN encryption. Missing: purposes, withdrawal, a data-subject request workflow and retention (DE-30) | Medium |
| **CC-06** Client communication history and relationship history | API C (`/clients/:id/communications`, `/activities`) | One record of every contact | **Not started** | Manual logging first; email capture after IN-05 | Medium |
| **CC-07** Client communication intelligence: summaries of authorised communications and pending responses | 80-71 | Nothing falls through | **Blocked** | Email integration credentials (IN-05) and an AI evaluation set | Low |
| **CC-08** Scheduled client update drafts for approval | AUT C (weekly client drafts), AG (Client Communication agent: drafts for approval) | Regular updates without manual effort | **Partial** | Exists: AI `client_update` draft on request. Missing: a schedule (AU-01) and an approve-then-send flow | Medium |
| **CC-09** Telegram / WhatsApp legal operations bot: hearings, task reminders, case updates by secure command | 40-32, 80-69, PRI P2-16 (messaging-led case management), CourtSync (winner, ILTN Vibeathon 2026), LegalMe / Lawgic (Telegram), MedLex AI (WhatsApp intake), INT (WhatsApp Business, Telegram) | Work through the channels Indian advocates already use | **Blocked** | Provider credentials and a messaging-consent design. The notification layer already separates providers | High |
| **CC-10** SMS and push notifications | INT (notifications) | Reach without the app | **Blocked** | Provider credentials | Medium |
| **CC-11** Voice intake and voice legal Q&A | Miranda AI (Stanford CodeX 2026), 80-22 (BITS Pilani voice RAG), NyayaSarthi (voice-first navigator) | Accessible intake | **Blocked** | Speech provider credentials and an evaluation set | Low |
| **CC-12** Interface in Indian languages | Supreme Court Hackathon 2024, 80-26, MigrAssist, LegalAI / LawGic (IIIT Nagpur), CerebrumX | Usable by staff and clients in their own language | **Not started** | UI localisation needs no credentials. Multilingual AI answers are blocked on evaluation sets | Medium |
| **CC-13** Know-your-rights and legal-aid information centre: guided rights, legal-aid eligibility, structured decision trees | SIH1283 (Quantum Quokkas, Code Omega), 80-25, 80-79, Know Your Rights (Hack the Law 2025), MigrAssist, MedLex AI, NyayaSarthi (legal awareness, specialised safety portals), Legal Kaki | Citizen-facing help | **Not started** | Outside the current users (firms). Content must be sourced and checked by an advocate | Low |
| **CC-14** Legal-aid referral and collaboration with NGOs and volunteer lawyers | FreeLoya (JusticeTech Nigeria), LegalAI / LawGic (lawyer/NGO connection) | Pro bono workflows | **Not started** | Later phase | Low |
| **CC-15** Legal service marketplace: advocates, arbitrators, mediators, notaries, document writers | 40-35, 80-10, SIH1286 (Dayananda Sagar), Nyaay, NyayaSarthi (lawyer marketplace), Discovery AI (connects users to lawyers) | Referral network | **Not started** | Separate product. Needs a professional-conduct review before launch | Low |
| **CC-16** Message delivery and failure tracking | AUT D | Proof that reminders were sent | **Partial** | Exists: in-app notification records and the integration status endpoint. Missing: an external delivery log for each message | Medium |

## 6. Automation and agents

| Idea | Sources | What it adds to LEXFLOW | Status | Blocker / next step | Priority |
|---|---|---|---|---|---|
| **AU-01** Durable background jobs: queues, schedules, retries with backoff, idempotency keys, cancellation and recovery | PRI P0-2, AUT, GOV (idempotency keys), ARCH, Trigger.dev, Temporal (long-running), PX (WorkflowAutomationService) | The base for reminders, digests and agents | **Partial** | Exists: an in-process extraction queue with retries (`MAX_ATTEMPTS = 3`) and idempotency in auth only. Redis/BullMQ is deferred to Release 2. Needs a dependency approval | High |
| **AU-02** Rules-based lifecycle automation: when X happens, check, ask for approval, then act. Examples: case created → checklist and proposed team; document uploaded → scan, classify, index, notify; hearing changed → update calendar and notify; status changed → re-evaluate tasks; archived → retention record | AUT A, 80-62 (automatic task creation), INNOVATION_MAP Batch 3 | Removes routine clicks; every rule is audited | **Not started** | Planned for Batch 3: in-process, no new infrastructure, approval always required before anything leaves the firm | High |
| **AU-03** Approvals inbox / unified work queue: approvals, proposed deadlines, documents to review, agent exceptions | UX-7, UX ("approval inbox"), 80-66 (approval chains), API G (approval workflows), PRI P0-4 | One place to approve everything | **Partial** | Exists: separate approval points for AI outputs and order proposals. Missing: one inbox and multi-step chains. Planned for Batch 3 | High |
| **AU-04** Automation Studio: visual trigger → condition → approval → action builder with templates and test runs | 40-39, 80-61, UX-4, AUT E, PRI P2-11, SEL-13 and SEL flagship 05 (Workflow Intelligence), n8n, Camunda | Firms configure their own workflows | **Not started** | Build after AU-01 and AU-02 | Medium |
| **AU-05** Recurring tasks and @mentions | API G | Routine compliance work and collaboration | **Not started** | Exists: task dependencies and comments. Missing: recurrence rules and mention notifications | Medium |
| **AU-06** Agent platform and Agent Control Centre: orchestrator plus specialised agents (document, research, case, hearing, deadline, client, compliance, billing) | AG, PRI P2-12, PRI ("three features" #2 Autonomous Operations), HK9 (top-five #1 Autonomous Matter Engine: Cura + Nasir.AI + Court Navigator), NyayaOS (agents and MCP), LexEdge (router agent and quality gate), LexOrchestrator, Claude for Legal (managed-agent workflows), Mastra, LangGraph.js | Controlled automation of whole matter processes | **Blocked** | Needs a framework decision (Mastra or LangGraph.js, after a small proof of concept), which is a dependency approval. Needs GV-01 and GV-02 first | Medium |
| **AU-07** Individual agents (from "The agents I would actually build"): Case Intake, Document Intelligence, Chronology, Legal Research, Citation Verification, Order Intelligence, Hearing Preparation, Case Monitoring, Client Communication, Billing Intelligence, Compliance, Case Closure | AG | Each agent may only propose; humans confirm | **Partial** | Deterministic versions exist for Order Intelligence (DC-01), Hearing Preparation (readiness), Compliance and Case Closure (closure check), and Chronology (timeline). The others map to CC-03, DE-03, RC-05, RC-02, DC-02, CC-08 and BP-03. Agent versions wait for AU-06 | Medium |
| **AU-08** Scheduled digests: morning brief of today's hearings, deadlines and urgent tasks; weekly matter progress and workload reports; monthly billing and outstanding summaries; daily failed-integration and overdue-workflow checks | AUT C | Proactive oversight | **Partial** | Exists on demand: dashboard, daily board, needs-attention, workload and billing summary. Missing: scheduled delivery (AU-01) | Medium |
| **AU-09** Workflow engines and integration automation: Trigger.dev, Temporal, Camunda, n8n | AG (framework comparison), ARCH | Reliability for long processes | **Blocked** | Dependency approval. The research advises against installing all of them; choose one after a proof of concept | Low |

## 7. Billing and practice operations

| Idea | Sources | What it adds to LEXFLOW | Status | Blocker / next step | Priority |
|---|---|---|---|---|---|
| **BP-01** Client retainers and retainer intelligence | API H, 80-76 | Advance fees tracked against invoices | **Not started** | Builds on the billing module (`billing`) | High |
| **BP-02** Payment reminders and reconciliation | API H (payment reminders, payment reconciliation, outstanding receivables), baseline table ("Billing: automation and financial reconciliation") | Faster collection | **Partial** | Exists: invoices, payments, receipts, client statements and CSV export. Missing: reminders (AU-01) and bank reconciliation | Medium |
| **BP-03** Billing intelligence: draft time and expense entries suggested from hearings and tasks | AG (Billing Intelligence agent) | Less unbilled work | **Not started** | Next: rule-based suggestions (for example after a hearing outcome is recorded) for the advocate to confirm | Medium |
| **BP-04** Legal operations analytics and benchmarking: turnaround times, workload, document processing, overdue tasks, firm-level trends | 40-40, 80-80, PRI P3-20, PX (Reports → litigation analytics; LegalAnalyticsService), API J (organisation-level analytics) | Partners see where time goes | **Partial** | Exists: dashboard, workload insights and billing summary. Missing: trend and turnaround reports | Medium |
| **BP-05** Departments, team expertise and access review (monthly dormant-user report) | API B (departments, access review), AUT C (monthly access review), PX (Team → expertise) | Better staffing and security hygiene | **Partial** | Exists: department field on staff profiles, membership suspension, custom roles. Missing: expertise tags and an access-review report | Medium |
| **BP-06** Usage metering and cost controls for AI and agents | API J (usage metering), GOV (model and token cost, cost controls) | Predictable AI spend | **Partial** | AI input and output usage is recorded in audit metadata (`usageInput`, `usageOutput`). Missing: organisation budgets, limits and a usage report | Medium |
| **BP-07** Payment gateway and accounting integration | INT (payments, invoicing and accounting provider) | Online payment of invoices | **Blocked** | Provider credentials | Medium |

## 8. Integrations

| Idea | Sources | What it adds to LEXFLOW | Status | Blocker / next step | Priority |
|---|---|---|---|---|---|
| **IN-01** Indian Kanoon research connection: judgment search, related precedents, citation retrieval, research history | INT (very high, second integration), Legal Mitra, PRI | The source behind RC-01 to RC-08 | **Blocked** | Licensed API key and terms review. Search snippets are never treated as verified authority | High |
| **IN-02** eCourtsIndia third-party API and MCP (case, order, cause-list and statute tools) | DI ("Legal research integrations"), MCP | A faster route to DC-02 | **Blocked** | Review of terms, coverage, provenance, pricing and permitted use. It is not an official Government of India API | Medium |
| **IN-03** India Code: Central Acts and legislation | INT (very high), DI (prefer official primary sources) | Official statute text for RC-12 and RC-13 | **Blocked** | Authorised access and terms review | High |
| **IN-04** DigiLocker verified document retrieval | INT (medium) | Verified identity and records at intake | **Blocked** | Partner onboarding | Medium |
| **IN-05** Gmail and Outlook: email intake, case association, attachment classification, communication history | INT (Gmail medium; Email), AUT D | Email lands on the right matter | **Blocked** | OAuth credentials and a data-protection review | Medium |
| **IN-06** Cloud storage connectors: Google Drive, OneDrive | INT (storage) | Import from where files already are | **Blocked** | OAuth credentials. S3-compatible storage already works | Low |
| **IN-07** Microsoft Word integration (add-in) | INT (documents), Mike, Stella, AcidFyre ClauseBot, CLAUSIF.AI | Review where lawyers already draft | **Blocked** | Microsoft add-in registration and credentials | Low |
| **IN-08** E-signature provider | INT, API F | Sign documents electronically where the law and the court permit it | **Blocked** | Choosing a provider and its credentials | Medium |
| **IN-09** Enterprise SSO | INT (identity), API A | Large-firm sign-in | **Blocked** | Identity-provider credentials and a dependency approval | Low |
| **IN-10** Integration Marketplace: connection status, scopes, last sync, error history, rate-limit status, configuration; record provider, API version, data location, retention, licensing, limits, read-only or write | UX-8, INT ("Build an Integration Marketplace"), PRI P2-15, PX (IntegrationAdapterService) | Each firm turns on only what it needs | **Partial** | Exists: an admin status endpoint for email, storage, malware scan and monitoring (`/organizations/current/integrations`). Missing: per-connector records and settings | Medium |
| **IN-11** Foreign legal and regulatory sources: CourtListener (US), LawNet (Singapore), Jus Mundi (arbitration), Cellar API and OFAC feeds, QuickBooks and Plaid | DI, Oversight, Dialogue AI, Risk IQ, Cura | Not relevant to an India-first product | **Rejected** (for now) | Outside the target jurisdiction. Sanctions screening could return under CC-04 if a firm needs it | Low |
| **IN-12** Business registry lookups | Stella | Counterparty checks at intake | **Blocked** | Authorised data access | Low |
| **IN-13** Legal dataset discovery | CaseConnect (Council of Europe Digital Future of Justice 2.0) | Find usable legal datasets | **Not started** | Research task only | Low |

## 9. Security and governance

| Idea | Sources | What it adds to LEXFLOW | Status | Blocker / next step | Priority |
|---|---|---|---|---|---|
| **GV-01** Least-privilege agent and connector permissions: agents never inherit the starting user's full rights; separate permissions per agent and per connector | GOV ("critical insight"), PRI P0-5, SOIT | Stops an agent leaking data or acting beyond its job | **Not started** | Required before AU-06 and PL-01 | High |
| **GV-02** Agent run records and Agent Operations Centre: run ID, tenant, user, matter, agent, model and prompt versions, trigger, tools, permission checks, sources, inputs and outputs, cost, approvals, before/after values, failures, retries, replay | GOV (ten-item list), UX-5, PRI P0-5, SOIT, OpenTelemetry GenAI conventions, Trigger.dev, Camunda, The Accountable Wallet (traceable initiator, permission, approval, execution) | Proves what automation did | **Partial** | Exists: stored AI outputs with review status, and audit logs. Missing: the run model, tool traces, cost and replay | High |
| **GV-03** Human-approval policy matrix: what is allowed, what needs confirmation and what stays human-only (finalise deadlines, send external messages, file documents, delete evidence, change financial records) | GOV (permissions model), AG ("Important design rule") | Clear rules for every automated action | **Partial** | Exists in practice: AI only drafts, and order proposals need approval. Missing: one central, configurable policy table that automation checks | High |
| **GV-04** Prompt-injection protection and red-team tests for agents and uploaded documents | GOV | Safe AI over untrusted files | **Partial** | See `docs/security/AI_ASSISTANT.md`. Missing: a recorded red-team evaluation set, including unauthorised tool-execution cases. Blocked on that evaluation set | High |
| **GV-05** No arbitrary URL access or shell for agents; network egress policy | GOV, SOIT | Limits damage from a hijacked agent | **Not started** | Applies when agents arrive (AU-06) | Medium |
| **GV-06** Multi-factor authentication | API A | Protects firm accounts | **Not started** | A TOTP library needs a dependency approval | High |
| **GV-07** Login history and suspicious-login detection | API A | Detects account takeover | **Not started** | Sessions are already recorded (`UserSession`); add a login-event history and alerts | Medium |
| **GV-08** Permission-change history | API A | Who changed whose access, and when | **Partial** | Role and user changes are audited (`auditService` in `roles.service.ts` and `users.service.ts`). A dedicated history view is missing | Low |
| **GV-09** RBAC plus attribute-based rules (ABAC) | GOV, PRI | Finer control than roles | **Partial** | Exists: RBAC, matter-level access and restricted matters. Missing: general attribute rules | Low |
| **GV-10** Short-lived credentials and a secrets manager | GOV | Smaller blast radius | **Partial** | Exists: secrets in environment variables and PAN encryption. Missing: a managed secret store and rotation | Low |
| **GV-11** OpenTelemetry tracing | INT (high), ARCH, GOV | End-to-end traces | **Not started** | Dependency approval. Sentry is already wired in (`shared/monitoring/sentry.ts`) | Medium |
| **GV-12** Backup status, disaster recovery and a tested restore | API J | Recovery from data loss | **Not started** | The owner's notes say backup and restore have never been tested. Next: write a restore drill on `lexflow_preview`, never on `lexflow_db` | High |
| **GV-13** Load and performance testing | Roadmap phase 8 ("production hardening") | Confidence before launch | **Not started** | No load-test suite found. Playwright E2E exists | Medium |

## 10. UI/UX

| Idea | Sources | What it adds to LEXFLOW | Status | Blocker / next step | Priority |
|---|---|---|---|---|---|
| **UX-01** Executive Command Centre / practice risk radar: matter health, deadlines, hearings, workload, overdue work, finances, alerts | UX-1 | One screen for partners | **Partial** | Exists: dashboard and needs-attention. Missing: one risk radar per matter combining readiness, overdue obligations, unbilled work, stale matters and conflicts (Batch 3) | High |
| **UX-02** Matter Intelligence Workspace: overview, timeline, documents, hearings, tasks, people, financials, communications and AI insights in one place | UX-2 | Less tab-hopping | **Partial** | Exists: the case detail page with tabs for these areas. Missing: communications (CC-06) and a unified insights panel | Medium |
| **UX-03** Document Intelligence Studio: PDF viewer, source highlights, extracted fields, annotations, comparison, review status, provenance | UX-3, OpenContracts, Mike, Stella, OpenSpecter | Review extracted data against the page | **Not started** | Depends on DE-01, DE-02 and DE-09 | High |
| **UX-04** Global command palette with actions | UX ("five UX details") | Find and act from anywhere | **Partial** | Exists: Ctrl/⌘+K global search (`features/search/GlobalSearch.tsx`). Missing: actions such as "new task" or "record outcome" | Medium |
| **UX-05** Source-linked AI answers: clicking a statement opens the original page and text | UX ("five UX details"), DI | Trust in AI output | **Partial** | Exists: page citations in answers. Missing: jump-and-highlight in a viewer (DE-02) | High |
| **UX-06** Activity timeline that shows who or what started each change and what changed | UX ("five UX details") | Clear history, including automation | **Partial** | Exists: case events and audit logs. Missing: a before/after view and agent initiators (GV-02) | Medium |
| **UX-07** Persistent matter context on every agent, document and task | UX ("five UX details") | Users never lose which matter they are in | **Partial** | Documents and tasks carry their case. Agents do not exist yet | Low |
| **UX-08** Mobile-ready interface | ARCH (experience layer) | Advocates use phones in court | **Not started** | No mobile-specific QA was found. Next: a phone-width Playwright pass on the daily board and hearings | Medium |

## 11. Platform and MCP

| Idea | Sources | What it adds to LEXFLOW | Status | Blocker / next step | Priority |
|---|---|---|---|---|---|
| **PL-01** LEXFLOW MCP server exposing permission-checked tools: `search_cases`, `get_case`, `get_case_timeline`, `search_documents`, `get_document_text`, `get_page_source`, `list_hearings`, `list_tasks`, `propose_task`, `search_authorities`, `verify_citation`, `start_workflow`, `request_approval` | MCP, PRI P2-15, OpenContracts MCP, eCourtsIndia MCP, Mastra MCP, Stella (MCP gateway), Sound Suite (MCP analysis tools), NyayaOS | AI clients use the same secure services as the web app | **Blocked** | Needs per-agent scopes (GV-01) and a dependency approval for an MCP SDK | Medium |
| **PL-02** Webhooks | API J | Firms connect their own tools | **Not started** | Signed payloads and a retry log (AU-01) | Medium |
| **PL-03** API keys for external clients | API J | Machine access per organisation | **Not started** | Scoped keys with audit | Medium |
| **PL-04** Bulk import of clients, cases and hearings | API J (import/export) | Fast onboarding of an existing firm | **Not started** | Export already exists. Next: CSV import with dry-run and duplicate checks | High |
| **PL-05** Organisation-level feature flags | API J | Roll features out safely | **Partial** | Integrations switch on through environment configuration. Missing: per-organisation flags | Low |
| **PL-06** Hybrid and vector search | ARCH ("add hybrid/vector capabilities where justified"), DI step 7, Sound Suite (semantic search) | Better recall for research and similarity | **Partial** | Exists: PostgreSQL full-text search over document chunks with page numbers. Missing: vector search, which needs a dependency approval (for example pgvector) and an embedding provider | Medium |
| **PL-07** Reusable AI skills and local or self-hosted models | Mike (skills, local models), LQ.AI (self-hosted, skills, governed background agents), Claude for Legal (practice skills, connectors) | Privacy-sensitive firms can keep data in-house | **Not started** | The AI provider registry (`shared/ai/registry.ts`) is the extension point. A local provider needs a dependency approval and an evaluation set | Medium |
| **PL-08** Dedicated graph engine (Neo4j) | 5C-1 ("possible dedicated graph engine later") | Large graphs | **Not started** | Only if PostgreSQL proves insufficient for CI-02 | Low |
| **PL-09** Product packaging as LEXFLOW Core, Intelligence and Connect | Hackathon research "My strongest recommendation" | Clear product tiers | **Not started** | A business decision, not code | Low |

## 12. Rejected ideas

| Idea | Sources | What it would have added | Status | Reason | Priority |
|---|---|---|---|---|---|
| **RJ-01** Predicting case outcomes, who will win, or "resolution risk"; Monte Carlo outcome simulation; predictive legal analytics | NOT, CounterClaim Eagle (outcome simulation), No Human Intelligence, NyayaPaksh (predictive analytics), LexAI / Jurius (resolution indicators) | Outcome forecasts | **Rejected** | Legal and ethical risk; advocates decide. Descriptive analytics only (CI-05, CI-12) | — |
| **RJ-02** Automatic legal decisions and AI-generated court orders | NOT | Automated decisions | **Rejected** | The advocate decides; AI only proposes | — |
| **RJ-03** Blockchain for every document | NOT, VaultX / SIH1284 | Tamper evidence | **Rejected** | SHA-256 plus an append-only audit (and DE-17's hash chain) gives the same evidence more simply | — |
| **RJ-04** A fully autonomous legal agent that files, sends, deletes or changes finances on its own | NOT ("defer"), AG ("Important design rule") | Hands-off operation | **Rejected** | Human authorisation is always required for these actions (GV-03) | — |
| **RJ-05** Facial recognition for clients | NOT | Identity checks | **Rejected** | Unnecessary, and against data protection | — |
| **RJ-06** Public sharing of confidential documents | NOT | Easy sharing | **Rejected** | Confidentiality; use DE-29 controls instead | — |
| **RJ-07** Unauthorised scraping of eCourts, court portals or judgment sites; storing entire copyrighted judgment collections | INT ("critical warning"), DI ("Do not build an unauthorised court-portal scraper") | Free court data | **Rejected** | Scraping without authorisation and possible terms or copyright breach | — |
| **RJ-08** Treating search snippets or unverified citations as legal authority | INT, DI ("a citation search result is not proof") | Faster research | **Rejected** | It would fabricate legal authority | — |
| **RJ-09** Claiming a file is legally admissible because it has a hash | 5C-3, DI | Marketing claim | **Rejected** | Admissibility depends on procedural and evidentiary requirements, not on a hash | — |
| **RJ-10** Agents querying the database directly, or inheriting the user's full permissions | ARCH, GOV | Simpler agents | **Rejected** | Bypasses tenant isolation and access control | — |
| **RJ-11** Installing every framework (six agent and workflow platforms, a separate vector database, a message broker) because competitors use them | AG ("Don't install all six"), ARCH | — | **Rejected** | Choose one after a proof of concept, and only when existing tools fall short | — |
| **RJ-12** Copying code from AGPL-3.0 projects such as OpenSpecter | OSS licence note | Faster build | **Rejected** | The licence would bind LEXFLOW. Study the ideas only; MIT projects (Mike, OpenContracts) need a licence check before any reuse | — |
| **RJ-13** Investigation network graphs of phone numbers, devices, UPI IDs and bank accounts | Sandhan (SIH 2026 repository) | Criminal-network leads | **Rejected** | Out of scope for a law-firm product and heavy personal data. Only shared-party links between the firm's own matters are adopted (CI-01) | — |

---

## Study references (not features)

The research lists these for study, not for copying. Check the licence, maintenance and security of each before reusing anything.

| Project | What to study (from the research) | Licence as stated in the research |
|---|---|---|
| Mike / MikeOSS | Matter and document workspaces, skills, citation verification, Word integration, local models, tamper-evident exports | MIT |
| OpenContracts | Document data model, annotations, provenance, citation edges, review workflow, MCP | MIT |
| Stella | Unified workspace, Word editing, tabular extraction, approvals, anonymisation, MCP gateway | Not stated |
| OpenSpecter | Matter projects, AI with citations, tabular review, reusable workflows | AGPL-3.0 (do not copy) |
| Sound Suite | PDF ingestion, OCR fallback, semantic search, timeline, contradiction, citation and privilege tools | Not stated |
| LexEdge Open Legal Agents | Router agent, Indian BNS/BNSS/BSA orientation, quality gate | Not stated |
| Claude for Legal | Practice skills, connectors, managed-agent workflows | Not stated |
| SOIT | Governed agent runtime: permissions, secrets, egress, cost, audit, replay | Not stated |
| Docling | Layout-aware parsing, OCR and table extraction | MIT |
| NyayaOS, LQ.AI, LexOrchestrator, Prism Legal OS | Judicial workflow agents and MCP; self-hosted skills and playbooks; eight specialist agents; drafting and approvals workspace | Not stated |
| Mastra, LangGraph.js, Trigger.dev, Temporal, n8n, Camunda | Agent and workflow frameworks (see AU-06, AU-09) | Not stated |

Competition sources named in the research: Smart India Hackathon 2023 (SIH1283–1286) and 2024; Supreme Court of India Hackathon 2024; IIIT Allahabad HackerFest 2025 (LexAI); IIIT Bangalore Nyaya Setu; Code4Change 2025–26; BITS Pilani PS Chronicles 2025; NIT Patna ByteVerse 2026 (NyayaSarthi); K.J. Somaiya Level Up 2025 (Legal Mitra); Google Cloud GenAI Exchange 2025 (LegalSummary.AI); IIIT Nagpur ESOC-X-HACK 2025; Srujana 2025; ILTN × vibecode.law Vibeathon 2026; Stanford CodeX 2026; Hack the Law Cambridge 2025; King's LLM × Law 2024; LexisNexis Asia AI Hackathon 2026; WashU Law vibe-coding challenge; Singapore LIT and Global Legal Hackathon 2019; JusticeTech Nigeria; University of Ilorin 2026; University of Hong Kong 2025; AIxPravo 2026; Paul Hastings hackathon 2026; Council of Europe Digital Future of Justice 2.0. The research lists AIRo and MapMyJustice only as "legal-tech solution", with no idea to extract. All of these sources are provenance only, with no claim about their maturity.

---

## Already built (for reference)

These research ideas are built (or built apart from details tracked above). Evidence is in `INNOVATION_MAP.md`.

| Idea | Sources | Where it lives |
|---|---|---|
| Billing, GST invoices, receipts, payments, client statements, CSV export | Pocket Lawyers, API H | Commit `8498780`; `backend/src/modules/billing`, `frontend/src/features/billing` |
| Time and expense tracking, including advocate fees and court fees as an expense category | API H | `backend/src/modules/time` (`/time-entries`, `/expenses`) |
| Conflict-of-interest engine with inline checks on client and party forms | 40-34, 80-68, AIxPravo | Commit `8498780`; `backend/src/modules/conflicts` |
| Hearing preparation and readiness (ten explained checks, dashboard widget, board chips) | 40-5, 80-37, SEL-8 and flagship 03, AG (Hearing Preparation) | Commit `8498780`; `backend/src/modules/preparation` |
| Document integrity: SHA-256 re-verification of every version (INTACT / ALTERED / MISSING) and copy verification without storing the copy | T15-5 (core), 40-17 (core), NyayaVault, VaultX | Commit `8498780`; `/documents/:id/integrity`, `/documents/verify-copy` (custody extras are in DE-16) |
| Document version history with uploader and timestamps, and an access log | 80-49, API F | `backend/src/modules/documents` (`DocumentVersion`, `DocumentAccessLog`) |
| Malware scanning of uploads (ClamAV, feature-flagged) | API F | `backend/src/shared/security/malware-scan.ts` |
| Obligations engine for court directions | Nasir.AI (court-order half) | `backend/src/modules/obligations`, `frontend/src/features/compliance` |
| AI matter assistant: drafts with source list, citation refusal, human review | Precedent AI pattern, Hallucin8 principle | `backend/src/modules/ai`, `docs/security/AI_ASSISTANT.md` |
| Document text reading (TXT, DOCX), page-cited search and answers stored for approval | LegalSummary.AI, SEL flagship 01 (partly) | `backend/src/modules/intelligence` |
| Matter gaps (missing or stale information) | DI, 40-20 (partly) | `/intelligence/cases/:id/gaps` |
| Case closure check | 40-9, 80-70, AG (Case Closure) | `/cases/:id/closure-check` |
| Case handover | 80-39 | `POST /lawyers/:id/handover`, `frontend/src/features/team/HandoverDialog.tsx` |
| Needs-attention checks, including stale matters (`MATTER_STALE`), hearing clashes and overdue work | AUT A (inactive matter), UX principle "put the work in front of them" | `backend/src/modules/insights`, `frontend/src/features/insights/NeedsAttention.tsx` |
| Hearing conflict detection (advocate blocking, courtroom informational) | 80-65 | `/hearings/conflicts` |
| Hearing outcomes, adjournment reasons and the adjournment chain | API E | `/hearings/:id/outcome` |
| Advocate availability | API E | `backend/src/modules/lawyers` |
| Task dependencies and comments | API G | `/tasks/:id/dependencies`, `/tasks/:id/comments` |
| Client and case duplicate checks | API C | `/clients/duplicate-check`, `/cases/duplicate-check` |
| Courts, court locations and courtrooms; CNR and case-number references | API D | `backend/src/modules/courts`, `/cases/:id/references` |
| Sessions list and revoke, account lockout, invitation expiry, membership suspension, organisation switching, custom roles | API A, API B | `backend/src/modules/auth`, `users`, `roles` |
| Owner data export (data portability) | API J | `/organizations/current/export` |
| API versioning (`/api/v1`), rate limiting, uniform errors, health endpoint | API J | `backend/src/app.ts` |
| PII encryption (PAN) | GOV (encrypted secrets and data) | `backend/src/shared/security/pii.ts` |
| iCalendar export of hearings | INT (calendar, partial) | `/hearings/calendar.ics` |
| Global search (Ctrl/⌘+K) | UX ("five UX details", partial) | `frontend/src/features/search/GlobalSearch.tsx` |
