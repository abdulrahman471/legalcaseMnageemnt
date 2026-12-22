# LEXFLOW Intelligence — AI Roadmap

> **Status update, 2026-12-22 (later the same day).** The items marked IN_PROGRESS below were built and tested in the working tree: migrations `20261223090000`–`090300` (applied to `lexflow_test` and `lexflow_preview` only), TXT/DOCX extraction, page chunks and search, chronology, record check, document Q&A with page citations, and advocate approval of AI answers. PDF text and OCR remain **BLOCKED** on dependency approval. Current statuses: [ENTERPRISE_FEATURE_MATRIX.md](ENTERPRISE_FEATURE_MATRIX.md) (features 2, 3, 5, 6, 18, 36). Architecture: [DOCUMENT_INTELLIGENCE.md](../architecture/DOCUMENT_INTELLIGENCE.md). The text below is the original plan and is kept as written.

> **Status date:** 2026-12-22. Branch `feat/release-1-mvp`. Repository-grounded: every "exists" claim names a file.
> **Scope:** features 1–10, 36, 43, 45, 49 and 50 of the 50-capability list. The status of all 50 is in [ENTERPRISE_FEATURE_MATRIX.md](ENTERPRISE_FEATURE_MATRIX.md); the overall plan is in [FUTURE_PRODUCT_ROADMAP.md](FUTURE_PRODUCT_ROADMAP.md).
> **Statuses:** VERIFIED_COMPLETE · PARTIALLY_IMPLEMENTED · IMPLEMENTED_UNVERIFIED · NOT_IMPLEMENTED · BLOCKED_EXTERNAL. **IN_PROGRESS** means an engineer is building it in the working tree for the current release and it is not done. Only `schema.prisma` changes exist for it so far, with no migration.
> **Non-negotiables** (from [AGENTS.md](../../AGENTS.md), [docs/security/AI_ASSISTANT.md](../security/AI_ASSISTANT.md) and [PRODUCT_REQUIREMENTS.md](../PRODUCT_REQUIREMENTS.md) "Out-of-Scope"):
> - No automated legal advice.
> - No guarantee about statutory limitation.
> - No AI writes to official case fields without a person confirming it.
> - No scraping of eCourts, High Court or Supreme Court portals.
> - No fabricated statutes or case citations, including in tests and fixtures.

---

## 1. What exists today (baseline)

| Building block | Evidence | Verified by |
|---|---|---|
| **Matter assistant.** Four draft kinds: `case_brief`, `hearing_prep`, `next_steps`, `client_update`. A draft is returned and not stored; the user can save it as an internal note labelled "AI-assisted" with the user named as reviewer. | `backend/src/modules/ai/*` (`DRAFT_KINDS` in `ai.types.ts`), `frontend/src/features/ai/MatterAssistant.tsx`, `AiSettingsCard.tsx` | `backend/test/ai-assistant.test.ts`, run with a **fake provider only**. No live provider call has been made. |
| **Provider-neutral interface.** `DraftProvider`, a structured-output schema, and failure reasons. | `backend/src/shared/ai/provider.ts`, `registry.ts`, `anthropic-provider.ts`; `AI_PROVIDER` is `off` or `anthropic` (`backend/src/config/env.ts`) | same |
| **Name pseudonymisation.** Party and client names become `[PARTY-n]` / `[CLIENT]` before sending and are put back in the reply. | `backend/src/shared/ai/pseudonymise.ts` | unit tests in `ai-assistant.test.ts` |
| **Citation check against the matter's own records.** Every point must carry keys that were actually sent (`H3`, `N1`); a point left with no valid key is flagged "No source, check". | `ai.service.ts`; [AI_ASSISTANT.md §5](../security/AI_ASSISTANT.md) | `ai-assistant.test.ts` |
| **Per-firm opt-in** (owner only), a per-member rate limit (30/hour, in-memory), and audit events `ai.draft`, `ai.draft_failed`, `ai.settings_update` with no prompt or reply text. | `Organization.aiAssistantEnabled`, `aiIncludePartyNames` (migration `20261222140000_ai_assistant_settings`); `aiDraftRateLimit` in `backend/src/middleware/security.ts` | `ai-assistant.test.ts` (the limit value itself is not exercised: AI-04) |
| **Transaction guard.** A provider call inside `withTenant` fails in development and test, and is logged in production. | `assertNoOpenTransaction` in `backend/src/shared/db/prisma.ts` (working tree, unstaged) | `backend/test/transaction-guard.test.ts` (untracked, IN_PROGRESS) |
| **Rule-based "Needs attention" checks.** No AI. Checks include: `HEARING_OUTCOME_MISSING`, `HEARING_CLASH`, `HEARING_UNASSIGNED`, `NEXT_DATE_MISSING`, `TASK_OVERDUE`, `MATTER_STALE`, `CLOSED_NOT_ARCHIVED`. | `backend/src/modules/insights/*`, `frontend/src/features/insights/NeedsAttention.tsx` | `backend/test/insights.test.ts` |
| **Append-only matter timeline** (record-based chronology). | `CaseEvent` model (UPDATE/DELETE blocked by trigger), `GET /cases/:id/events` | `cases-hearings.test.ts`, `database-security.test.ts` |
| **Document vault.** Versions, SHA-256 on upload, access log, private visibility, ClamAV hook. | `Document`, `DocumentVersion`, `DocumentAccessLog`; `backend/src/shared/security/{file-validation,malware-scan}.ts` | `document-versions.test.ts`, `documents-tasks.test.ts`, `malware-scan.test.ts` |

### IN_PROGRESS for this release (not done)

In the working tree, `backend/prisma/schema.prisma` has unstaged additions, with **no migration yet**:

