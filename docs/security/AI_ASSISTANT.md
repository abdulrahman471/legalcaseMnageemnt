# LEXFLOW — AI Matter Assistant: Design and Safeguards

> **Status:** built 2026-12-22. Tested only with a fake provider. No live AI provider has been called from LEXFLOW, so draft quality on real matters is unverified.
> Two AI features use these safeguards: the **Assistant** tab (drafts from the matter record, §1–8) and **Ask the documents** on the Intelligence tab (answers from document passages, §9). The second sends document text and needs a second, separate opt-in.
> **Owner decision needed before use:** an `ANTHROPIC_API_KEY` under terms suitable for client-confidential material, and the firm owner's opt-in.

## 1. What it does

On a matter's **Assistant** tab, a user can ask for:

- **Case brief:** where the matter stands, procedural history, current position, pending work, gaps in the record.
- **Hearing preparation:** for one chosen hearing of that matter, what it is for, what happened last time, what to do before it, points to be ready on, and gaps in the record.
- **Next steps:** concrete pending actions on the matter, each tied to the records it comes from. A step can be turned into a task; the task form opens pre-filled and marked "AI suggestion: review before relying on it", and nothing is saved until the person saves it.
- **Client update:** a plain-language status update a lawyer can edit and send themselves. LEXFLOW never sends it.

The result is a **draft**. It is shown once and is not stored. A person can copy it, or save it as an internal note, which is labelled as an AI-assisted draft and names that person as its reviewer.

## 2. What it does not do

- It does not file, send, or change anything. It never edits case data, hearings, tasks or documents.
- It does not research law. It cites only the matter's own LEXFLOW records, never case law, statutes or external sources, and it is told not to invent them.
- The Assistant tab does not read document contents: only document titles, categories and dates are sent. Answers from document text, with page references, are a separate feature (§9) behind a separate opt-in.
- It does not give an opinion on the merits.

## 3. Switches

| Level | Switch | Default |
|---|---|---|
| Server | `AI_PROVIDER=anthropic` and `ANTHROPIC_API_KEY` | `off` |
| Firm | Settings → Organization → AI matter assistant (firm owner only) | Off |
| Firm | "Send real party and client names" (firm owner only) | Off |
| Firm | "Allow document text to be sent" (firm owner only; needs the assistant on; asks for confirmation) | Off |
| Request | "Include internal notes" (shown only to users who can read notes) | On |

Switching the assistant off also turns "send names" and "document text" off. Switching it on again leaves both off.

## 4. What is sent

The records are loaded with the same access rules as the rest of the API: the case must be accessible to the user, and each record type needs its own read permission (`hearings:read`, `tasks:read` with task scoping, `notes:read`, `documents:read` with private-document rules). An accountant, for example, sends no notes, documents or hearings.

| Sent | Never sent |
|---|---|
| Case fields (title, numbers, CNR, court, stage, status, dates, description) | Client PAN, phone, email, address |
| Parties' roles and counsel names; party names as `[PARTY-n]` / `[CLIENT]` placeholders unless the owner opted in | Party contact details and addresses |
| Up to 25 hearings, 40 tasks, 25 notes (if chosen), 40 document titles, 40 timeline entries; long fields shortened | Document files or their text |
| | Other matters, other firms, users' details |

For a **client update**, internal material is also left out, because the draft is meant to be shown to the client (`CLIENT_FACING` in `ai.service.ts`): internal notes, all tasks, the case description, adjournment reasons, every document that is not marked client-visible, and every timeline entry other than case and hearing events. Hearing outcome and order summaries are kept: they record what the court did, which the client is entitled to know. The lawyer still reviews the draft before sending it.

Timeline entries keep their stored title only for system-worded event types (`EVENT_TITLE_SAFE`). Other entries, such as a removed party or a reassigned advocate, are sent by type only ("Party removed"), so a name that was taken off the matter does not reappear in a draft. Adjournment and cancellation entries keep only their fixed wording ("Hearing adjourned"), never the reason typed after it.

The draft rate limiter keeps its count in the API process's memory: with several API replicas the effective limit is 30 per replica, and a restart resets it.

Names are replaced before sending and put back in the reply (`backend/src/shared/ai/pseudonymise.ts`). Placeholders do not hide a name that appears in a different spelling inside free text, so the owner opt-in text does not promise complete anonymity.

## 5. How the reply is checked

1. The reply must match a fixed JSON schema (structured output), and is validated again on the server.
2. Every point carries the record keys it relies on (for example `H3`, `N1`). Keys that were not sent are removed and counted in a warning. A point left with no valid key is flagged "No source, check".
3. The model can mark points as uncertain. They are shown with an "Uncertain" badge.
4. Text in records is treated as data: angle brackets are neutralised so a note cannot open or close prompt tags, and the instructions tell the model to ignore instructions found inside records.
5. Refusals, cut-off replies and invalid output are reported as errors. A partial draft is never shown.

## 6. Logging and audit

- Audit `ai.draft`: case, kind, provider, model, records sent, whether notes were included, whether names were masked, token counts, duration, unknown-citation and unsupported-point counts. **No prompt or reply text.**
- Audit `ai.draft_failed`: the same fields plus the failure reason. Every failure is recorded, including an empty reply (`empty_output`, returned as 502 `AI_INVALID_OUTPUT`) and unexpected errors (`unexpected`, returned as 500 with no internal detail).
- Rate limit: 30 drafts per member per hour, counted per signed-in member (not per IP) and only after authentication and permission checks.
- Audit `ai.settings_update`: before and after values.
- The API log records only the failure reason. Prompt and reply text are never logged.

