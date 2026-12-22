# LEXFLOW — 50-Point Integration and Infrastructure Audit

> **Status:** assessed against the working tree of `feat/release-1-mvp` on 2026-12-22 (uncommitted changes included).
> **Scope:** the 50-item checklist from the product owner, groups A–E. The checklist is a list of capabilities to assess. It is not a plan to add 50 API keys.
> **Rule used throughout:** an integration counts as working only after a real request, a real response, the failure path and the security behaviour have been checked. Nothing here is "working" just because an adapter or an environment variable exists.
> **Related:** [API_CREDENTIAL_REGISTER.md](../API_CREDENTIAL_REGISTER.md) (per-key register), [ENVIRONMENT_SETUP.md](../ENVIRONMENT_SETUP.md), [SECURITY_ARCHITECTURE.md](../SECURITY_ARCHITECTURE.md), [BACKUP_AND_RESTORE_RUNBOOK.md](../operations/BACKUP_AND_RESTORE_RUNBOOK.md), [INDIAN_LEGAL_SOURCE_REGISTER.md](../research/INDIAN_LEGAL_SOURCE_REGISTER.md).

---

## 0. Status legend

| Code | Meaning |
|---|---|
| ✅ **Verified** | Implemented in this repository and checked by an automated test or a recorded manual run. |
| 🟡 **Partial** | Some of it exists and is tested. A named part is still missing. |
| 🔌 **Prepared** | Adapter, configuration and tests with a fake or local stand-in exist. Not connected to the real provider because no credentials or account exist yet. |
| ⬜ **Missing** | Nothing in the repository yet. |
| ➖ **Not applicable now** | No current module needs it. Re-assess when that module is scheduled. |
| 📝 **Approval needed** | Needs provider onboarding, a commercial contract, a licence or a legal review before any code is worth writing. |

**Cost column:** no prices are quoted, because they change and depend on usage. "OSS" means free open-source software that we run ourselves (the cost is the hosting). Otherwise the provider's own pricing page is the source. Check it at the time of purchase.

---

## A. 50-row audit matrix

### A1. Cloud, hosting and data infrastructure

