# LEXFLOW — Document Intelligence: Architecture and Controls

> **Status (2026-12-22):** TXT and DOCX reading, page-level search, chronology, record check, document Q&A and lawyer review are built and tested against synthetic files with a fake AI provider. PDF text, scanned PDFs and images are **not read yet**: no PDF or OCR library is installed (see §9). No live AI provider has been called.
> Code: `backend/src/shared/extraction/`, `backend/src/modules/intelligence/`, `backend/src/jobs/extraction-worker.ts`, `frontend/src/features/intelligence/`.
> Migrations: `20261223090000_document_intelligence`, `20261223090100_ai_document_text_optin`, `20261223090200_document_intelligence_hardening`, `20261223090300_intelligence_review_followups`.

## 1. What a user gets

On a matter's **Intelligence** tab:

| View | What it does | Uses AI |
|---|---|---|
| Search | Full-text search over the current version of every document the user may open, with page or section and highlighted snippets. Sent as `POST` so search terms never appear in URLs or access logs | No |
| Chronology | Dated timeline from the matter record (filing, hearings, orders) and the dates written in documents, each linked to its page | No |
| Record check | Missing or stale information on the matter (no court, no next date, hearing outcome missing, overdue tasks, unreadable documents, …), most serious first | No |
| Ask the documents | A question or hearing-preparation brief answered **only** from matching passages, each point citing document and page; stored as a draft for an advocate to approve or reject | Yes, if the firm opted in twice (§7) |
| Reading status | Which files were read, which were not, and why, in plain language; re-read on request | No |

Nothing here files, sends or changes a matter. Answers are drafts until an advocate approves them, and approval records who checked them.

## 2. Flow

```
upload / new version / restore
   └─ same DB transaction records the file AND queues an extraction job (document_extractions, QUEUED)

worker (inside the API process, or `pnpm --filter @lexflow/backend worker` on its own)
   1. claim   — system connection, FOR UPDATE SKIP LOCKED, least-recently-served firm first, new claimToken
   2. load    — tenant connection: the version row; a deleted document closes the job (FILE_MISSING)
   3. read    — the stored bytes, outside any transaction, with a size cap and a time limit
   4. detect  — file signature (magic bytes), never the name or the browser's MIME type
   5. extract — a separate short-lived Node process per file (§4)
   6. chunk   — ≤1400 characters, never across a page boundary
   7. record  — tenant connection, one transaction: fenced status update + chunk rows
```

No database transaction is open while a file is read, parsed or sent to an AI provider (`assertNoOpenTransaction`).

## 3. Formats

| Format | Detection | Reader | Page reference |
|---|---|---|---|
| TXT (UTF-8, with or without BOM) | strict UTF-8 decode and no NUL bytes, after no binary signature matched | built in | section (blank-line blocks, ~4000 chars) |
| DOCX | ZIP signature + `word/document.xml` | built in: hardened ZIP reader on `node:zlib` + regex reader for `w:t` | section, split at hard page breaks and Word's last rendered page breaks |
| PDF (text layer) | `%PDF-` | **not installed** → `EXTRACTOR_NOT_INSTALLED` | will be real page numbers |
| Scanned PDF, PNG, JPEG, TIFF, WebP | signatures | **not installed** (OCR) | page / image |
| Legacy `.doc` (OLE2) | `D0 CF 11 E0` | none → `UNSUPPORTED_TYPE` | — |
| Password-protected DOCX (OLE2 with an `EncryptedPackage` stream) | OLE2 signature + stream name | none → `ENCRYPTED` | — |

Sections are labelled "section" in the UI and in citations, never "page", so nobody cites a section number as a page of the filed document.

## 4. Isolation and limits

Each file is parsed in its own `child_process.fork()`:

- **Memory:** `--max-old-space-size=EXTRACTION_MEMORY_MB` (default 512). Exceeding it ends the child → `OUT_OF_MEMORY`.
- **Time:** wall-clock `EXTRACTION_TIMEOUT_MS` (default 120 s), then `SIGKILL` → `TIMEOUT`. The storage read has the same limit.
- **Environment:** only `PATH`, `SystemRoot`, temp and home variables and `NODE_ENV`. No database URL, key or token reaches the child.
- **Output:** stdio ignored, so nothing the parser prints can reach the logs. Results come back over IPC as structured data.
- **No network or file access** is used by the readers; the bytes arrive over IPC, so there is no path to traverse.
- **Shutdown:** stopping the worker starts no new child and kills running ones at once (`stopExtractions`). Their jobs return to the queue as `ABORTED` without using up an attempt or starting a cool-down. A child whose parent disappears exits on IPC disconnect.
- **Storage reads** are aborted by signal after the same time limit, including a request that never answers; the S3 client also has connection (10 s) and request (60 s) timeouts.