## 7. Provider and privacy

- Calls go from the API server only, so the key never reaches the browser.
- Model: `claude-opus-5-5` (`AI_MODEL`). Adaptive thinking at medium effort. Server-side refusal fallback (`fallbacks: "default"`) is enabled. Timeout `AI_TIMEOUT_MS` per attempt, with 2 SDK retries.
- The SDK is pinned to `@anthropic-ai/sdk` 1.21.0, chosen because it was more than 7 days old at install time.
- **Before enabling for a real firm**, confirm and record in `API_CREDENTIAL_REGISTER.md`: Anthropic's current retention period for API inputs and outputs, that API data is not used for training under the commercial terms, whether zero data retention is available for the account, and where processing takes place. These terms are not asserted here because they must be read from the provider's current commercial terms on the day of the decision.
- Data leaves India. See `docs/integrations/INTEGRATION_AUDIT.md` §H for the localisation assessment.

## 9. Ask the documents (Intelligence tab)

Architecture, extraction and access rules are in `docs/architecture/DOCUMENT_INTELLIGENCE.md`. AI-specific safeguards:

| Concern | Control |
|---|---|
| Consent | Needs the assistant **and** the document-text opt-in. Either off → 403 before anything is read. |
| What is sent | At most 10 passages (≤1500 characters each) that matched the question, only from documents the asker may open now, only current versions; the matter's title, reference, court, CNR, filing and next-hearing dates. Nothing else from the matter. |
| No match | 422 `NO_MATCHING_TEXT`, no provider call. |
| Names | `[PARTY-n]` / `[CLIENT]` unless the owner opted in, including a name cut at the edge of a passage. Names of other people in a document (witnesses, counsel, family) are **not** masked: they are not known to LEXFLOW as names. The opt-in dialog says so. |
| Identifiers | PAN, Aadhaar, Indian mobile numbers, email addresses, IFSC codes and 9–18-digit account numbers are replaced with `[PAN]` etc. in passages, the question, document titles and the matter title, and never put back. A number split across two passages can escape the patterns. Amounts, dates, case numbers and CNRs are left alone (unit-tested). Pattern-based: an identifier written unusually can get through. |
| Prompt injection | Passages are wrapped in tags with a random per-request marker, so document text cannot fake a boundary or a key; angle brackets in text are neutralised; quotes in document titles are replaced; the instructions say passages are evidence only. |
| Citations | Every point must cite a passage key; a point citing only the matter record is flagged **No source, check**; unknown keys are removed and counted. |
| Figures | A date or number in a point that is not in the passages it cites marks the point **Uncertain**; a figure in the summary found in no passage adds a warning. Catches wrong dates, amounts and section numbers; cannot prove a sentence right. |
| Coverage | A fixed first warning states how many passages from how many documents were read and that other pages were not. |
| No advice | The hearing brief describes what the documents say; the model is told not to recommend arguments, rank the sides or predict outcomes. |
| Human review | Stored as DRAFT. Only a member with an advocate profile and edit rights on the matter approves or rejects, once; a rejection needs a reason. An answer whose cited document changed since cannot be approved. The database enforces that an answer is created only as an unreviewed draft, that content and decision never change, and the application cannot delete answers. |
| Visibility | Re-checked on every read: only members who can open every quoted document now. |
| Failure after the call | If access was lost while the provider answered, or storing failed, the failure is audited (`access_lost`, `store_failed`) because the passages have already left LEXFLOW. If a quoted file was made private meanwhile, the answer is stored as the record of what was sent but the asker gets 404. |

Audit: `ai.matter_question` (passages, documents, names masked, identifiers removed, prompt size, usage, citation and figure checks), `ai.matter_question_failed` (reason), `ai.output_review` (decision, whether a note was given), `ai.settings_update` (includes `documentText`). No question, passage or answer text is written to the audit log or the API log. Request logs record the path only, never the query string (search terms).

Stored text: the answer is stored in `ai_outputs.contentJson` with its sources (document id, page, version), not the passages. The question is stored in `ai_outputs.question`.

## 8. Tests

`backend/test/ai-assistant.test.ts` covers, with a fake provider: off by default; owner-only settings with audit; no provider → 503; names masked and restored; no PAN or contact details in the prompt; tag neutralisation; citation checking and warnings; audit without text; notes left out on request; permission-limited context for an accountant; firm isolation and matter assignment; hearing must belong to the matter; provider failures mapped to errors and audited; client updates leave out private document titles, task details and task events; removed party names do not leak through the timeline; an empty reply is rejected; an unexpected crash returns no internals and is audited. It also unit-tests the name masker (overlapping names, case, non-Latin script, `$` in names).

`backend/test/intelligence.test.ts` covers the document Q&A: both opt-ins required; page citations with names masked and restored; random passage markers; a hostile document with forged tags and a quoted title; identifiers absent from the prompt and counted in the audit; figure mismatch → uncertain; matter-record-only point → unsupported; summary figure warning; no match → no call; no provider → 503; provider failure → audited, nothing stored; hearing brief kind and wording; review by advocates only (paralegal 403); stale answer cannot be approved; PRIVATE documents hide answers from members who cannot open them, including the asker after a file is made private; database refuses to change content or decision, application cannot delete. `backend/test/ai-text-safety.test.ts` unit-tests redaction, the figure check and passage-edge masking.

Not tested: a real provider call, draft quality, latency and cost.