| # | Item | Status | What exists in the repo (evidence) | Still needed | Credentials (server-side only) | Cost | Acceptance test |
|---|---|---|---|---|---|---|---|
| 1 | AWS Hyderabad / Mumbai hosting | 📝 | Nothing deployed. Local Docker only (`infra/docker-compose.yml`). Region assessment in §H. | Owner decision on primary region, AWS account, opt-in for ap-south-2 (Hyderabad is an opt-in region), infrastructure-as-code. | AWS account plus a deploy role (OIDC from GitHub Actions, no long-lived keys) | AWS pricing pages | Staging stack deploys from CI. `/api/v1/health` is green from outside the VPC. |
| 2 | ECS / EC2 compute | ⬜ | Backend runs as a single Node process (`backend/src/server.ts`). No Dockerfile for the API yet. | API Dockerfile (non-root, read-only filesystem), task definition, health check wiring. | Same deploy role | AWS pricing | Container passes the health check. Rolling deploy with zero failed requests in a smoke run. |
| 3 | RDS PostgreSQL | 🟡 | The schema, migrations, row-level security and the four database roles (`lexflow`, `lexflow_migrator`, `lexflow_app`, `lexflow_system`) are verified on PostgreSQL 17 (`database-security.test.ts`). | Provision RDS (Multi-AZ, encryption at rest, forced TLS), run `infra/postgres` role bootstrap on it, PITR. | Role passwords in Secrets Manager | AWS pricing | `migrate deploy` as `lexflow_migrator` succeeds. `database-security.test.ts` passes against RDS. |
| 4 | S3 / Cloudflare R2 document storage | 🔌 | Storage adapter with a local driver (verified) and an S3-compatible driver built on `@aws-sdk/client-s3`, which serves both S3 and R2. Tested against local MinIO when `TEST_S3_ENDPOINT` is set (see the integration report in §G). | Bucket with Block Public Access, SSE-KMS, lifecycle and versioning. Real credentials. | `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` (or an IAM task role) | Provider pricing | Upload, download and delete round-trip against the real bucket. An anonymous GET returns 403. |
| 5 | AWS KMS | ⬜ | PAN is encrypted in the application with AES-256-GCM and a key ring (`PII_ENCRYPTION_KEY`, `PII_ENCRYPTION_PREVIOUS_KEYS`). Rotation is supported by key id. | Envelope encryption: KMS data key wraps the PII key. SSE-KMS on the bucket and RDS. | IAM role with `kms:Decrypt` on one key | AWS pricing | Revoking the KMS grant stops the API from decrypting PAN. Restoring the grant brings it back. |
| 6 | AWS Secrets Manager | ⬜ | `backend/src/config/env.ts` validates every secret at startup and refuses weak or default values in production. Secrets come only from environment variables. | Inject secrets into the task from Secrets Manager. Rotation runbook (production-engineering backlog). | IAM role | AWS pricing | Container starts with no secrets in the image or task definition plaintext. |
| 7 | CloudFront | ➖ | The SPA is static (Vite build). Documents are never served from a public URL: downloads stream through the API after a permission check. | CDN for the SPA bundle only. Documents must stay off the CDN. | — | AWS pricing | SPA served over HTTPS with security headers. No document path is reachable through the CDN. |
| 8 | AWS WAF | ⬜ | Application-level rate limits on login, refresh, PII reveal and export (`backend/src/middleware/security.ts`), plus Helmet headers. | Managed rule groups and an IP rate rule in front of the load balancer. | — | AWS pricing | A burst from one IP is blocked at the edge before reaching the API. |
| 9 | AWS Backup | 🟡 | Backup and restore runbook with a recorded restore drill (`docs/operations/BACKUP_AND_RESTORE_RUNBOOK.md`). | Scheduled RDS snapshots and PITR, bucket versioning, a quarterly restore drill on the hosted stack. | — | AWS pricing | Restore into a fresh instance. Row counts and document checksums match. |
| 10 | Cross-region disaster recovery | ⬜ | — | Snapshot and bucket replication to the second Indian region. Written RTO and RPO approved by the owner. | — | AWS pricing | DR drill brings the stack up in the second region within the agreed RTO. |

### A2. Authentication, security and protection

| # | Item | Status | Evidence | Still needed | Credentials | Cost | Acceptance test |
|---|---|---|---|---|---|---|---|
| 11 | WebAuthn / passkeys | ⬜ | — | Library choice (needs approval: a new dependency), credential table, step-up flow. | — | OSS | Register a passkey, sign in with it, and the second factor is never skippable. |
| 12 | TOTP MFA | ⬜ → in progress | Not in the codebase yet. Scheduled in the production-engineering batch (RFC 6238 with Node `crypto`, no new dependency). | Secret stored encrypted, recovery codes, enforcement per firm, rate-limited verification. | — | none | Correct code accepted, replayed code rejected, wrong code rate-limited, recovery code single-use. |
| 13 | Google OAuth / OIDC | ➖ | — | Only on firm request. | Google client id and secret | Free tier | — |
| 14 | Microsoft Entra ID | ➖ | — | Enterprise SSO when a firm asks for it. | Entra app registration | Microsoft pricing | — |
| 15 | ClamAV | 🔌 | clamd INSTREAM client over TCP in the upload path. Fail-closed option returns 503. An infected file returns 422 `MALWARE_DETECTED`. Tested against a fake clamd server (`backend/test/malware-scan.test.ts`). | A running clamd (sidecar container) with signature updates in the hosted stack. | none (network only) | OSS | EICAR test file is rejected. A clean file passes. With clamd down and fail-closed set, uploads return 503. |
| 16 | Semgrep | ✅ | CI `security` job runs Semgrep 1.99.0 (`p/default`, `p/typescript`, `p/nodejsscan`, `--metrics=off`). Report-only. A local run on 2026-12-22 found and fixed a real GCM tag-length issue. | Move to blocking once the remaining findings are triaged in the config. | none | OSS | CI job runs on every pull request. |
| 17 | Dependabot | ✅ | `.github/dependabot.yml` covers npm, GitHub Actions and Docker Compose, with a 7-day cooldown. | Enable alerts in the GitHub repository settings (owner action). | — | Free | Weekly PRs appear on GitHub. |
| 18 | Trivy / Snyk | ✅ (Trivy) | CI `security` job: Trivy 0.58.1 blocks on CRITICAL findings and secrets, and reports HIGH. A local run on 2026-12-22 found 2 HIGH, both inside the Prisma CLI (SEC-GAP-11), 0 secrets and 0 misconfigurations. | Container image scan once a Dockerfile exists. Snyk is not needed in addition. | none | OSS | Job fails when a CRITICAL vulnerability or a secret is planted. |
| 19 | OWASP ZAP | ⬜ | — | Baseline scan against the staging URL in CI (passive only). | — | OSS | Baseline report with no High alerts. |
| 20 | Immutable audit-log storage | 🟡 | `audit_logs`, `document_access_logs` and `case_events` reject UPDATE and DELETE with a database trigger (migration `20261221184700`), and the runtime role has no grant to change them (`database-security.test.ts`). | Off-database copy with object lock (S3 Object Lock in compliance mode) for evidence that survives a database administrator. | — | AWS pricing | An UPDATE as any app role fails. The exported audit batch cannot be deleted before its retention date. |