ZIP (DOCX) defences: entry count ≤ 2000, total uncompressed ≤ 64 MB, compression ratio ≤ 200, `inflateRawSync` with `maxOutputLength`, CRC-32 check, refusal of ZIP64, encrypted entries, absolute paths and `..` names. XML with a DTD is refused (no entity expansion).

Output caps: `EXTRACTION_MAX_PAGES` (default 1000) and 2,000,000 characters. A file over a cap is read up to the cap and marked "Only the first part of this file was read".

## 5. Errors

Every failure is stored as a fixed code; the UI shows a fixed sentence (`ERROR_MESSAGES` in `intelligence.service.ts`). No parser message, file name or text is stored or logged.

| Code | Status | Retried automatically |
|---|---|---|
| `UNSUPPORTED_TYPE`, `EXTRACTOR_NOT_INSTALLED`, `ENCRYPTED` | UNSUPPORTED | no |
| `MALFORMED`, `TOO_LARGE`, `TOO_MANY_PAGES`, `OUT_OF_MEMORY`, `NO_TEXT` | FAILED | no |
| `TIMEOUT`, `WORKER_CRASHED`, `INTERNAL`, `FILE_MISSING` | FAILED after 3 attempts | yes, up to 3 attempts |

A user may ask for a re-read (rate-limited to 30 per member per hour). It is refused (409) while the file is being read, and for one hour after a `TIMEOUT`, `OUT_OF_MEMORY` or `WORKER_CRASHED` failure, so one heavy file cannot keep a worker busy. Deleting and restoring the document is subject to the same cool-down. Asking while the job is already queued changes nothing. The check and the re-queue are one SQL statement.

## 6. Queue

- Table `document_extractions`, one row per document version.
- Claim: the firm whose last job **started** longest ago goes first, then that firm's oldest job, so one firm's bulk upload does not stall others (tested: two firms with three files each are served A, B, A, B). Several workers can run side by side (`SKIP LOCKED`); if all 32 candidates are being claimed at the same moment, a worker finds nothing and polls again.
- Every claim writes a new `claimToken`. Results, re-queues and failures are written only if the token still matches, so a stalled worker whose lock expired cannot overwrite a newer run.
- A job whose worker died on every attempt is closed as `FAILED / WORKER_CRASHED`.
- `isPending` (set by a trigger from `status`) exists because comparing an enum is not "leakproof" in PostgreSQL, so under row-level security the index on `status` was never used. A boolean comparison is, and the index on `(isPending, queuedAt)` serves the claim (checked with `EXPLAIN` on `lexflow_test`).

Deployment: by default the worker runs inside the API process (`EXTRACTION_WORKER_ENABLED=true`). For production, run the API with `EXTRACTION_WORKER_ENABLED=false` and one or more `node dist/worker.js` processes from the same image.

## 7. Access rules on retrieval