- `DocumentExtraction`: one per version. Status `QUEUED`/`PROCESSING`/`COMPLETED`/`FAILED`/`UNSUPPORTED`; method `PDF_TEXT`/`PDF_OCR`/`DOCX`/`TEXT`/`IMAGE_OCR`; a fixed `errorCode`; a lease in `lockedUntil` with `attempts`.
- `DocumentChunk`: per page, or per section for DOCX/TXT; `pageIsSection`.
- `AiOutput`: a stored draft with status `DRAFT`/`APPROVED`/`REJECTED`, reviewer, and `contentJson` holding sources.

The engineer is also building:

- document text extraction (PDF, DOCX, TXT, OCR);
- page-level chunks with full-text search;
- source-grounded matter Q&A;
- chronology generation;
- stored AI outputs with lawyer approval.

These close part of features 2, 3, 5, 6, 18 and 36. None of them is described as done anywhere in this roadmap.

**Gates every slice must pass before it touches a real firm:**

- `migration-reviewer` approves the new tables. They need `FORCE ROW LEVEL SECURITY`, composite tenant FKs, and explicit grants. Grants must be explicit because of DEF-PRIV: default privileges give future tables full DML to runtime roles.
- `tenant-isolation-reviewer` and `ai-safety-reviewer` have reviewed the slice.
- The owner has recorded the AI provider's data terms in `docs/API_CREDENTIAL_REGISTER.md` ([AI_ASSISTANT.md §7](../security/AI_ASSISTANT.md)).
- There is a DPDP processing basis for sending client documents to a third-party model ([IMPLEMENTATION_BACKLOG.md §4 Stage 6](IMPLEMENTATION_BACKLOG.md)).

---

## 2. Architecture for LEXFLOW Intelligence (fits the modular monolith)

```
documents.service (upload) ──► document_extractions (QUEUED)       [request ends here]
                                     │  worker claims by lease (lockedUntil)
                                     ▼
            extraction worker (separate Node process, same codebase)
            ├─ re-validate signature, size, page and time limits
            ├─ parse in a child process with a hard timeout and memory cap
            ├─ OCR only if a page has no text layer, and only when enabled
            └─ withTenant(orgId) ─► document_chunks (page text) + status/errorCode
                                     │
matter Q&A / chronology / hearing prep (ai module)
  1. withTenant: retrieve chunks via documentAccessWhere(auth) + caseAccessWhere(auth)
  2. transaction closed ─► provider call (assertNoOpenTransaction)
  3. withTenant: validate citations (doc, version, page must be in the retrieved set) ─► ai_outputs (DRAFT)
  4. lawyer approves or rejects ─► audit ai.output_approved / ai.output_rejected
```

**Design rules**

1. **Retrieval uses the same access helpers as the rest of the API.** There is no separate index that bypasses `documentAccessWhere`. A chunk inherits the access of its document, including `PRIVATE` visibility and client-only documents (DOC-ACC-01).
2. **The worker's identity.** Claiming a job across tenants needs `lexflow_system`, because claiming scans every firm. All reading and writing of document content runs as `lexflow_app` inside `withTenant(job.organizationId)`. The worker never holds a transaction across parsing or OCR.
3. **Search, first step:** PostgreSQL full-text search on `document_chunks`. Use the `simple` configuration, or per-language configurations: English stemming fails on Devanagari and other Indic scripts.
4. **Search, second step:** `pgvector`. It needs an image that ships the extension (the stock `postgres:17` image does not), an embedding provider decision (feature 49), and a cross-tenant retrieval test. INTEGRATION_AUDIT #30 has the acceptance test.
5. **Stored outputs are drafts.** Nothing in an `AiOutput` is written to `cases`, `hearings`, `tasks` or `case_events` until a person approves it. Approving may offer creating tasks or deadlines through the normal forms. Approval never writes them directly.
6. **Logging.** Logs and audit carry counts, ids, codes and durations only. Document text, prompts and replies are never logged. Remember the audit sanitizer drops metadata keys that look like secrets, so name counters `usageInput`, not `inputTokens`.

**Proposed permission keys.** Today the AI routes are gated by `cases:read` plus the firm switch; `ai:settings` uses `org:manage`. New keys proposed:

| Key | Default roles |
|---|---|
| `ai:use` | Owner, Admin, Senior Advocate, Advocate, Associate, Paralegal |
| `ai:approve` | Owner, Senior Advocate, Advocate (the lead on the matter) |
| `research:read` | Not granted to any role until feature 1 is unblocked |

**Rollout of new keys:** add them to `packages/shared/src/permissions.ts`, then roll out to existing firms with `backend/scripts/sync-system-roles.ts`. That script is being added for RBAC-09 and is in the working tree. Moving AI from `cases:read` to `ai:use` changes behaviour; it needs a sync and a release note.

---

## 3. Feature specifications

### F01 · AI Legal Research Engine — **BLOCKED_EXTERNAL**