### A3. Monitoring, reliability and search

| # | Item | Status | Evidence | Still needed | Credentials | Cost | Acceptance test |
|---|---|---|---|---|---|---|---|
| 21 | Sentry | 🔌 | `@sentry/node` and `@sentry/react`, both off unless a DSN is set, with a scrubber that strips request bodies, cookies, authorisation headers and PII-like fields before sending. | A Sentry project (EU or US data location, see §H) and DSNs. | `SENTRY_DSN` (server), `VITE_SENTRY_DSN` (public DSN only, never an auth token) | Sentry pricing | A forced test error arrives in Sentry with no request body, token or PAN in the event. |
| 22 | OpenTelemetry | ⬜ | Structured pino logs with request ids and redaction. | Ask first: a new dependency and a collector to run. | — | OSS + backend | Trace spans for one request reach the collector. |
| 23 | Prometheus | ⬜ | — | `/metrics` behind the internal network only. Ask first. | — | OSS | Scrape returns request and database-pool metrics. |
| 24 | Grafana | ⬜ | — | Dashboards on top of 22, 23 and 26. Ask first. | — | OSS / Grafana pricing | — |
| 25 | Uptime monitoring (Better Stack / UptimeRobot) | ⬜ | `/api/v1/health` exists. | External check on the public health URL with alerting. | Provider account (no key in our code) | Provider pricing | An alert fires when the API is stopped. |
| 26 | Centralised logs (CloudWatch / Loki) | 🟡 | JSON logs to stdout with secret redaction (`backend/src/config/logger.ts`). Ready for any collector. | Log shipping and retention. CERT-In expects logs to be kept for 180 days in India (see §H). | IAM role | AWS pricing | Logs from one request are searchable by request id within one minute. |
| 27 | Unleash feature flags | ➖ | Integrations are gated by environment flags read in `backend/src/config/integrations.ts`. Per-firm switches live in the database. | Not needed at this size. | — | OSS | — |
| 28 | BullMQ + Redis | 📝 (scheduled R2) | Redis sits behind the `release-2` compose profile. ADR-010 defers queues to Release 2. Release 1 sends email inline with retries in the transport. | Reminders, email retries and export jobs in Release 2. Jobs must carry `organizationId` and an idempotency key (ARCHITECTURE.md §queues). | `REDIS_URL` | OSS / managed Redis pricing | A job that fails is retried with backoff and lands in a dead-letter queue. A job for firm A never reads firm B's data. |
| 29 | OpenSearch | ➖ | Global search runs in PostgreSQL across cases (including CNR and court numbers), clients, documents and tasks, scoped by firm and case access (`GET /dashboard/search`). | Only when PostgreSQL search is measured to be too slow. An index per firm or a mandatory firm filter. | — | AWS pricing | — |
| 30 | pgvector | ➖ | — | Only if the AI assistant needs retrieval over documents. Rows must carry `organizationId` and case id, and retrieval must apply the same access rules as the API. | — | OSS | Retrieval for a user never returns chunks from a case the user cannot open. |