- Every read goes through the tenant connection (RLS on all three tables, `FORCE`d) and filters by `organizationId`.
- Search, chronology and the Q&A context are built only from documents the caller may open now (`documentAccessWhere`: matter access, client-document rules, PRIVATE files only for the uploader and holders of `documents:read_private`), and only from each document's **current** version.
- A stored AI answer is shown only to members who can open **every** document it quotes, checked on every read. That applies to the person who asked too: if a quoted file is later made private, the asker loses sight of the answer.
- Deleting a document closes its waiting or running job and deletes its extracted text in the same transaction (the stored file itself is retained under the firm's retention rules). A worker that was reading it when it was deleted can no longer write its result (tested). Restoring the document queues it to be read again, under the cool-down above.
- Foreign-firm, unknown and invisible matters, documents and answers all return 404.

## 8. Document Q&A (AI)

Gates, in order: a provider is configured (else 503) → the firm switched on the assistant (else 403 `AI_DISABLED`) → the firm owner separately allowed **document text** to be sent (else 403 `AI_DOCUMENT_TEXT_DISABLED`) → the caller can open the matter.

1. The question is turned into a search; the top 10 matching passages (≤1500 characters each) from documents the caller may open are selected. If nothing matches, the request ends with 422 `NO_MATCHING_TEXT` and **no provider call**.
2. Before sending: Indian identifiers are removed and never put back, from passages, the question, document titles and the matter title (PAN, Aadhaar, phone, email, IFSC, bank account → `[PAN]` etc.); party and client names become `[PARTY-n]` / `[CLIENT]` unless the owner opted in, including a name cut in two at the start or end of a passage; angle brackets are neutralised.
3. Each passage is wrapped in a tag carrying a random per-request marker (`<excerpt-1a2b3c4d key="E3" document="…" page="…">`). Text inside a document cannot produce that marker, so it cannot fake a passage boundary or a key.
4. The model must return a fixed JSON shape; every point lists the passage keys it relies on.
5. Checks on the reply: unknown keys are removed and counted; a point with no passage key (the matter record alone does not count) is flagged **No source, check**; a date or number in a point that does not appear in the passages it cites marks the point **Uncertain**; a figure in the summary that is in no passage adds a warning. A fixed first warning says how many passages from how many documents were read and that other pages were not.
6. The answer is stored as a **DRAFT** (`ai_outputs`). Only a member with an advocate profile and edit rights on the matter may approve or reject it, once. Rejection needs a reason. An answer whose cited document has since had a new version is marked "Document updated since" and cannot be approved.
7. The database keeps the answer and the decision unchangeable (trigger `ai_outputs_write_once`), and the application role cannot delete answers.

Audit (no question text, passage text or answer text): `ai.matter_question` (counts, provider, model, usage, identifiers removed, figures unmatched, citation stats), `ai.matter_question_failed` (reason: provider reason, `post_processing`, `empty_output`, `access_lost`, `store_failed`), `ai.output_review` (decision, whether a note was given), `document.extraction_requested`.

The hearing brief is descriptive by design: headings are "What the documents state", "Dates in the documents", "Documents cited above", "Points the documents raise (as written)", "Conflicts or gaps". The model is told not to recommend arguments or predict outcomes.

## 9. PDF and OCR: researched, not installed

Installation is blocked by the repository's 7-day minimum release age policy (`pnpm-workspace.yaml`): resolving any new package also re-resolves already-locked packages younger than 7 days (`rolldown`, `vite`). Exempting them was refused by the session's safety checks, correctly, because it would weaken a supply-chain control. Options: the owner approves a specific, time-limited exemption, or the install waits until the locked versions mature (about 2026-12-28).

Candidate set (licences and versions as researched on 2026-12-22; re-check at install time):

| Package | Version | Licence | Purpose | Notes |
|---|---|---|---|---|
| `pdfjs-dist` | 6.5.438 | Apache-2.0 | PDF text layer, page by page | Mozilla-maintained; run with `isEvalSupported: false`, no font/network fetches, inside the child |
| `@napi-rs/canvas` | 1.2.1 | MIT | rasterise scanned pages for OCR | prebuilt binaries; no build scripts |
| `tesseract.js` | 7.0.0 | Apache-2.0 | OCR (English, Hindi) | WASM; its post-install must stay disabled (`allowBuilds: false`); language data vendored, never downloaded at runtime |
| `@tesseract.js-data/eng`, `/hin` | 1.0.0 | Apache-2.0 | trained data | bundled with the image |
| `sharp` | 0.35.6 | Apache-2.0 (bundled libvips: LGPL-3.0) | image normalisation before OCR | LGPL is acceptable for dynamic linking; note in the licence register |
| `mammoth` | 1.13.1 | BSD-2-Clause | richer DOCX (tables, lists) | optional: the built-in DOCX reader already works |

Once installed, the readers run inside the existing child process, so isolation, limits, error codes, chunking and access rules apply unchanged. Only `readerFor()` and `runExtractor()` change.

## 10. Known limits

- Search uses `to_tsvector('simple')` per query with no full-text index. That is fine at pilot scale (thousands of chunks per matter). A GIN index would not be used under row-level security anyway (`ts_match_vq` is not leakproof); the scaling path is narrowing by `(organization, document, version)`, which the index added in `090200` does.
- Extracted text is stored as plaintext in `document_chunks`, as the files themselves are stored unencrypted at rest by the application (disk/S3 encryption is an infrastructure control). Identifiers are removed only from what is sent to an AI provider, not from stored text. Owner decision recorded as pending in `docs/audit/LEXFLOW_REMAINING_GAPS.md`.
- The Q&A reads at most 10 passages, so an answer can miss relevant pages. The fixed coverage warning says so.
- Chronology dates written as DD/MM/YYYY are read day-first (Indian usage) and flagged as an assumption.
- Not verified: answer quality with a real model, OCR accuracy on Indian court scans, throughput at scale.
