# LEXFLOW innovation map: hackathon and legal-tech research → LEXFLOW

_Last updated 2026-12-23. Status is shown only where there is evidence for it: code and tests in this repository, or the stated blocker._

**Status values**

- **Built**: code is merged on `feat/release-1-mvp`, with tests (commit given).
- **Building**: work in progress on this branch.
- **Planned**: it needs a dependency, an approval, licensed data or credentials. The blocker is named in the row.
- **Rejected**: we will not build it, and the reason is given.

**How LEXFLOW adapts these ideas.** We study the workflow a project solved and build it on LEXFLOW's own record. Every adaptation follows the same rules:

- It respects tenant isolation and access to each matter.
- It is audited.
- It is explainable.
- It never decides for the advocate.

We copy no project code.

## Build order (chosen 23 Dec 2026, owner-delegated)

The aim is one platform that combines the strongest workflows from the research. Each idea is built on the firm's own record, so it needs no outside credentials.

1. **Batch 1 (done).** Billing and GST, conflict check, hearing readiness, document integrity.
2. **Batch 2 (building).** Case relationship graph, deadlines proposed from orders, case journey, workload intelligence.
3. **Batch 3 (next).**
   - Practice command centre: one risk radar per matter, combining readiness, overdue obligations, unbilled work, stale matters and conflicts.
   - Approvals inbox: one place for every item a human must approve.
   - Rules-based automation, run in-process with no new infrastructure. Every rule is audited and always asks for approval before anything is sent outside the firm.
4. **Later.** These need licences, credentials or an approved evaluation set; see the Planned rows below.

## Flagship 1: Case Intelligence Graph

| Idea (source) | LEXFLOW status |
|---|---|
| Case relationship graph: appeals, connected matters, IAs (Nyaya, graph research) | **Building**: `case_links` table, `/cases/:id/links` and `/cases/:id/graph`, Graph tab |
| Shared-party links across matters (JuriSpark, Sandhan) | **Building**: name matching reused from the conflict engine; restricted matters are hidden |
| Case chronology from the record and documents (NyayaSarthi, BITS) | **Built** earlier: `/intelligence/cases/:id/timeline` |
| Legal citation graph, precedent treatment and citation verification (IIIT Allahabad LexAI, Hallucin8) | **Planned**. Needs a licensed judgment corpus (Indian Kanoon API or another licensed provider) so that citations are never invented. The AI assistant already refuses unsupported citations (`docs/security/AI_ASSISTANT.md`) |

## Flagship 2: Verified legal intelligence

| Idea | Status |
|---|---|
| Document text extraction, search and questions answered with sources (LegalSummary.AI, Precedent AI) | **Built** earlier: the intelligence module, with page-cited answers and human approval |
| Order-to-deadline extraction (Nasir.AI, Court Navigator) | **Building**: a deterministic extractor that proposes items with the source sentence and page; the advocate approves before anything is created |
| Hearing preparation intelligence (Smart Hearing Assistant) | **Built** in `8498780`: ten explained checks, a dashboard widget and board chips |
| Executable contract obligations (ClauseWise, Nasir.AI) | **Planned**. The obligations engine exists for court directions. Contract clause → rule extraction needs an approved AI evaluation set first |
| Cross-document contradiction detector | **Planned**. Needs entity extraction with source spans (Docling-style layout parsing); evaluate the dependency licence first |
| Multi-agent research (Dialogue AI, CounterClaim Eagle, LexOrchestrator) | **Planned**. Needs a licensed research source and an agent framework decision (Mastra or LangGraph.js; proof of concept first) |
| IPC → BNS mapping (NyayaMitra) | **Planned**. Must be built from the official text of the Bharatiya Nyaya Sanhita, 2023 and checked by an advocate before release. No unverified table will ship |

## Flagship 3: Evidence and workflow automation

| Idea | Status |
|---|---|
| Evidence integrity vault: hashes, versions, access log (NyayaVault, VaultX SIH1284) | **Built** in `8498780`: SHA-256 re-verification of every version (INTACT / ALTERED / MISSING), plus checking a copy without storing it. Access log and versions existed before. We do not claim legal admissibility |
| Conflict-of-interest engine (AIxPravo, idea 34/68) | **Built** in `8498780`: a page plus inline checks on client and party forms |
| Case journey and next steps (Court Navigator) | **Building**: lifecycle stepper with next actions drawn from the record |
| Workload intelligence (SIH LexAI case-flow, Code4Change) | **Building**: per-advocate load bands |
| Billing, GST invoices, receipts and statements (Pocket Lawyers) | **Built** in `8498780` |
| Closure checklist and handover | **Built** earlier |
| Automation Studio, durable jobs and approvals inbox (Trigger.dev, n8n, Camunda patterns) | **Planned**. Needs a queue/worker decision; Redis is deferred to Release 2 (`.env.example`) |

## Connect: integrations

| Integration | Status and blocker |
|---|---|
| eCourts / NJDG case status, cause lists, orders | **Planned**. Authorised access must be established first; no scraping. A third-party API (for example eCourtsIndia) needs a review of terms, coverage and pricing |
| Indian Kanoon, India Code | **Planned**. Needs a licensed API key and terms review |
| Telegram or WhatsApp operations bot (CourtSync, MedLex AI) | **Planned**. Needs provider credentials and a messaging-consent design; the notification layer already abstracts providers |
| Google or Microsoft calendar | **Partial**. iCalendar export exists (`/hearings/calendar.ics`); OAuth sync is planned |
| LEXFLOW MCP server (OpenContracts, eCourtsIndia MCP) | **Planned**. It will expose the same permission-checked services. Needs per-agent scopes first |
| DigiLocker | **Planned**. Needs partner onboarding |

## Rejected

| Idea | Reason |
|---|---|
| Predicting case outcomes or who wins | Legal and ethical risk; never a decision aid on the merits |
| Automatic legal decisions or AI-generated court orders | The advocate decides; the AI only proposes |
| Blockchain for every document | SHA-256 plus an append-only audit gives the same tamper evidence more simply |
| Facial recognition, or public sharing of confidential files | Unnecessary and against data protection |

## Research sources

These were reviewed by the product owner. They are listed for provenance only, with no claim about their maturity:

- Smart India Hackathon 2023 legal problem statements SIH1283–1286.
- Supreme Court of India Hackathon 2024.
- IIIT Allahabad LexAI.
- IIIT Bangalore Nyaya Setu.
- ILTN × vibecode.law Vibeathon 2026: CourtSync, Court Navigator and One Click E-Certified.
- Stanford CodeX 2026: ClauseWise, Miranda AI, Bridge and Cura.
- Hack the Law Cambridge 2025: CounterClaim Eagle, Dialogue AI, JuriSpark and Hallucin8.
- King's LLM × Law 2024: Precedent AI and Nasir.AI.
- LexisNexis Asia 2026: TrialMap and ZRP.
- Open-source projects: Mike (MIT) and OpenContracts (MIT). OpenSpecter is AGPL-3.0, so do not copy its code.