### A4. Indian legal, court and document ecosystem

| # | Item | Status | Evidence | Still needed | Credentials | Cost | Acceptance test |
|---|---|---|---|---|---|---|---|
| 31 | eCourts services | 🟡 (manual) | CNR is validated (16 characters), normalised and recorded with timeline events. The case page shows a Copy CNR button and a link to the official eCourts services site, so staff check the status themselves. No automated retrieval. | No public API is documented for third parties. The official site uses a CAPTCHA, which we will not bypass. Automated retrieval only through an authorised channel or licensed provider. | — | — | — |
| 32 | Cause-list adapter | 📝 | The firm's own daily board (`/hearings/board`) is printed from LEXFLOW data and labelled as not the court's official cause list. | Same as 31. Any imported list must record source, retrieval time and verification status, and must not overwrite a date a person verified. | Provider-dependent | Provider contract | An imported listing that disagrees with a verified date is flagged, never applied. |
| 33 | High Court services | 📝 | As 31. | As 31. | — | — | — |
| 34 | India Code | 📝 | Listed in `INDIAN_LEGAL_SOURCE_REGISTER.md` as a reference source. | Linking out is fine. Any bulk reuse needs a check of the site's terms. | — | — | — |
| 35 | Supreme Court reports / judgments | 📝 | As 34. | As 34. | — | — | — |
| 36 | SCC Online / Manupatra | 📝 | — | Commercial licence. No scraping. | Licensed API key | Contract | — |
| 37 | Leegality eSign | 📝 | — | Commercial account and sandbox. Signed-document webhook needs the webhook inbox (production-engineering batch). | API key + webhook secret | Contract | Sandbox signing round-trip. A forged webhook is rejected. |
| 38 | DigiLocker / API Setu | 📝 | — | Requester onboarding and approval by the DigiLocker team. Consent screen. | Client id + secret after approval | Per onboarding terms | — |
| 39 | GSTIN / PAN verification | ➖ | PAN is stored encrypted and checked for format only. Duplicate check compares PAN only for users with `clients:pii_reveal`. | Only if a firm needs KYC. Needs a lawful purpose and a provider contract. | Provider key | Contract | — |
| 40 | Digital stamping | 📝 | — | State-specific. Needs a provider contract and legal review. | Provider key | Contract | — |

### A5. Communication, payments and business workflows

| # | Item | Status | Evidence | Still needed | Credentials | Cost | Acceptance test |
|---|---|---|---|---|---|---|---|
| 41 | Resend / SES email | 🔌 | Email goes through nodemailer SMTP. `EMAIL_PROVIDER` selects console (dev), SMTP or Resend (SMTP relay). Implicit TLS on 465/2465, STARTTLS required in production. Verified locally with Mailpit. | A verified sending domain (SPF, DKIM, DMARC) and an API key. | `RESEND_API_KEY` or `SMTP_*` | Provider pricing | A password-reset email reaches a test inbox. A bad key produces a logged failure and no crash. |
| 42 | Exotel / MSG91 SMS | 📝 | — | DLT registration, approved sender id and templates (TRAI rules). Release 2. | Provider key | Provider pricing | — |
| 43 | WhatsApp Cloud API | 📝 | — | Meta business verification and approved templates. Client opt-in recorded before any message. Release 2. | Access token + app secret | Meta pricing | — |
| 44 | Firebase Cloud Messaging | ➖ | In-app notifications exist. | Mobile app is not scheduled. | — | — | — |
| 45 | Google Calendar | 🟡 (one-way) | Hearings export as an `.ics` file (`GET /hearings/calendar.ics`), by default with case numbers only and no party names. Any calendar can import it. | Two-way sync needs OAuth consent per user. Release 2+. | OAuth client | Free tier | — |
| 46 | Microsoft Graph calendar | 🟡 (one-way) | Same `.ics` export works in Outlook. | As 45. | Entra app | — | — |
| 47 | Razorpay | 📝 (R2 billing) | — | Billing module is Release 2. Server-side order creation, signature and webhook verification, idempotency keys and reconciliation before any live mode. | Key id + secret + webhook secret | Razorpay pricing | Test-mode payment. Tampered signature rejected. A duplicate webhook is processed once. |
| 48 | Cashfree | ➖ | — | Only as a second provider behind the same payment adapter. | — | — | — |
| 49 | Zoho Books / Tally | ➖ | — | After billing exists. | — | — | — |
| 50 | AI provider (checklist named OpenAI) | 🔌 (in progress) | The in-app matter assistant is built on the Anthropic Claude API (the only AI SDK in the repo). It is off by default, the firm owner opts in, and it runs server-side only. Tests use a fake provider. See §F. | An API key with a data-use agreement suited to client-confidential material. Owner opt-in per firm. | `ANTHROPIC_API_KEY` | Anthropic pricing page | With the feature off, the endpoint returns 403. With a fake provider, every citation in a draft points to a record of the same case. |

