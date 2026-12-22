# LEXFLOW — AI Matter Assistant: Design and Safeguards

> **Status:** built 2026-12-22. Tested only with a fake provider. No live AI provider has been called from LEXFLOW, so draft quality on real matters is unverified.
> **Owner decision needed before use:** an `ANTHROPIC_API_KEY` under terms suitable for client-confidential material, and the firm owner's opt-in.

## 1. What it does

On a matter's **Assistant** tab, a user can ask for:

- **Case brief:** where the matter stands, procedural history, current position, pending work, gaps in the record.
- **Hearing preparation:** for one chosen hearing of that matter, what it is for, what happened last time, what to do before it, points to be ready on, and gaps in the record.

The result is a **draft**. It is shown once and is not stored. A person can copy it, or save it as an internal note, which is labelled as an AI-assisted draft and names that person as its reviewer.

## 2. What it does not do

- It does not file, send, or change anything. It never edits case data, hearings, tasks or documents.
- It does not research law. It cites only the matter's own LEXFLOW records, never case law, statutes or external sources, and it is told not to invent them.
- It does not read document contents. Only document titles, categories and dates are sent, so it cannot give page references. Page-level citations need document text extraction, which is not built.
- It does not give an opinion on the merits.

## 3. Switches

| Level | Switch | Default |
|---|---|---|
| Server | `AI_PROVIDER=anthropic` and `ANTHROPIC_API_KEY` | `off` |
| Firm | Settings → Organization → AI matter assistant (firm owner only) | Off |
| Firm | "Send real party and client names" (firm owner only) | Off |
| Request | "Include internal notes" (shown only to users who can read notes) | On |

Switching the assistant off also turns "send names" off.

## 4. What is sent

The records are loaded with the same access rules as the rest of the API: the case must be accessible to the user, and each record type needs its own read permission (`hearings:read`, `tasks:read` with task scoping, `notes:read`, `documents:read` with private-document rules). An accountant, for example, sends no notes, documents or hearings.

| Sent | Never sent |
|---|---|
| Case fields (title, numbers, CNR, court, stage, status, dates, description) | Client PAN, phone, email, address |
| Parties' roles and counsel names; party names as `[PARTY-n]` / `[CLIENT]` placeholders unless the owner opted in | Party contact details and addresses |
| Up to 25 hearings, 40 tasks, 25 notes (if chosen), 40 document titles, 40 timeline entries; long fields shortened | Document files or their text |
| | Other matters, other firms, users' details |

Names are replaced before sending and put back in the reply (`backend/src/shared/ai/pseudonymise.ts`). Placeholders do not hide a name that appears in a different spelling inside free text, so the owner opt-in text does not promise complete anonymity.

## 5. How the reply is checked

1. The reply must match a fixed JSON schema (structured output), and is validated again on the server.
2. Every point carries the record keys it relies on (for example `H3`, `N1`). Keys that were not sent are removed and counted in a warning. A point left with no valid key is flagged "No source, check".
3. The model can mark points as uncertain. They are shown with an "Uncertain" badge.
4. Text in records is treated as data: angle brackets are neutralised so a note cannot open or close prompt tags, and the instructions tell the model to ignore instructions found inside records.
5. Refusals, cut-off replies and invalid output are reported as errors. A partial draft is never shown.

## 6. Logging and audit

- Audit `ai.draft`: case, kind, provider, model, records sent, whether notes were included, whether names were masked, token counts, duration, unknown-citation and unsupported-point counts. **No prompt or reply text.**
- Audit `ai.draft_failed`: the same fields plus the failure reason.
- Audit `ai.settings_update`: before and after values.
- The API log records only the failure reason. Prompt and reply text are never logged.

## 7. Provider and privacy

- Calls go from the API server only, so the key never reaches the browser.
- Model: `claude-opus-5-5` (`AI_MODEL`). Adaptive thinking at medium effort. Server-side refusal fallback (`fallbacks: "default"`) is enabled. Timeout `AI_TIMEOUT_MS` per attempt, with 2 SDK retries.
- The SDK is pinned to `@anthropic-ai/sdk` 1.21.0, chosen because it was more than 7 days old at install time.
- **Before enabling for a real firm**, confirm and record in `API_CREDENTIAL_REGISTER.md`: Anthropic's current retention period for API inputs and outputs, that API data is not used for training under the commercial terms, whether zero data retention is available for the account, and where processing takes place. These terms are not asserted here because they must be read from the provider's current commercial terms on the day of the decision.
- Data leaves India. See `docs/integrations/INTEGRATION_AUDIT.md` §H for the localisation assessment.

## 8. Tests

`backend/test/ai-assistant.test.ts` covers, with a fake provider: off by default; owner-only settings with audit; no provider → 503; names masked and restored; no PAN or contact details in the prompt; tag neutralisation; citation checking and warnings; audit without text; notes left out on request; permission-limited context for an accountant; firm isolation and matter assignment; hearing must belong to the matter; provider failures mapped to errors and audited. It also unit-tests the name masker (overlapping names, case, non-Latin script, `$` in names).

Not tested: a real provider call, draft quality, latency and cost.
