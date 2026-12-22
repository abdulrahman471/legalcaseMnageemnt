# LEXFLOW — Integration Roadmap

> **Status date:** 2026-12-22. Grounded in the repository and in [docs/integrations/INTEGRATION_AUDIT.md](../integrations/INTEGRATION_AUDIT.md) (50-row provider audit) and [docs/research/INDIAN_LEGAL_SOURCE_REGISTER.md](../research/INDIAN_LEGAL_SOURCE_REGISTER.md).
> **Scope:** the features below, with statuses from [ENTERPRISE_FEATURE_MATRIX.md](ENTERPRISE_FEATURE_MATRIX.md).
> - Features 31–40.
> - The client portal (F46).
> - The India external-dependency register.
>
> F36 (OCR) is specified in [AI_INTELLIGENCE_ROADMAP.md](AI_INTELLIGENCE_ROADMAP.md#f36--document-ocr-pipeline--not_implemented--in_progress-this-release). E-signature is F34 and WhatsApp is F35.

---

## 1. India: what must not be assumed

**No integration may be built on the assumption that an Indian government or court system has an open API.** The source register (§1) found the following. Every item in the table below needs authorised access, an agreement, or onboarding approval before code that calls it is worth writing. Until then the product uses **manual entry, plus a deep link to the official portal, plus provenance labels**. This is already how CNR works in `frontend/src/features/cases/cnr.ts` and `CaseDetailPage.tsx`.

- No public API is documented for third parties on eCourts services, HC services, NJDG or the eCommittee site.
- The NJDG "Open API" serves governments and institutional litigants with departmental credentials.
- CAPTCHA protects the CNR, High Court, SCR and NJDG searches. LEXFLOW will not bypass a CAPTCHA.
- Portal terms say the data is "for reference only".

| System | What is needed before building | Status |
|---|---|---|
| eCourts services (district courts), CNR status, cause lists | Authorised channel or written permission from the eCommittee or NIC, or a licensed data provider whose own access is lawful. **No scraping, no CAPTCHA bypass** ([PRODUCT_REQUIREMENTS.md](../PRODUCT_REQUIREMENTS.md) out-of-scope #1). | BLOCKED_EXTERNAL |
| High Court services, Supreme Court case status and judgments (SCR) | Same as above. SCR search is CAPTCHA-protected and its terms were not read (source register #10). | BLOCKED_EXTERNAL |
| NJDG | Open API is limited to government and institutional users (source register §1). Statistics reuse requires acknowledgement. | BLOCKED_EXTERNAL |
| Court e-filing portals | No third-party filing API was found in the register. Filing is done by the advocate on the official portal with their own credentials. LEXFLOW can prepare the bundle and checklist, never file. The access model has not been researched: add it to the register before planning anything beyond bundle preparation. | BLOCKED_EXTERNAL (unresearched) |
| GST: GSTIN verification, e-invoicing (IRN) | GSTIN lookup and e-invoice generation go through the GST system or GST Suvidha Providers (GSPs) under their terms. A chartered accountant must confirm whether e-invoicing applies to a given firm. Invoices with GST fields can be built without any external call. | BLOCKED_EXTERNAL (for external calls only) |
| DigiLocker / API Setu | Requester onboarding and approval by the DigiLocker team, plus a consent screen (INTEGRATION_AUDIT #38). | BLOCKED_EXTERNAL |
| Aadhaar-based eSign | Only through a licensed eSign Service Provider under the Controller of Certifying Authorities framework, with a commercial agreement (for example via an aggregator such as Leegality, INTEGRATION_AUDIT #37). | BLOCKED_EXTERNAL |
| E-stamping | State-specific; needs an authorised provider agreement and legal review (INTEGRATION_AUDIT #40). | BLOCKED_EXTERNAL |
| SMS | DLT registration, approved sender id and templates under TRAI rules (INTEGRATION_AUDIT #42). | BLOCKED_EXTERNAL |
| WhatsApp Business Platform | Meta business verification, a Business Solution Provider or Cloud API account, approved templates, and recorded opt-in (INTEGRATION_AUDIT #43). | BLOCKED_EXTERNAL |
| Payment gateway (Razorpay-type) | Merchant onboarding and KYC with an RBI-authorised payment aggregator. Server-side signature and webhook verification (INTEGRATION_AUDIT #47). | BLOCKED_EXTERNAL |
| Law reports (SCC Online / Manupatra-type) | Commercial licence and API terms (INTEGRATION_AUDIT #36). | BLOCKED_EXTERNAL |

Imported external data must carry `source`, `retrievedAt` and a verification status, and **must never overwrite a date a person verified** (INTEGRATION_AUDIT #32). BL-R1-08 (provenance fields on court references and hearings) is the prerequisite and is still open.

---

## 2. Integration platform foundation (build once, reuse everywhere)

**What exists**

- Environment-gated providers in `backend/src/config/integrations.ts`:
  - storage: local or S3/R2 (`backend/src/shared/storage/storage.ts`);
  - email: console, SMTP or Resend (`shared/email/email.ts`);
  - ClamAV (`shared/security/malware-scan.ts`);
  - Sentry (`shared/monitoring/sentry.ts`);
  - AI (`shared/ai/*`).
- Admin health view `GET /organizations/current/integrations`, which exposes no hosts or keys (`shared/integrations/health.ts`).
- Tests: `integrations-config.test.ts`, `storage-s3.test.ts`, `malware-scan.test.ts`, `monitoring-scrub.test.ts`.

**Missing, and a prerequisite for F32–F40**

| Building block | Design | Used by |
|---|---|---|
| **Job runner** | A `backend/src/shared/jobs/` interface with leases, retries, backoff, dead-letter and an idempotency key. Jobs carry `organizationId` and run their tenant work in `withTenant`. The extraction worker being built (`DocumentExtraction.lockedUntil`/`attempts`) is the first instance of this pattern. ADR-010 plans BullMQ + Redis for Release 2 (Redis is in the `release-2` compose profile). **Owner decision:** either generalise the Postgres lease worker (no new infrastructure, enough for pilot volumes) and keep the interface BullMQ-compatible, or introduce BullMQ now. Recommendation: Postgres first, then BullMQ when measured load needs it. | F31–F35, F38, F40, F50, reminders |
| **Per-firm connection store** | `integration_connections` (orgId, provider, status, scopes, encrypted credentials using the existing AES-256-GCM key ring in `shared/security/crypto.ts` and `pii-key.ts`, connectedById, lastSyncAt, lastError code). RLS; credentials are never returned by the API. | F32, F33, F34, F35, F38 |
| **Inbound webhook inbox** | `webhook_events` (provider, external id unique, signature verified, received at, processed at, status). Verify the signature, persist, acknowledge, then process asynchronously. Replays are de-duplicated by external id. | F34, F35, payments, F39 |
| **Outbound webhooks** | `webhook_endpoints` and `webhook_deliveries`. Each delivery is HMAC-signed with a per-endpoint secret, retried, and auto-disabled after repeated failures. Covered under F39. | F39, F40 |
| **Rules** | <ul><li>Every connector is off unless configured, and fails safely: no crash, a logged code, health shows it.</li><li>`integration-reviewer` signs off on each connector.</li><li>Every new subprocessor is added to `docs/API_CREDENTIAL_REGISTER.md` and to INTEGRATION_AUDIT §H3 (data leaving India).</li></ul> | all |

**Proposed permission keys:**

| Key | Scope | Default role |
|---|---|---|
| `integrations:manage` | Firm-level connections | Owner and Admin |
| `integrations:connect_own` | Personal connections such as calendar and mail | Every member |
| `api_keys:manage` | API keys | Owner |
| `workflows:manage` | Workflow definitions | — |
| `workflows:run` | Running workflows | — |

New keys roll out to existing firms with `backend/scripts/sync-system-roles.ts` (RBAC-09, working tree).

---

## 3. Feature specifications

### F31 · Visual Workflow Builder — **NOT_IMPLEMENTED**

| Aspect | Detail |
|---|---|
| Evidence | None. The case lifecycle configuration is code (`packages/shared/src/lifecycles.ts`). Adjournment re-dating offers tasks manually (BL-R1-03, `closure-adjournment.test.ts`). |
| Value | Firms encode their own practice: what happens on a new matter, an adjournment, an order upload, or a closing. No developer is needed. |
| Personas | Owner, Admin, Case Manager. |
| Functional | <ul><li>Trigger, then conditions, then actions.</li><li>Triggers: case created, stage changed, hearing outcome recorded, document uploaded or extracted, task overdue, schedule.</li><li>Actions: create task from template, notify, request approval, start an agent (F50), generate a document (F17).</li><li>Versioned definitions, dry-run, and a run history.</li></ul> |
| Architecture | <ul><li>New module `backend/src/modules/workflows/` (6 files).</li><li>The definition is a JSON DAG validated by Zod.</li><li>The executor runs on the job runner and calls **services** (not repositories), so RBAC and audit apply.</li><li>Domain events are published after commit from `case_events` writes and the documents and hearings services. This needs an outbox (`domain_events` table) so events are not lost when a transaction rolls back.</li></ul> |
| DB | `automation_rules` (shared with F50), `automation_rule_versions`, `automation_runs`, `automation_run_steps`, `domain_events` (outbox). All with RLS. |
| API | <ul><li>CRUD `/workflows`</li><li>`POST /workflows/:id/publish`</li><li>`POST /workflows/:id/dry-run`</li><li>`GET /workflows/:id/runs`</li></ul> |
| Frontend | `frontend/src/features/workflows/`: canvas editor (needs a graph-UI dependency review), template gallery, run log. |
| Security | <ul><li>Each rule has an owning member; it runs with that member's permissions, re-checked per step.</li><li>Loop, depth and rate limits.</li><li>Consequential actions require F18 approval.</li><li>Audit `workflow.publish` and `workflow.run`.</li></ul> |
| External | None. |
| Tests | <ul><li>A rule cannot touch a matter its owner cannot open.</li><li>An outbox event is not emitted on rollback.</li><li>A loop is stopped.</li><li>A dry run writes nothing.</li></ul> |
| Priority · deps | P3. Depends on the job runner, F18 and F17. |

### F32 · Email-to-Matter — **BLOCKED_EXTERNAL** (production); buildable against a local stand-in

| Aspect | Detail |
|---|---|
| Evidence | Only outbound email exists (`shared/email/email.ts`, Mailpit verified). |
| Value | Correspondence filed against the right matter without manual download and upload, which is a top request in practice-management tools. |
| Personas | Advocate, Paralegal, front desk. |
| Functional | Two modes: <ol><li>**Forwarding address** per matter, e.g. `<caseRef>.<token>@inbound.<domain>`.</li><li>**Mailbox connection** (Gmail or Microsoft 365) with "file this thread" from the LEXFLOW UI.</li></ol>Attachments become `Document` rows, with a malware scan and extraction. The email body is stored as a correspondence record. Unknown senders go to a triage queue. |
| Architecture | <ul><li>Inbound provider webhook goes to the webhook inbox, then a job, then `withTenant`: resolve the matter by token, then upload through `documentsService` (same validation path).</li><li>For OAuth mailboxes, the per-user connection store with minimal scopes.</li></ul> |
| DB | <ul><li>`matter_mail_addresses` (orgId, caseId, token hash).</li><li>`correspondence` (orgId, caseId, direction, from/to hashes or masked, subject, receivedAt, documentIds, triage status).</li></ul> |
| API | <ul><li>`POST /webhooks/inbound-mail/:provider`</li><li>`GET /cases/:id/correspondence`</li><li>`GET /correspondence/triage`</li><li>`POST /correspondence/:id/file`</li></ul> |
| Frontend | A Correspondence tab on the matter; triage inbox; "copy matter email address". |
| Security | <ul><li>Tokens are unguessable and rotatable.</li><li>Sender allow-list per matter (optional).</li><li>No auto-reply, which would confirm the address exists.</li><li>Mail content is client-confidential: no body text in logs.</li><li>`documents:write` is checked for the filing user, not for "the system".</li></ul> |
| External | <ul><li>An inbound-mail provider account with an MX record on an owned domain.</li><li>Or OAuth app verification by Google or Microsoft for mail scopes, which is a formal review process.</li></ul> |
| Tests | <ul><li>A forged webhook signature is rejected.</li><li>A token for firm A cannot file into firm B.</li><li>An infected attachment is rejected.</li><li>A duplicate delivery is filed once.</li></ul> |
| Priority · deps | P3. Depends on the job runner, webhook inbox and F36. |

### F33 · Calendar Sync — **PARTIALLY_IMPLEMENTED** (one-way `.ics` file)

| Aspect | Detail |
|---|---|
| Evidence | `GET /hearings/calendar.ics` (≤ 100 days; minimal by default; party names only with `detail=full`; audited `hearing.calendar_export`). Files: `backend/src/shared/calendar/ics.ts`, `hearings.routes.ts`. Tests: `real-use.test.ts`, `e2e/real-use.spec.ts`. |
| Value | Hearings appear in the calendar lawyers already use on their phones. |
| Personas | Every advocate. |
| Functional | <ul><li>**Step 1:** per-user subscription feed URL (read-only ICS, secret token, revocable). No OAuth needed.</li><li>**Step 2:** two-way sync with Google Calendar or Microsoft 365. Push hearings; optionally pull busy times to warn on clashes. Never import external events as hearings.</li></ul> |
| Architecture | <ul><li>Step 1: `calendar_feeds` (orgId, userId, token hash, detail level, revokedAt). The feed is generated on request from `hearings` under the user's own `caseAccessWhere`.</li><li>Step 2: OAuth connection store, a sync job, and an external-id mapping table.</li></ul> |
| DB | `calendar_feeds`; `calendar_sync_links` (orgId, hearingId, provider, externalEventId, etag). |
| API | <ul><li>`POST /me/calendar-feeds`</li><li>`DELETE /me/calendar-feeds/:id`</li><li>`GET /calendar-feeds/:token.ics` (token auth, rate limited)</li><li>Connect and disconnect routes for step 2.</li></ul> |
| Frontend | Settings → My calendar: copy feed URL, revoke, choose detail level. |
| Security | <ul><li>Token feeds are bearer secrets: hash at rest, revocable, minimal detail by default.</li><li>Access is re-evaluated per request, so a suspended member's feed returns 401.</li><li>Party names need the same opt-in as today.</li></ul> |
| External | Step 2 needs a Google OAuth client and an Entra app registration, plus the providers' verification for calendar scopes. |
| Tests | <ul><li>A revoked token returns 401.</li><li>A suspended user returns 401.</li><li>A feed never contains matters the user cannot open.</li></ul> |
| Priority · deps | Step 1: P2. Step 2: P3, external. |

### F34 · E-Signature — **BLOCKED_EXTERNAL**

| Aspect | Detail |
|---|---|
| Evidence | None. |
| Value | Engagement letters, vakalatnama drafts, settlement terms and NDAs signed without printing. |
| Personas | Advocate, client (via portal), firm admin. |
| Functional | <ul><li>Send a `Document` version for signature to named signers.</li><li>Track status; store the signed copy as a **new version** with its certificate or audit trail.</li><li>Signing method chosen per document: Aadhaar eSign, DSC or electronic signature. Admissibility and validity per document type is the advocate's call, not the software's.</li></ul> |
| Architecture | <ul><li>`shared/esign/` provider interface. Requests go out through a job; status comes back through the webhook inbox.</li><li>The signed file goes through the normal upload validation, malware scan and SHA-256.</li></ul> |
| DB | `signature_requests` (orgId, documentId, versionNumber, provider, externalId, status, requestedById); `signature_signers` (masked contact). |
| API | <ul><li>`POST /documents/:id/signature-requests`</li><li>`GET /signature-requests/:id`</li><li>`POST /webhooks/esign/:provider`</li></ul> |
| Frontend | "Send for signature" on `DocumentDetailPage`; status timeline. |
| Security | <ul><li>Needs `documents:download` and a new `documents:send_external`.</li><li>Signer contact details are PII; mask them in audit.</li><li>Webhook signature verification and idempotency.</li></ul> |
| External | Commercial agreement with an eSign provider or aggregator, and sandbox credentials (INTEGRATION_AUDIT #37). Aadhaar eSign only through a licensed ESP. |
| Tests | <ul><li>A forged webhook is rejected.</li><li>A duplicate webhook is processed once.</li><li>The signed file is stored as a new version with a checksum.</li></ul> |
| Priority · deps | P3. Depends on the webhook inbox and F46 (client signers). |

### F35 · WhatsApp Business — **BLOCKED_EXTERNAL**

| Aspect | Detail |
|---|---|
| Evidence | None. Hearing reminders are in-app only (`Notification`). |
| Value | Indian clients overwhelmingly use WhatsApp, so next-date and document-request messages are read there. |
| Personas | Advocate, front desk, client. |
| Functional | <ul><li>Template messages only, outbound first: next hearing date, document request, payment reminder (once billing exists).</li><li>Per-client recorded opt-in and opt-out.</li><li>Delivery status.</li><li>Inbound replies land in triage (same pattern as F32).</li><li>Message text never contains case details beyond what the client is entitled to see.</li></ul> |
| Architecture | <ul><li>`shared/messaging/` adapter, shared with SMS (BL-OPS-02).</li><li>Sending runs as a job with an idempotency key; status arrives through the webhook inbox.</li></ul> |
| DB | <ul><li>`client_channel_consents` (orgId, clientId, channel, optedInAt, optedOutAt, evidence).</li><li>`outbound_messages` (orgId, clientId, caseId, templateKey, status, externalId).</li></ul> |
| API | <ul><li>`POST /clients/:id/consents`</li><li>`POST /cases/:id/messages`</li><li>`POST /webhooks/whatsapp`</li></ul> |
| Frontend | Client page: channel consents. Matter: "Message client" using approved templates only. |
| Security | <ul><li>No send without consent.</li><li>Template variables are limited to the client-visible fields used by AI client updates (`CLIENT_FACING` in `ai.service.ts`).</li><li>Phone numbers are masked in logs.</li></ul> |
| External | Meta business verification, approved templates, a provider account. Per-message pricing is set by the provider. |
| Tests | <ul><li>No consent → 422.</li><li>An internal note can never be a template variable.</li><li>A duplicate status webhook is idempotent.</li></ul> |
| Priority · deps | P3. Depends on the job runner, webhook inbox and notification preferences (BL-R2-03/04). |

### F37 · External Legal Data Connectors — **BLOCKED_EXTERNAL**

| Aspect | Detail |
|---|---|
| Evidence | Manual CNR with validation, timeline events, Copy CNR and a deep link to eCourts (BL-R1-02; `real-use.test.ts`, `e2e/real-use.spec.ts`). INTEGRATION_AUDIT #31–#36. |
| Value | Automatic next dates and orders: the single largest time saver for Indian litigators, **if** lawful access exists. |
| Personas | Advocate, clerk, Case Manager. |
| Functional | <ul><li>A connector interface per source: case status, next date, orders list, cause list.</li><li>Imported data is stored as **suggestions** with provenance. A person confirms before it changes a hearing.</li><li>Disagreement with a verified date is flagged, never applied.</li></ul> |
| Architecture | <ul><li>`shared/legal-sources/` adapters.</li><li>A `court_data_snapshots` table holds the raw normalised fields with source and retrievedAt.</li><li>Reconciliation runs as a job that creates insights such as "Portal shows a different next date".</li></ul> |
| DB | `court_data_snapshots`, plus provenance on `hearings` and `court_case_references` (BL-R1-08). |
| API | `POST /cases/:id/court-data/refresh` (rate limited); `GET /cases/:id/court-data`. |
| Frontend | A "Court data" card with a source badge, retrieval time and "Confirm into hearing" button. |
| Security | <ul><li>Provider credentials are firm- or platform-level secrets.</li><li>No client PII is sent to the provider beyond the case identifier.</li></ul> |
| External | See §1: authorised channel or licensed provider. **No scraping or CAPTCHA bypass.** |
| Tests | <ul><li>A snapshot never overwrites a verified hearing.</li><li>A conflict creates an insight.</li><li>A provider outage degrades to manual.</li></ul> |
| Priority · deps | Gated. Depends on BL-R1-08 and the job runner. |

### F38 · Accounting Integrations — **NOT_IMPLEMENTED** (live sync also BLOCKED_EXTERNAL)

| Aspect | Detail |
|---|---|
| Evidence | None. There is no billing module (`frontend/src/features/billing/` is an empty folder). |
| Value | Firms keep books in Tally or Zoho Books, so invoices and payments should not be keyed twice. |
| Personas | Accountant, Owner. |
| Functional | <ul><li>**Step 1:** export of invoices, payments and expenses as CSV or a Tally-importable format, for a date range.</li><li>**Step 2:** API sync with Zoho Books or another provider; mapping of ledgers and tax heads.</li></ul> |
| Architecture | An exporter inside the billing module (F15). The sync adapter goes in `shared/accounting/` and runs as a job. |
| DB | `accounting_exports` (audit of exports); `accounting_mappings` (ledger mapping). |
| API | `POST /billing/exports`; connect and sync routes in step 2. |
| Frontend | Billing → Exports. |
| Security | `billing:export` (proposed). Exports are audited and include no client PAN. |
| External | Step 2: provider accounts and API terms. Tally integration method needs research; do not assume a cloud API. |
| Tests | <ul><li>Export totals equal ledger totals in paise.</li><li>Cross-firm data is never included.</li></ul> |
| Priority · deps | P3. Depends on F15. |

### F39 · Public API & Developer Platform — **PARTIALLY_IMPLEMENTED**

| Aspect | Detail |
|---|---|
| Evidence | <ul><li>Versioned REST at `/api/v1`.</li><li>OpenAPI generated from route definitions (`backend/src/shared/http/openapi.ts`, `backend/scripts/export-openapi.ts`, `docs/api/openapi.json`, 130 operations per [LEXFLOW_REMAINING_GAPS.md](../audit/LEXFLOW_REMAINING_GAPS.md)).</li><li>Zod validation on every route (`createModuleRouter`).</li><li>Missing: API keys or OAuth clients for third parties, scopes, outbound webhooks, per-key rate limits, developer documentation site, sandbox.</li></ul> |
| Value | Enterprise clients and partners integrate their DMS, ERP or intake forms. It is also a prerequisite for the marketplace (F40). |
| Personas | Firm IT, integration partners. |
| Functional | <ul><li>Firm-scoped API keys with scopes that map to existing permission keys and a role ceiling (`assertGrantable` rule). The key acts as a service member.</li><li>Outbound webhooks for domain events.</li><li>Per-key rate limits and usage.</li><li>Published OpenAPI with stability levels.</li></ul> |
| Architecture | <ul><li>A new auth path in `backend/src/middleware/authenticate.ts`: `Authorization: Bearer lfk_…` resolves to a key hash, which resolves to a membership-like `auth` context. The same `can()` and access helpers apply.</li><li>Keys never get `roles:manage`, `users:manage` or `clients:pii_reveal`.</li></ul> |
| DB | `api_keys` (orgId, name, prefix, hash, scopes[], createdById, lastUsedAt, expiresAt, revokedAt); `webhook_endpoints`; `webhook_deliveries`. |
| API | CRUD `/api-keys` and `/webhooks/endpoints`; `POST /webhooks/endpoints/:id/test`. |
| Frontend | Settings → Developers. |
| Security | <ul><li>The key is shown once and stored as a hash.</li><li>Every request through a key is audited with the key id.</li><li>Webhooks are HMAC-signed with a timestamp to prevent replay.</li><li>No PII in webhook payloads by default: ids plus a fetch-back URL.</li><li>The rate-limit store must be shared (RL-MEM).</li></ul> |
| External | None. |
| Tests | <ul><li>A key cannot exceed its scopes.</li><li>A revoked key returns 401.</li><li>A key for firm A gets 404 on firm B ids.</li><li>Webhook signature verification sample.</li></ul> |
| Priority · deps | P3. Depends on the job runner and RL-MEM. |

### F40 · Integration Marketplace — **NOT_IMPLEMENTED**

| Aspect | Detail |
|---|---|
| Evidence | Only the admin health view `GET /organizations/current/integrations`. |
| Value | Self-serve enablement of connectors; a partner ecosystem later. |
| Personas | Owner, Admin. |
| Functional | <ul><li>A catalogue of first-party connectors (F32–F35, F38) with status, scopes requested, data flows and data location.</li><li>Enable or disable per firm.</li><li>Third-party apps only after F39 has matured, with a review process.</li></ul> |
| Architecture | A static catalogue in `packages/shared` plus `integration_connections`. There is no plugin code execution inside LEXFLOW. |
| DB | Reuses `integration_connections`. |
| API | `GET /integrations/catalogue`; `POST /integrations/:key/enable`; `POST /integrations/:key/disable`. |
| Frontend | Settings → Integrations (extends the existing health card in `SettingsPage.tsx`). |
| Security | <ul><li>Each listing shows data leaving India and the subprocessor.</li><li>Enabling one is audited.</li><li>`integrations:manage`.</li></ul> |
| External | Depends on each connector. |
| Tests | <ul><li>Enabling a connector without server configuration shows "not available", not an error.</li></ul> |
| Priority · deps | P3. Depends on F39 and the connectors. |

### F46 · Intelligent Client Portal — **NOT_IMPLEMENTED** (foundations exist)

| Aspect | Detail |
|---|---|
| Evidence | <ul><li>`CLIENT_PORTAL_USER` role with **no permissions** (`packages/shared/src/permissions.ts`).</li><li>`DocumentVisibility.CLIENT_VISIBLE`, `documents:publish_client`, `CaseNote.isClientVisible`, `notes:publish_client`.</li><li>Client-facing AI draft filtering (`CLIENT_FACING` in `ai.service.ts`).</li><li>BL-R3-01, REQ-PORTAL-001.</li></ul> |
| Value | Fewer "what is my next date" calls; secure document exchange instead of WhatsApp forwarding. |
| Personas | Individual and corporate clients; Advocate (publisher). |
| Functional | <ul><li>Client login (separate audience).</li><li>"My matters": status, next date, client-visible documents and notes.</li><li>Secure upload into a quarantine folder.</li><li>Messages.</li><li>Invoices and payments once F15 exists.</li><li>"Intelligent" means an AI-generated plain-language status that only a lawyer can publish (reusing `client_update` + F18). The client never chats with the model directly.</li></ul> |
| Architecture | <ul><li>A separate router `/api/v1/portal/*` and a separate frontend area or app.</li><li>Portal identities link a `User` to `Client` records through `client_portal_access` (orgId, clientId, userId).</li><li>Every portal query is filtered by client id **and** visibility flags; there is no reuse of internal list endpoints.</li></ul> |
| DB | `client_portal_access`, `portal_messages`, `portal_uploads` (quarantined until accepted into the vault). |
| API | <ul><li>`GET /portal/matters`</li><li>`GET /portal/matters/:id`</li><li>`GET /portal/documents/:id/download`</li><li>`POST /portal/uploads`</li><li>`GET/POST /portal/messages`</li></ul> |
| Frontend | A separate route tree with a reduced layout and mobile first. |
| Security | <ul><li>Internal endpoints return 403 for portal users (REQ-PORTAL-001 acceptance).</li><li>MFA or OTP recommended (F25).</li><li>Uploads are malware-scanned and quarantined.</li><li>Every download is logged in `document_access_logs`.</li><li>A full IDOR test suite.</li></ul> |
| External | None, beyond email delivery for invitations (Resend/SMTP, already prepared). |
| Tests | <ul><li>A portal user cannot see TEAM or PRIVATE documents, internal notes, or another client's matter.</li><li>Every internal route returns 403 or 404.</li><li>Uploads are quarantined.</li></ul> |
| Priority · deps | P2. Depends on F18 (publishing approvals), F25 and BL-R2-09. |

---

## 4. Integration sequencing

| Order | Item | Why first |
|---|---|---|
| 1 | Job runner + webhook inbox + connection store | Every connector needs them. The extraction worker (IN_PROGRESS) seeds the pattern. |
| 2 | F33 step 1 (subscription feeds) | No external dependency; high daily value. |
| 3 | F46 portal | No external dependency. |
| 4 | Email delivery go-live (Resend/SMTP is already 🔌 prepared) | Needs a verified sending domain only. |
| 5 | F39 API keys + outbound webhooks | Unlocks partner integrations. |
| 6 | F32, F34, F35, F38 step 2, F37 | Each starts only when its agreement or account in §1 exists. |