---

## B. Dependency and architecture diagram

```mermaid
flowchart LR
  subgraph Browser
    SPA["React SPA<br/>(no secrets; public Sentry DSN only)"]
  end

  subgraph API["LEXFLOW API (Express, Node 24)"]
    MW["Auth (JWT) · RBAC · tenant scope · rate limits · Zod"]
    MOD["Modules: cases · hearings · clients · documents · tasks · team · audit · AI assistant"]
    ADP["Adapters (feature-flagged)<br/>storage · email · malware scan · error reporting · AI"]
    MW --> MOD --> ADP
  end

  SPA -->|HTTPS, httpOnly refresh cookie| MW

  subgraph Data["Data (India region)"]
    PG[("PostgreSQL 17<br/>RLS + append-only audit")]
    OBJ[("Document store<br/>local disk · S3 · R2")]
  end

  MOD --> PG
  ADP --> OBJ
  ADP -->|INSTREAM| CLAM["clamd (sidecar)"]
  ADP -->|SMTP| MAIL["Resend / SMTP"]
  ADP -->|scrubbed events| SENTRY["Sentry"]
  ADP -->|opt-in, minimal case data| LLM["Claude API"]

  subgraph Later["Release 2+ (not built)"]
    REDIS[("Redis")] --> WORK["BullMQ workers"]
    HOOK["Webhook inbox<br/>(signature check, dedupe)"]
    PAY["Razorpay"] --> HOOK
    ESIGN["Leegality"] --> HOOK
    WA["WhatsApp / SMS"]
  end

  MOD -.-> REDIS
  WORK -.-> WA
  HOOK -.-> MOD

  CI["GitHub Actions<br/>typecheck · lint · tests · Trivy · Semgrep"] -.->|OIDC deploy (planned)| API
```

**Rules the diagram encodes:**

1. Only the API talks to providers. The browser never holds a provider secret.
2. Every adapter has an "off" or local mode, so the app starts and the tests pass with no external account.
3. Every inbound provider event (payments, eSign) will go through one webhook inbox that checks the signature, drops duplicates and records the event before acting.
4. Court data stays manual until an authorised source exists. Imported data would be labelled with its source and never overwrite a verified value.

---

## C. Prioritised backlog

**P0 — required for a safe working MVP**

| Item | # | State |
|---|---|---|
| Tenant isolation, RBAC, RLS, append-only audit | 3, 20 | ✅ verified (`tenant-isolation`, `rbac`, `database-security` tests) |
| Rate limiting and brute-force protection | 8 (app layer) | ✅ verified (`security-hardening`, `real-use` tests) |
| Dependency and secret scanning | 16, 17, 18 | ✅ configured. CI has not yet run on GitHub. |
| Backup with a tested restore | 9 | 🟡 local drill done. Hosted schedule pending. |
| Malware scanning on upload | 15 | 🔌 adapter and tests. Needs clamd in the hosted stack. |
| Error monitoring with scrubbing | 21 | 🔌 adapter. Needs a DSN. |
| Transactional email | 41 | 🔌 SMTP and Resend. Needs a verified domain. |
| TOTP MFA | 12 | in progress |
| Encrypted object storage | 4 | 🔌 adapter. Needs a bucket. |
| Hosting, managed database, secrets manager | 1, 2, 3, 6 | 📝 owner decision and AWS account |

**P1 — required for a credible production release**