| Aspect | Detail |
|---|---|
| Evidence | Nothing exists. [AI_ASSISTANT.md §2](../security/AI_ASSISTANT.md): "It does not research law." BL-R3-05 is planned. `ResearchMaterial` is designed only ([DATABASE_SCHEMA.md](../DATABASE_SCHEMA.md) §I). |
| Business value | Advocates spend significant time locating judgments and statutory text. A research tool that only quotes verifiable sources saves that time without the risk of fabricated authority. |
| Personas | Senior Advocate, Advocate, Associate, Paralegal (drafting support). |
| Functional | <ul><li>Natural-language query over **licensed or permitted corpora only**.</li><li>Results list the source, court, date and neutral citation **as returned by the source**.</li><li>Answer synthesis only over retrieved passages, each quoted with a pinpoint.</li><li>Save results to a matter as research notes.</li><li>No answer without at least one retrieved passage.</li></ul> |
| Architecture | <ul><li>New module `backend/src/modules/research/` (6 files) behind a `LegalSourceProvider` interface in `backend/src/shared/legal-sources/`. Each source is one adapter.</li><li>Synthesis reuses `shared/ai/provider.ts`. Retrieval runs outside any transaction.</li></ul> |
| DB | <ul><li>`research_queries` (orgId, caseId?, userId, query hash, source ids, createdAt).</li><li>`research_items` (saved passage, source, citation-as-returned, retrievedAt, url).</li><li>RLS and composite FKs on both.</li><li>Do not cache licensed text beyond what the licence allows.</li></ul> |
| API | <ul><li>`POST /research/search`</li><li>`POST /research/answer`</li><li>`POST /cases/:id/research-items`</li><li>`GET /cases/:id/research-items`</li></ul> |
| Frontend | `frontend/src/features/research/`: search page plus a matter "Research" panel. Every passage shows its source badge and an "Open on source" link. |
| Security | <ul><li>`research:read`. Licence terms enforced per firm, since a seat-based licence may bind to users.</li><li>Queries can reveal strategy: audit `research.search` with a query hash, not the text.</li><li>Client names are never sent to an external research provider.</li></ul> |
| External | <ul><li>A commercial licence and API for a law-report database (SCC Online / Manupatra-type, INTEGRATION_AUDIT #36).</li><li>Terms review before any bulk reuse of India Code or the Supreme Court judgment portal (`scr.sci.gov.in` is CAPTCHA-protected; [INDIAN_LEGAL_SOURCE_REGISTER.md §1](../research/INDIAN_LEGAL_SOURCE_REGISTER.md)).</li><li>The AI provider's data terms.</li></ul> |
| Tests / acceptance | <ul><li>Every displayed citation resolves to a source record returned by the adapter in that request (fake adapter in CI).</li><li>A model-invented citation is stripped and flagged.</li><li>Cross-tenant saved items return 404.</li><li>No passage text appears in logs.</li></ul> |
| Priority · deps | P3, gated on a licence. Depends on F02, F19, F49. |

### F02 · Citation Verification Engine — **PARTIALLY_IMPLEMENTED** (internal records) · IN_PROGRESS (page citations)

| Aspect | Detail |
|---|---|
| Evidence | Draft points cite only record keys that were sent; unknown keys are removed and counted, and an unsupported point is flagged (`ai.service.ts`; `ai-assistant.test.ts`). IN_PROGRESS: citations to `(document, version, page)` against retrieved `DocumentChunk` rows. |
| Business value | Stops the most dangerous AI failure in legal work, a confident but unsupported statement, before a lawyer relies on it. |
| Personas | Every AI user, and reviewers approving `AiOutput`. |
| Functional | Three tiers: <ol><li>**Internal records** (done).</li><li>**Document pages** (IN_PROGRESS). A quoted span must occur in the cited chunk, checked by normalised substring or fuzzy match with a threshold.</li><li>**External authority** (blocked with F01). A citation is shown only if the licensed source resolves it.</li></ol>Unverifiable citations are flagged, never silently kept. |
| Architecture | A pure function library `backend/src/shared/ai/citations.ts`, extracted from `ai.service.ts`. It is shared by drafts, Q&A, chronology and research. |
| DB | <ul><li>`AiOutput.contentJson` stores per-claim `sources[]` with `verified: true/false` and the reason.</li><li>No new table for tiers 1–2. Tier 3 uses `research_items`.</li></ul> |
| API | Verification is part of the producing endpoints. `GET /ai/outputs/:id` returns per-claim verification status. |
| Frontend | <ul><li>Per-claim badges "Source checked" and "No source, check" (the latter already exists).</li><li>Click-through to the document page viewer.</li></ul> |
| Security | <ul><li>A source the caller cannot open is treated as unverifiable. Its title is never revealed.</li><li>Prompt injection inside documents cannot mark its own claims as verified, because verification is computed server-side.</li></ul> |
| External | Tier 3 only: licensed source (F01). |
| Tests / acceptance | <ul><li>A fabricated page number fails verification.</li><li>A quoted span absent from the page fails.</li><li>A source from another matter or firm is rejected.</li><li>The existing tests stay green.</li></ul> |
| Priority · deps | P1 (tier 2 in the next release). Depends on F36 and the chunks being built now. |

### F03 · Matter Memory — **PARTIALLY_IMPLEMENTED** · IN_PROGRESS (stored outputs)

| Aspect | Detail |
|---|---|
| Evidence | <ul><li>Append-only `case_events` timeline.</li><li>Notes (`CaseNote`, threads, pinned).</li><li>AI drafts saved as internal notes (`MatterAssistant.tsx`).</li><li>IN_PROGRESS: `AiOutput` (stored, reviewable drafts) and `DocumentChunk` (document text).</li></ul> |
| Business value | <ul><li>Institutional memory of a matter that survives handover (BL-R1-07 exists).</li><li>New team members get a reviewed summary rather than reading the whole file.</li></ul> |
| Personas | Advocate taking over a matter, Senior Advocate, Paralegal. |
| Functional | <ul><li>A per-matter "memory" view: approved AI outputs, pinned notes, key events and key documents.</li><li>"What changed since I last looked" (events since the user's last view).</li><li>A memory is only what a person approved. Rejected or draft outputs are labelled.</li></ul> |
| Architecture | <ul><li>No new store. Memory is a **read model** over `AiOutput(APPROVED)`, `CaseNote(isPinned)`, `CaseEvent` and `DocumentChunk`, assembled in `ai.service` or a new `matter-intelligence` service in the ai module.</li><li>Avoids a duplicate "memory" table that could drift from the source of truth.</li></ul> |
| DB | `case_view_markers` (orgId, caseId, userId, lastViewedAt), RLS, for "since last visit". Everything else already exists or is IN_PROGRESS. |
| API | <ul><li>`GET /cases/:id/memory`</li><li>`POST /cases/:id/memory/viewed`</li></ul> |
| Frontend | A "Matter memory" card on the Overview tab of `CaseDetailPage.tsx`; it links into the Assistant tab. |
| Security | <ul><li>Each item filtered by its own permission (`notes:read`, `documents:read` + `documentAccessWhere`).</li><li>Memory must never become a side channel to private notes or documents.</li></ul> |
| External | None. |
| Tests / acceptance | <ul><li>An accountant sees no notes or documents in memory.</li><li>A handed-over advocate sees approved outputs.</li><li>A rejected output never appears as approved.</li></ul> |
| Priority · deps | P2. Depends on F18 (AI-output approval slice) and F36. |

### F04 · AI Case Risk Intelligence — **NOT_IMPLEMENTED**

| Aspect | Detail |
|---|---|
| Evidence | None. The insights module is rule-based operational risk, not merits risk (`backend/src/modules/insights/insights.service.ts`). [AI_ASSISTANT.md §2](../security/AI_ASSISTANT.md): "It does not give an opinion on the merits." |
| Business value | Partners need early warning on matters drifting into trouble: missed steps, adjournment streaks, stale matters, unassigned hearings, and missing documents for the next stage. |
| Personas | Senior Advocate / Partner, Case Manager, Branch Manager. |
| Functional | <ul><li>**Operational risk only** in scope: an explainable, rule-plus-AI score built from adjournment count, stage age, missing outcomes, overdue tasks, missing-information items (Q&A slice), and an upcoming hearing without prep.</li><li>Each factor is listed with its source records.</li><li>**Not in scope:** outcome or win-probability prediction. It is legal advice and tends to anchor lawyers. Revisit only with a validated dataset and a separate ethics review.</li></ul> |
| Architecture | <ul><li>Extend `insights.service.ts` with new codes (`ADJOURNMENT_STREAK`, `STAGE_AGEING`, `PREP_MISSING`).</li><li>AI "missing information" items come from stored `AiOutput` of kind `missing_info` (Q&A slice) after approval.</li></ul> |
| DB | None at first: computed on read. Later, a `matter_risk_snapshots` table if trends are needed (F44). |
| API | Extend `GET /insights` with `?caseId=` (exists) and a severity. Add `GET /cases/:id/risk` (factors). |
| Frontend | A risk panel on `CaseDetailPage` Overview; sorting by risk on `CasesPage`. |
| Security | <ul><li>Computed over `caseAccessWhere(auth)` only.</li><li>A partner-wide view needs `cases:read_all`.</li><li>No client-visible exposure.</li></ul> |
| External | None for operational risk. |
| Tests / acceptance | <ul><li>Each factor has a fixture test.</li><li>An unassigned member sees no risk for other matters.</li><li>No factor appears without at least one record id.</li></ul> |
| Priority · deps | P2. Depends on F05, F20 and F44 (trends). |

### F05 · Automatic Case Chronology — **PARTIALLY_IMPLEMENTED** · IN_PROGRESS

| Aspect | Detail |
|---|---|
| Evidence | <ul><li>Record-based timeline: `CaseEvent` + `GET /cases/:id/events` + `TimelineTab` in `CaseDetailPage.tsx`.</li><li>IN_PROGRESS: a document-derived chronology stored as `AiOutput` (kind `chronology`) with page citations.</li></ul> |
| Business value | Building a list of dates from pleadings and orders is hours of paralegal work per matter. It is also central to hearing preparation and to written submissions. |
| Personas | Paralegal, Associate, Advocate. |
| Functional | <ul><li>Extract dated events from the matter's extracted documents. Each event has a date, an optional date precision, a description, and a source `(doc, version, page, quote)`.</li><li>Merge with system events (`case_events`).</li><li>Mark conflicts where two sources give different dates for the same event.</li><li>The lawyer edits, approves, or rejects each row.</li><li>Export to DOCX or PDF later (F17).</li></ul> |
| Architecture | <ul><li>Inside the ai module: chunk retrieval, then the provider with a structured `chronology` schema, then citation verification (F02), then `AiOutput`.</li><li>Large matters use map-reduce over chunks. Each batch runs as a job, not in the request, when the page count exceeds a limit.</li></ul> |
| DB | <ul><li>`AiOutput` (IN_PROGRESS).</li><li>Optional later: `chronology_entries` (approved rows), if editing rows individually outgrows `contentJson`.</li></ul> |
| API | <ul><li>`POST /ai/cases/:id/chronology`</li><li>`GET /ai/outputs/:id`</li><li>`POST /ai/outputs/:id/approve`</li><li>`POST /ai/outputs/:id/reject`</li></ul>Exact routes as built by the engineer; record them in `docs/api/openapi.json`. |
| Frontend | A chronology view in the Assistant tab: a table of date, event, source chip, and verification badge, with approve/reject. |
| Security | <ul><li>Only documents the caller can open are used.</li><li>Approval needs `ai:approve` (proposed; until then the engineer's chosen key).</li><li>Approval or rejection is audited.</li><li>**Approving never writes hearing or deadline dates.**</li></ul> |
| External | AI provider terms. |
| Tests / acceptance | <ul><li>A date not present in its cited page is flagged.</li><li>A private document of another user is never used.</li><li>A rejected chronology cannot be approved later without regeneration, if that is the chosen rule; document it either way.</li></ul> |
| Priority · deps | P1 (this release). Depends on F36 and F02. |

### F06 · Hearing Preparation Copilot — **PARTIALLY_IMPLEMENTED** · IN_PROGRESS (document grounding)

| Aspect | Detail |
|---|---|
| Evidence | `hearing_prep` draft kind; the hearing must belong to the matter (`ai.validation.ts`, `ai-assistant.test.ts`). It currently uses records only, not document text ([AI_ASSISTANT.md §2](../security/AI_ASSISTANT.md)). |
| Business value | Walking into court with the last order, pending compliance and key pages is the core daily need of an Indian litigation practice. |
| Personas | Advocate, Associate (appearing), Senior Advocate. |
| Functional | Prep sheet per hearing: <ul><li>purpose;</li><li>last order and its compliance;</li><li>open tasks;</li><li>points to be ready on, each with page cites;</li><li>documents to carry;</li><li>missing items.</li></ul>Stored as `AiOutput` (kind `hearing_prep`), approved by the appearing advocate, and printable alongside the daily board (`/hearings/board`). |
| Architecture | Reuse the `hearing_prep` prompt; add chunk retrieval constrained to the matter. Output goes to `AiOutput`. Courtroom Mode (F42) shows approved prep offline. |
| DB | `AiOutput.hearingId` (nullable composite FK). Add it if not in the engineer's model. |
| API | `POST /ai/cases/:id/drafts` (exists) gains `store: true`, or a new stored-output route as built. |
| Frontend | A "Prepare" button on the `HearingDetailPage` and daily board rows; a print view. |
| Security | As F05. Client-facing material is never mixed in. |
| External | AI provider. |
| Tests / acceptance | <ul><li>Prep for a hearing in another matter returns 404 (exists for drafts).</li><li>Page cites are verified.</li><li>Print view carries an "AI-assisted, reviewed by …" footer.</li></ul> |
| Priority · deps | P1. Depends on F36, F02 and F18. |

### F07 · Legal Document Comparison — **NOT_IMPLEMENTED**

| Aspect | Detail |
|---|---|
| Evidence | Version history and per-version download exist (`DocumentVersion`, `documents.routes.ts` `/:id/versions`, `document-versions.test.ts`). There is no diff. BL-R3-08 lists "version diff". |
| Business value | Spot changes between draft versions, the opponent's amended pleadings, or a counterparty's contract redline. |
| Personas | Advocate, Associate, in-house counsel clients. |
| Functional | <ul><li>Text diff between two versions, or two documents, of the same matter, using extracted text.</li><li>Page-aware: "page 4 → page 5".</li><li>Optional AI summary of material changes, with cites to both sides.</li></ul> |
| Architecture | <ul><li>Deterministic diff in `backend/src/shared/text/diff.ts` (no AI) over `DocumentChunk` text.</li><li>The AI summary is optional and stored as `AiOutput` kind `comparison`.</li></ul> |
| DB | None beyond chunks and `AiOutput`. |
| API | `GET /documents/:id/compare?left=v1&right=v2`; `POST /ai/cases/:id/compare`. |
| Frontend | Side-by-side or inline diff viewer in `frontend/src/features/documents/`. |
| Security | Both documents must pass `documentAccessWhere`. Comparing across matters needs access to both. Audit `document.compare`. |
| External | None. A diff library needs dependency review. |
| Tests / acceptance | <ul><li>An unchanged document shows zero changes.</li><li>An inaccessible right-hand document returns 404 without leaking its title.</li></ul> |
| Priority · deps | P2. Depends on F36. |

### F08 · Contract Intelligence — **NOT_IMPLEMENTED**

| Aspect | Detail |
|---|---|
| Evidence | Only the `DocumentCategory.CONTRACT` enum value exists. |
| Business value | Corporate and commercial practices: clause extraction, obligation and renewal dates, and deviations from the firm's playbook. |
| Personas | Corporate advocates, Associates, in-house legal teams (future portal clients). |
| Functional | <ul><li>Clause segmentation and classification: term, termination, indemnity, governing law, arbitration, stamp duty note.</li><li>Key dates are offered as **suggested** deadlines (F20), which a person confirms.</li><li>Playbook comparison against firm templates (F17).</li></ul> |
| Architecture | <ul><li>Chunks go to the provider with a clause schema, then into `AiOutput` kind `contract_review`.</li><li>Playbooks are stored as firm knowledge (F19).</li></ul> |
| DB | `contract_playbooks` (orgId, name, rules JSON), RLS. |
| API | `POST /ai/documents/:id/contract-review`; CRUD `/knowledge/playbooks`. |
| Frontend | Contract review panel on `DocumentDetailPage`. |
| Security | As F05. Playbooks need `knowledge:manage`. |
| External | AI provider. No stamp-duty computation: rates are state-specific law, and the source must be verified. |
| Tests / acceptance | <ul><li>Suggested dates never create deadlines without confirmation.</li><li>Each clause cites a page.</li></ul> |
| Priority · deps | P3. Depends on F36, F17, F19 and F20. |

### F09 · Evidence Intelligence — **NOT_IMPLEMENTED** (foundations exist)

| Aspect | Detail |
|---|---|
| Evidence | <ul><li>SHA-256 per version (`DocumentVersion.sha256Checksum`).</li><li>Append-only `document_access_logs`.</li><li>`DocumentCategory.EVIDENCE`.</li><li>[Source register §1.4](../research/INDIAN_LEGAL_SOURCE_REGISTER.md): BSA s.63(4) requires a certificate with a hash value. LEXFLOW's hash helps prepare it and **is not** the certificate.</li></ul> |
| Business value | <ul><li>An exhibit register with chain of custody.</li><li>Hash reports that support a s.63 certificate.</li><li>Evidence-to-issue mapping for trial preparation.</li></ul> |
| Personas | Advocate, Paralegal, criminal and commercial litigation teams. |
| Functional | <ul><li>Exhibit register: exhibit mark, description, source, date received, custody events.</li><li>Hash re-verification on demand (closes DOC-HASH).</li><li>Exportable hash report for the advocate to use when preparing the certificate.</li><li>AI tags each exhibit to issues or chronology entries, with cites.</li></ul> |
| Architecture | <ul><li>New `evidence` sub-area in the documents module (keep the 6-file pattern: `exhibits.*` or a new module `evidence`).</li><li>Re-hashing runs as a job.</li></ul> |
| DB | <ul><li>`exhibits` (orgId, caseId, documentId, versionNumber, mark, description, receivedAt).</li><li>`exhibit_custody_events`, append-only with a trigger, as for `case_events`.</li></ul> |
| API | <ul><li>CRUD `/cases/:id/exhibits`</li><li>`POST /documents/:id/versions/:n/verify-hash`</li><li>`GET /cases/:id/exhibits/hash-report`</li></ul> |
| Frontend | An Exhibits tab on the matter; a hash-report print view that states it is **not** a statutory certificate. |
| Security | `documents:read` and `documents:download` checks. The custody log is append-only. Audit every export. |
| External | None. Do not ship certificate wording as a legal form without legal review. |
| Tests / acceptance | <ul><li>A tampered stored file fails re-verification.</li><li>An UPDATE on the custody log is refused by the trigger.</li></ul> |
| Priority · deps | P2. Depends on F36 (for AI tagging) and F27. |

### F10 · Multi-Agent Legal Workforce — **NOT_IMPLEMENTED**

| Aspect | Detail |
|---|---|
| Evidence | None in the product. (`docs/architecture/LEXFLOW_AGENT_ORCHESTRATION.md` is about *coding* agents, not product features.) |
| Business value | Run multi-step preparation in the background (intake summary, chronology, missing info, prep sheet) so lawyers review results rather than start from scratch. |
| Personas | Advocate (requester), Senior Advocate (approver). |
| Functional | <ul><li>Named, scoped agents ("Chronology agent", "Hearing prep agent", "Intake summariser"), each a **fixed pipeline of tools** with a declared permission set.</li><li>They run as the requesting user, never with more access.</li><li>Every output is an `AiOutput` DRAFT.</li><li>Consequential actions go through Approval (F18): creating tasks, sending to a client, changing a date.</li></ul> |
| Architecture | <ul><li>**Merged with F50** into one agent runtime on the job system. See [FUTURE_PRODUCT_ROADMAP.md §4](FUTURE_PRODUCT_ROADMAP.md).</li><li>Tool registry in `backend/src/shared/ai/tools/`, each tool a thin wrapper over an existing **service** function, never the repository, so RBAC and audit stay in one place.</li><li>No free-form agent loop with open tool choice in the first version: a deterministic plan with AI steps.</li></ul> |
| DB | <ul><li>`agent_runs` (orgId, caseId, agentKey, requestedById, status, step log without content).</li><li>`agent_run_steps`.</li></ul> |
| API | <ul><li>`POST /ai/agents/:key/runs`</li><li>`GET /ai/agent-runs/:id`</li><li>`POST /ai/agent-runs/:id/cancel`</li></ul> |
| Frontend | An "Agents" drawer on the matter; a run-status timeline; results land in the Assistant tab for review. |
| Security | <ul><li>Agents inherit the requesting member's `auth` at run time, and permissions are re-checked at each step, because a member may be suspended mid-run.</li><li>Per-firm and per-member budgets.</li><li>Kill switch (`aiAssistantEnabled`).</li></ul> |
| External | AI provider. |
| Tests / acceptance | <ul><li>Suspending a member mid-run stops the next step.</li><li>An agent cannot call a tool outside its declared set.</li><li>No action executes without approval.</li></ul> |
| Priority · deps | P3. Depends on F18, F31 (job runtime), F49 and F05. |

### F36 · Document OCR Pipeline — **NOT_IMPLEMENTED** · IN_PROGRESS (this release)

| Aspect | Detail |
|---|---|
| Evidence | <ul><li>Upload validation by signature, extension and MIME, with ClamAV (`backend/src/shared/security/file-validation.ts`, `malware-scan.ts`; `documents-tasks.test.ts`, `security-hardening.test.ts`).</li><li>IN_PROGRESS: `DocumentExtraction`/`DocumentChunk` in `schema.prisma` (working tree, no migration), plus the worker being built.</li><li>DOC-TX (storage write inside a DB transaction) is being fixed in `documents.service.ts` (working tree).</li></ul> |
| Business value | Indian court records are often scanned PDFs: certified copies, orders, vakalatnamas. Without text there is no search, Q&A or chronology. |
| Personas | Everyone who uploads; indirectly every AI feature. |
| Functional | <ul><li>Extract text from PDF (text layer), DOCX, TXT; OCR for scanned PDFs and images (PNG/JPEG/TIFF if accepted).</li><li>Per-page output; status and fixed error codes (`ENCRYPTED`, `TOO_LARGE`, `TIMEOUT`, `MALFORMED`, `UNSUPPORTED`).</li><li>Re-extraction on a new version.</li><li>An "OCR quality unverified" label for OCR pages.</li><li>The original file is never modified (BL-R3-02).</li></ul> |
| Architecture | <ul><li>See §2. Parsing runs in a child process with CPU-time and memory limits; the worker process is separate from the API.</li><li>Limits: max bytes per type (also BL-SEC04), max pages, max seconds per page, max total characters.</li><li>Encrypted PDFs get `ENCRYPTED`, with no password prompt in the first version.</li><li>Indic-language OCR needs the matching language data; quality is unverified until tested on synthetic samples.</li></ul> |
| DB | IN_PROGRESS models, plus the migration with RLS, composite FKs and grants. `document_chunks.text` must be covered by the same grants and RLS as `documents`. |
| API | <ul><li>`GET /documents/:id/extraction` (status).</li><li>`POST /documents/:id/versions/:n/re-extract` (`documents:write`).</li><li>Chunk text is served only through Q&A/search endpoints, never as a bulk dump.</li></ul> |
| Frontend | Extraction status chip on `DocumentsPages.tsx` and the detail page; a "Text not available: scanned, OCR off" message. |
| Security | <ul><li>Signature re-checked in the worker.</li><li>No shell execution of user files; no path from user input (storage keys only).</li><li>Child process with no network.</li><li>Malware scan before parsing.</li><li>No document text in logs, Sentry (`monitoring-scrub.test.ts` pattern) or audit.</li><li>Chunk reads go through `documentAccessWhere`.</li></ul> |
| External | Parser and OCR libraries need licence and maintenance review and owner approval (AGENTS.md rule 12; 7-day minimum release age in `pnpm-workspace.yaml`). A cloud OCR provider is **not** assumed: it would be a new subprocessor outside India (INTEGRATION_AUDIT §H3). |
| Tests / acceptance | <ul><li>Fixtures (synthetic only): text PDF, scanned PDF, encrypted PDF, malformed PDF, DOCX, oversize file, zip renamed `.pdf`.</li><li>Each ends in the right status.</li><li>A job for firm A never writes firm B rows.</li><li>A worker crash leaves the job re-claimable after the lease expires.</li><li>No text appears in logs.</li></ul> |
| Priority · deps | P1 (this release). Depends on DOC-TX, BL-SEC04 and the job runner. |

### F43 · Voice Assistant — **NOT_IMPLEMENTED**

| Aspect | Detail |
|---|---|
| Evidence | None. |
| Business value | Hands-free capture in court corridors: dictate an outcome, next date or note right after a hearing. |
| Personas | Advocate, Associate, court clerk. |
| Functional | <ul><li>**Dictation only**, in the first version: speech to text into the hearing-outcome form or a note draft. The user confirms before anything is saved.</li><li>Voice commands that change data are out of scope until F18 approvals and the mobile app exist.</li></ul> |
| Architecture | <ul><li>Browser-side capture in the Courtroom Mode PWA (F42).</li><li>Transcription by a server-side adapter `shared/speech/` behind a provider interface, mirroring `shared/ai/provider.ts`.</li><li>On-device recognition (browser Web Speech API) varies by browser and may send audio to the browser vendor. Disclose this, or disable it.</li></ul> |
| DB | None. Audio is not stored by default. |
| API | `POST /speech/transcribe` (size and time limited; rate limited per member). |
| Frontend | A mic button on the outcome dialog (`HearingDialogs.tsx`) and the notes composer. |
| Security | <ul><li>Audio is client-confidential. Off by default, with a per-firm opt-in like the AI switch.</li><li>No retention.</li><li>Audit counts only.</li></ul> |
| External | **BLOCKED_EXTERNAL for production:** a speech provider with Indian English and Indic language support and suitable data terms, or a self-hosted model on GPU hosting (F49). |
| Tests / acceptance | <ul><li>A transcript never auto-saves.</li><li>Disabled firm → 403.</li><li>Oversize audio → 413.</li></ul> |
| Priority · deps | P3. Depends on F42 and F49. |

### F45 · Legal Knowledge Graph — **NOT_IMPLEMENTED**

| Aspect | Detail |
|---|---|
| Evidence | None. The relational data already forms a graph: `Client` ↔ `Case` ↔ `CaseParty` ↔ `CaseLawyer` ↔ `Hearing` ↔ `Court`. |
| Business value | <ul><li>Cross-matter insight: same opposing counsel, same judge, same counterparty, related matters.</li><li>It also powers the conflict engine (F13).</li></ul> |
| Personas | Senior Advocate, Partner, conflicts officer. |
| Functional | <ul><li>Entity resolution for people and organisations across `clients`, `case_parties` and counsel names.</li><li>"Related matters" panel.</li><li>Graph exploration restricted to accessible matters.</li></ul> |
| Architecture | <ul><li>**No graph database.** PostgreSQL tables `entities` and `entity_links` with recursive CTEs. A separate graph store would duplicate tenant and RLS enforcement.</li><li>AI-assisted entity matching produces suggestions that a person confirms.</li></ul> |
| DB | <ul><li>`legal_entities` (orgId, kind, normalisedName, aliases).</li><li>`legal_entity_links` (orgId, entityId, targetType, targetId, role).</li><li>RLS; indexes on normalised name.</li></ul> |
| API | <ul><li>`GET /entities/search`</li><li>`GET /entities/:id/links`</li><li>`GET /cases/:id/related`</li></ul> |
| Frontend | A "Related" panel on the case and client pages; an entity page. |
| Security | <ul><li>Links to matters the caller cannot open are counted, not described. This follows the existing `POST /cases/duplicate-check` rule ("unassigned matters counted, not described").</li><li>Ethical walls (F22) must filter the graph.</li></ul> |
| External | None. |
| Tests / acceptance | <ul><li>A walled matter is never revealed through graph traversal.</li><li>Cross-firm entities never link.</li></ul> |
| Priority · deps | P3. Depends on F13 and F22. |

### F49 · Hybrid AI Infrastructure — **PARTIALLY_IMPLEMENTED**

| Aspect | Detail |
|---|---|
| Evidence | <ul><li>Provider-neutral `DraftProvider` with a registry (`backend/src/shared/ai/provider.ts`, `registry.ts`).</li><li>One real adapter (`anthropic-provider.ts`), with model `claude-opus-5-5` configurable through `AI_MODEL`.</li><li>A fake provider for tests.</li><li>`AI_PROVIDER` is an enum, `off` or `anthropic` (`env.ts`).</li></ul> |
| Business value | <ul><li>Lets a firm choose: cloud model (quality), India-hosted or self-hosted model (residency), or none.</li><li>Lets LEXFLOW route cheap tasks (classification, extraction) to smaller models.</li></ul> |
| Personas | Firm owner (policy), platform operator. |
| Functional | <ul><li>Per-task model routing, e.g. a smaller tier for classification and the larger tier for drafting. Choose current models from the provider's documentation at the time.</li><li>Per-firm provider policy: cloud allowed, India-only, or off.</li><li>Embeddings provider for F36 stage 2.</li><li>Usage metering per firm (feeds F30).</li><li>Fallback when a provider is down (fail closed, show an error; never silently switch to a provider the firm did not allow).</li></ul> |
| Architecture | <ul><li>Extend `registry.ts` into a router keyed by task and firm policy.</li><li>Add `EmbeddingProvider` and `TranscriptionProvider` interfaces beside `DraftProvider`.</li><li>A self-hosted option is an adapter for an OpenAI-compatible or vendor-specific inference server. Treat that as a new integration requiring `integration-reviewer`.</li></ul> |
| DB | <ul><li>`Organization.aiProviderPolicy` (enum).</li><li>`ai_usage` (orgId, day, task, provider, model, usageInput, usageOutput). Name counters so the audit sanitizer keeps them.</li></ul> |
| API | <ul><li>`GET /ai/status` (exists) extended with the policy.</li><li>`PATCH /ai/settings` (exists) extended.</li><li>`GET /ai/usage` (owner).</li></ul> |
| Frontend | `AiSettingsCard.tsx`: policy selector and a usage view. |
| Security | <ul><li>Keys are server-side only (already true).</li><li>A policy change is audited.</li><li>A self-hosted endpoint must use TLS and authentication. Never send data to an endpoint configured by a tenant: an endpoint URL is an operator setting, not a firm setting.</li></ul> |
| External | Each provider's commercial and data-use terms. GPU hosting in India for self-hosting (paid). |
| Tests / acceptance | <ul><li>An India-only firm never routes to a non-India provider (fake adapters).</li><li>Usage rows match calls.</li><li>Provider down → 503 with audit.</li></ul> |
| Priority · deps | P2. Feeds F01, F10, F30, F36 and F43. |

### F50 · Autonomous Workflow Agents — **NOT_IMPLEMENTED**

| Aspect | Detail |
|---|---|
| Evidence | None. |
| Business value | Event-driven automation, for example: <ul><li>"when an order is uploaded → extract next date → propose hearing + tasks";</li><li>"when an adjournment is recorded → propose re-dated tasks";</li><li>"when a client email is received → summarise into the matter".</li></ul>Re-dating already exists manually (BL-R1-03). |
| Personas | Case Manager, Paralegal, Advocate (approver). |
| Functional | <ul><li>Triggers come from domain events (`case_events` types, document extracted, hearing outcome).</li><li>Agents **propose**; people approve through F18.</li><li>Per-firm enable list.</li><li>Dry-run mode.</li><li>A full trace of what was proposed and why.</li></ul> |
| Architecture | <ul><li>Same runtime as F10 and F31: trigger, then a job, then an agent pipeline, then `approval_requests`.</li><li>"Autonomous" means it starts automatically. It **never** completes consequential actions automatically: filing, sending to clients, changing dates, or billing.</li></ul> |
| DB | <ul><li>Reuses `agent_runs` and `approval_requests` (F18).</li><li>`automation_rules` (shared with F31).</li></ul> |
| API | As F31 and F10. |
| Frontend | Workflow Studio (F31) with an "AI step" node; an approvals inbox. |
| Security | <ul><li>A rule runs with the permissions of a named "rule owner" member, re-checked at run time. If the owner is suspended, the rule is disabled.</li><li>Loop and fan-out limits.</li><li>Per-firm cost cap.</li></ul> |
| External | AI provider. |
| Tests / acceptance | <ul><li>A rule cannot act on a matter its owner cannot open.</li><li>A rule loop is detected and stopped.</li><li>Nothing is committed without approval.</li></ul> |
| Priority · deps | P3. Depends on F10, F18 and F31. |

---

## 4. Sequencing for LEXFLOW Intelligence

| Slice | Features | Gate |
|---|---|---|
| **I-1 (this release, IN_PROGRESS)** | <ul><li>F36 extraction (text first, OCR behind a flag)</li><li>Chunks + full-text search</li><li>F02 tier 2</li><li>Source-grounded matter Q&A</li><li>F05 chronology</li><li>Missing-information list</li><li>`AiOutput` approval (F18 slice)</li><li>F06 grounding</li></ul> | <ul><li>Migration review</li><li>Tenant and AI-safety reviews</li><li>Provider terms recorded</li><li>Synthetic-only pilot</li></ul> |
| I-2 | F03 memory · F07 comparison · F09 exhibits · F04 operational risk · F49 routing and usage | I-1 accepted by pilot lawyers |
| I-3 | F10 + F50 agent runtime (with F31) · F08 contract review · F45 entity graph | Approvals (F18) generalised; job runtime in place |
| Gated | F01 research · F02 tier 3 · F43 voice (production) | Licence or provider contract signed |