Passkeys (11), ZAP baseline (19), off-database audit copy (20), KMS envelope encryption (5), WAF (8), CloudFront for the SPA (7), cross-region DR (10), centralised logs with 180-day retention (26), uptime checks (25), webhook inbox and idempotency keys (production-engineering batch), BullMQ for reminders and retries (28, Release 2), Razorpay in test mode (47, Release 2), Leegality sandbox (37), court-data adapter with source and freshness fields (31–33, only through an authorised source).

**P2 — advanced capabilities**

OpenTelemetry, Prometheus and Grafana (22–24), OpenSearch (29), pgvector retrieval (30), DigiLocker (38), GSTIN/PAN verification (39), e-stamping (40), WhatsApp and SMS (42, 43), two-way calendar sync (45, 46), social and enterprise sign-in (13, 14), feature-flag service (27).

**P3 — future commercial integrations**

SCC Online / Manupatra (36), Cashfree (48), Zoho Books / Tally (49), Firebase push (44).

---

## D. Environment configuration

`.env.example` is the single list of configuration names. It holds placeholders only, never real values. Every optional integration defaults to off, and the API starts with none of them configured. The API validates configuration at startup (`backend/src/config/env.ts`) and, in production, refuses default or weak secrets. Each key is described in [API_CREDENTIAL_REGISTER.md](../API_CREDENTIAL_REGISTER.md).

Frontend variables (`VITE_*`) are compiled into public JavaScript. The only one allowed is the public Sentry DSN. No API key, token or secret may ever use the `VITE_` prefix.

---

## E. Provider onboarding checklist

Use one copy of this checklist per provider. Tick each line in the credential register when it is done.

**Before an account exists**

1. The owner approves the provider, the plan and the monthly budget cap.
2. Read the data-processing terms: where data is stored, whether the provider trains on it, how long it keeps it, who its subprocessors are and how it notifies a breach.
3. Decide which LEXFLOW data the provider may receive. Write it down in the credential register. The default is the minimum: no client documents, no PAN, no party names unless the feature needs them and the firm has agreed.

**Account and credentials**

4. Create separate development, staging and production accounts or projects.
5. Create the narrowest key the provider offers: one bucket, one sending domain, one project, read-only where possible.
6. Store the key in the secrets manager (local development: the untracked `.env`). Never in source, tickets, chat or a `VITE_` variable.
7. Record in the register: owner, purpose, scope, environment, creation date and rotation date.

**Test mode**

8. Run the provider's sandbox or test mode first (test keys, a test bucket, a test inbox).
9. Prove four things and record the evidence: one real request and response; the failure path (bad key, timeout, provider down) degrades cleanly; secrets do not appear in logs or error reports; tenant data stays separated.
10. For webhooks: a forged signature is rejected, and a replayed event is processed once.

**Production mode**

11. Switch to live keys only after the owner signs off on the test-mode evidence.
12. Set usage alerts and a budget cap at the provider.
13. Add the provider to the incident runbook: how to revoke the key, who to contact, and how LEXFLOW behaves while the provider is down.
14. Rotate keys on schedule, and at once if a key may have leaked.

---

## F. Automated test coverage for integrations

| Area | Test file(s) | What it proves |
|---|---|---|
| Authentication | `backend/test/auth.test.ts`, `security-hardening.test.ts` | Login, refresh rotation and reuse detection, lockout, rate limits. |
| Authorisation | `rbac.test.ts`, `frontend/e2e/permissions.spec.ts` | Each role sees and does only what its permissions allow. |
| Tenant isolation | `tenant-isolation.test.ts`, `database-security.test.ts`, `frontend/e2e/isolation.spec.ts` | Changing an id in the URL never reaches another firm's records. RLS holds even with a raw query. |
| File security | `documents-tasks.test.ts`, `document-versions.test.ts`, `malware-scan.test.ts` | Type and size limits, checksums, access logs, version compare-and-set, malware rejection and fail-closed. |
| Storage adapter | storage tests (S3 driver runs only with `TEST_S3_ENDPOINT`) | The local driver always runs. The S3 driver runs against MinIO when it is started. |
| Error reporting | Sentry scrubber tests | Bodies, cookies, tokens and PII-like fields are removed before sending. |
| Rate limits | `real-use.test.ts` | PII reveal is limited to 60 per 15 minutes, then returns 429. |
| AI assistant | `ai-assistant.test.ts` (in progress) | Off by default, owner opt-in, permission and case-access checks, citation checking with a fake provider, no content in the audit log. |
| Webhooks, idempotency, retries | — | Not yet. Built with the webhook inbox in the production-engineering batch. |

---

## G. Status summary

This section is replaced, not appended, on each audit. The final report to the owner lists exact test counts.

- **Working and verified in this repository:** tenant isolation, RBAC, RLS, append-only audit, rate limits, PII encryption, local document storage, local email (Mailpit), backup and restore drill, `.ics` export, CNR handling, Semgrep and Trivy (run locally), Dependabot configuration.
- **Prepared, waiting for credentials or infrastructure:** S3/R2 storage, ClamAV, Sentry, Resend, AI assistant.
- **Needs an owner decision or account:** AWS region and account, Secrets Manager, KMS, WAF, uptime monitoring, log shipping.
- **Blocked on provider approval, contract or legal review:** eCourts and High Court automation, cause-list import, SCC Online / Manupatra, Leegality, DigiLocker, e-stamping, WhatsApp, SMS (DLT), Razorpay live mode.

---

## H. India hosting and data-location assessment

> **This is an engineering assessment, not legal advice.** Every row marked "confirm" must be checked with a lawyer, and against the current text of the law, before production.

### H1. Region choice

| | Hyderabad (`ap-south-2`) | Mumbai (`ap-south-1`) |
|---|---|---|
| Role proposed | Primary | Disaster recovery, or primary if a needed service is missing in Hyderabad |
| Account | Opt-in region: enable it in the AWS account first | Enabled by default |
| Services LEXFLOW needs | ECS or EC2, RDS PostgreSQL 17, S3, KMS, Secrets Manager, Backup, CloudWatch, WAF, ACM | Same list |
| Check before committing | Confirm each service above (and the PostgreSQL major version) on the AWS regional services list for the chosen region on the day of the decision. Mumbai has the longer service history. | Same |

Keeping the database, the document bucket, the backups and the logs in India covers the strictest reading of the rules below. It is the default plan.

### H2. Which rules actually apply

| Rule | What it says (summary) | Applies to LEXFLOW? |
|---|---|---|
| Digital Personal Data Protection Act 2023, s.16 | Personal data may go abroad unless the government restricts transfers to a notified country. Not a blanket localisation rule. The DPDP Rules (notified November 2025) phase in obligations. | Yes, as a data fiduciary for the firm's own users and as a processor for the firms' clients. Confirm commencement dates and the firm-versus-LEXFLOW roles with counsel. |
| CERT-In directions of April 2022 | Service providers must report listed cyber incidents within 6 hours and keep ICT system logs for 180 days within Indian jurisdiction. | Likely yes once hosted. Drives the 180-day log retention in item 26. Confirm. |
| RBI payment data storage directive (2018) | Payment system data must be stored only in India. | Applies to payment system operators (for example Razorpay), not to LEXFLOW, as long as LEXFLOW never stores card data. Confirm with the payment provider's terms. |
| Bar Council of India rules, professional confidentiality, Bharatiya Sakshya Adhiniyam privilege | Advocates must keep client information confidential. | Applies to the firms. It drives the "minimum data to third parties" rule, the per-firm AI opt-in, and contractual terms with every subprocessor. |
| Client contracts and government panel terms | Some clients (PSUs, government departments) contractually require data to stay in India. | Possible per firm. Keeping all primary data in India covers it. |

### H3. Third-party processors outside India

Sentry, Resend and the Claude API process data outside India unless a regional option is selected. The plan is to minimise what reaches them instead of relying on location:

- **Sentry:** events are scrubbed of bodies, cookies, tokens and PII-like fields before sending.
- **Email:** only the notification text is sent, never document contents.
- **Claude API:** off unless the firm owner opts in. It receives only the case facts the assistant needs. Client PAN, document files and contact details are never sent. Confirm the provider's retention and training terms for API traffic before enabling it for a firm.
