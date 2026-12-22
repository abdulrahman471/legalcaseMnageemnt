# LegalTech Repository Research

> **Research date:** 2026-12-22.
> **Extends:** [REFERENCE_ANALYSIS.md](../REFERENCE_ANALYSIS.md), which covered JuridicAI, AnikaLegal Clerk and Court-Case-Management.
>
> **Method:**
> - Repository metadata came from the public GitHub REST API.
> - Each repo was read-only cloned into a scratch folder with git hooks disabled.
> - Nothing from any repo was built, executed or copied into LEXFLOW.
> - Each claim below cites a file in the inspected repo.
> - Where a repository commits a credential, we describe it here but do not reproduce the value.
>
> **Licence rule:** a repository with no licence grants no reuse rights. LEXFLOW takes **ideas only** from every project below. No code is copied.

## 1. Comparison matrix

| # | Repository | Academic status | Stack | Licence | Last commit (commits) | Tests / CI | Relevance |
|---|---|---|---|---|---|---|---|
| 1 | [Soumyajha17/LegalEase](https://github.com/Soumyajha17/LegalEase) | **Documented:** academic team project, Manipal Institute of Technology | PHP (OCI8), Oracle XE | none | 2026-10-28 (2) | none | Low |
| 2 | [gaurav-nikam-ds/LexAI](https://github.com/gaurav-nikam-ds/LexAI) | **Documented:** MCA final-year project (SPPU) | Flask, SQLite, scikit-learn, Mistral API | none | 2026-12-17 (17) | ad-hoc scripts, no CI | Low–Medium |
| 3 | [Ally-mongala/legal-case-erp](https://github.com/Ally-mongala/legal-case-erp) | **Documented:** student integrated software project (South Africa) | Java 21, Javalin, H2/PostgreSQL, PDFBox, JUnit 5 | none | 2026-11-20 (3) | 14 JUnit files + GitHub Actions | **High** |
| 4 | [nasbalty01/Smart-Legal-Tech](https://github.com/nasbalty01/Smart-Legal-Tech) | **Documented:** final-year project, SZABIST (Pakistan) | Laravel 12, React 18, MySQL | none (README badge says MIT; no LICENSE file) | 2026-04-14 (1) | default example only | Low |
| 5 | [tanujasadam/Legal-Case-Management](https://github.com/tanujasadam/Legal-Case-Management) | Not established | Express, MongoDB, React | none | 2026-05-27 (1) | none | Low–Medium |
| 6 | [GeoBrodas/adalat-court-management](https://github.com/GeoBrodas/adalat-court-management) | Not established | Next.js, MongoDB, NextAuth | MIT | 2021-11-21 (27) | none | Low |
| 7 | [17Krish1707/CCMS](https://github.com/17Krish1707/CCMS) | **Documented:** software-engineering lab exercise | Static HTML/JS, in-memory | none | 2026-10-08 (1) | none | Low (one useful algorithm) |
| 8 | [Rehnkhan/e-Courts_management_system](https://github.com/Rehnkhan/e-Courts_management_system) | Not established | Express, MySQL | MIT | 2024-08-27 (12) | none | Low |
| 9 | [AnikaLegal/clerk](https://github.com/AnikaLegal/clerk) | Production nonprofit system (Australia) | Django, OpenAPI, Docker | none | 2026-12-16 (~1,450) | CI test, deploy, staging and backup workflows | **High** (engineering maturity) |
| 10 | [Rithik150500/NowlezMunshi](https://github.com/Rithik150500/NowlezMunshi) | Not established (AI-assisted) | TypeScript pnpm monorepo, Vitest | none | 2026-06-07 (33) | 50 test files + CI (not run by us) | **High** (India / eCourts domain) |
| 11 | [ArkCase/ArkCase](https://github.com/ArkCase/ArkCase) | Enterprise open source | Java/Spring, Solr, Alfresco | LGPL-3.0 | 2023-05-10 (~22,700) | unit + integration | Low–Medium |
| 12 | [ParamvirSingh55/Court-Case-Management-System](https://github.com/ParamvirSingh55/Court-Case-Management-System.github.io) | Not established | PHP, MySQL | none | 2023-07-28 (24) | none | Low |
| 13 | [team-narcos/legal-case-management-system](https://github.com/team-narcos/legal-case-management-system) | "DBMS project" (implied coursework) | React/TS, Express/TS, SQLite | MIT | 2025-09-11 (3) | none | Low |

All 13 repositories exist, and none is archived. None of their test suites was executed, so claims such as "155 tests green" and "11 of 12 requirements done" are **self-reported**.

## 2. Findings per repository

### 1. LegalEase
**What it has**
- Client, lawyer and judge dashboards.
- Object-level checks on case pages: a client can only open their own cases, and a judge must be linked to a case through CJUDGE before opening it.
- Every query uses bind variables.

**Defects**
- The login looks a user up **by email only and never checks the password** (`login.php`).
- The Oracle superuser password is hard-coded about 19 times.
- No schema is committed, and the registration form has no handler.
- IDs are generated with `MAX()+1`, so concurrent inserts collide.

**What LEXFLOW can learn:** keep judge–case and lawyer–case assignments as explicit join tables, and authorize every request against them. LEXFLOW already does this with `case_lawyers`.

### 2. LexAI
**What it has**
- India-specific content: mappings from IPC to BNS and from CrPC to BNSS, and Hinglish input handling.
- A "not legal advice" disclaimer.
- Chatbot intents that staff can edit without code changes.

**Defects**
- Hard-coded Flask secret key.
- Unsalted SHA-256 password hashing.
- IDOR on case documents and messages: any logged-in user can read any case.
- Any lawyer can change the status of any case.
- `pickle.load` on model files.
- The README says Gemini, but the code calls Mistral.

**What LEXFLOW can learn:**
- Keep statute-mapping reference data, such as IPC→BNS sections, for future case classification.
- Every AI output needs a disclaimer and a human-review boundary.
- Do **not** build "win rate" or "success score" features; see §4.7.

### 3. LegalCase ERP — closest in workflow maturity
**What it has**
- Practitioner approval before anything reaches a client.
- `ConflictCheckService` for adverse-party matching.
- Documents encrypted with AES-256-GCM.
- Hash-chained, tamper-evident audit log (`AuditService.java`).
- Deadline extraction that records a confidence score, the source text span and the page number.
- A check that blocks a file from being filed against the wrong matter.
- Trust ledger.
- Object-level authorization (`requireCaseRead`).
- PBKDF2 password hashing with a login guard.
- CI that runs end-to-end tests.

**Weaknesses**
- Single firm: there is no tenant column anywhere.
- The JWT secret falls back to a hard-coded default, and the AES key is derived from the JWT secret.
- Demo passwords are published.
- It was built in 3 commits.

**What LEXFLOW can learn**
1. An approval gate before any document or summary becomes client-visible (R3 client portal, BL-R3-01).
2. Conflict checking at intake (BL-R2-01).
3. A hash chain over `audit_logs`, as a candidate enhancement to BL-SEC.
4. Validating that an uploaded file matches the matter it is filed under.
5. Provenance (source span, page, confidence) on AI extractions (BL-R3-04).

### 4. Smart Legal-Tech
**What it has:** adjournment notes on hearings, case stages, and a firm → attorney hierarchy.

**Defects**
- "Automatic conflict detection" is actually a **manual checkbox**.
- No API route has auth middleware.
- Mass assignment is possible (`$guarded = []` together with `$request->all()`).

**What LEXFLOW can learn:** treat adjournment as a first-class hearing outcome. LEXFLOW already does: an adjournment requires a reason and a next date.

### 5. Legal-Case-Management (MERN)
**What it has:** modules close to LEXFLOW Release 1 (clients, cases, documents, hearings, timeline, notifications).

**Defects**
- **Uploads are served publicly** through `express.static('/uploads')`, and an uploaded file is committed.
- IDOR on `GET /role-cases/cases/:id`.
- Any lawyer can take over any case.
- Users choose their own role at sign-up.
- `.env` and `node_modules` are committed.

**What LEXFLOW can learn:** use this repo as a checklist of anti-patterns to test against (BL-T02, BL-T06). LEXFLOW serves documents only through an authorized stream, with no public URLs.

### 6. Adaalat
**What it has:** NextAuth sign-in with credentials or Google.

**Defects**
- **A database connection string with credentials is committed**; it must be treated as compromised.
- The add-case and delete-case APIs have no session check.
- The invoice feature promised in the README does not exist.

**What LEXFLOW can learn:** the idea of fee heads per hearing (appearance, drafting, clerkage) as billing line types, for BL-R2-02.

### 7. CCMS
**What it has:** an interval-overlap test (`s1 < e2 && s2 < e1`) for judge and courtroom double-booking.

**What LEXFLOW can learn:** LEXFLOW already does this on the server. An advocate overlap blocks unless the user overrides it with a reason; a court-hall overlap only warns. A per-judge check could be added once judges are structured data.

### 8. e-Courts Management System
**What it has:** a party–case–hearing link table.

**Defects**
- A `/custom-query` endpoint designed to run arbitrary client-supplied SQL.
- A "get" route that actually inserts rows.
- MySQL root user with an empty password.
- No authentication.
- **Official eCourts/NIC logos are shipped**, which risks implying government affiliation.

**What LEXFLOW can learn:**
- Hearing participants linked to case parties (LEXFLOW already has `hearing_participants.casePartyId`).
- Never use official emblems.

### 9. AnikaLegal Clerk — production engineering reference
**What it has**
- Role hierarchy Admin > Coordinator > Lawyer > Paralegal, with lawyers limited to their assigned cases.
- Typed key dates per case and an event stream.
- A django-auditlog audit trail.
- A generated OpenAPI contract.
- CI workflows for testing, deploy, staging and backup.
- Environment files committed **encrypted**.

**What LEXFLOW can learn:**
- LEXFLOW already has the equivalent of assigned-only access (`cases:read` vs `cases:read_all`), an event timeline and an exported OpenAPI file.
- What it lacks are the **CI, staging and backup workflows** (BL-CI01, BL-OPS-01, BL-R4-06).

### 10. NowLez / Munshi — India domain reference
**What it has**
- Case tracking keyed on CNR.
- A daily refresh with a diff engine that separates alert-worthy changes from silent ones.
- Cause-list cross-referencing.
- Documents summarised with citations to CNR, order and page.
- A `CourtDataSource` port with a mock adapter.

**Caution**
- Its court data comes from a **reverse-engineered eCourts mobile protocol** (APK teardown, MITM runbook).
- The project itself lists "legal/compliance sign-off (§43 IT Act, DPDP, ToS)" as **blocking**.
- There is no auth and no multi-tenancy.

**What LEXFLOW can learn**
1. A `CourtDataSource` interface whose default is "manual entry". A real adapter is switched on by configuration only after legal approval (BL-R1-08 provenance first).
2. Classify changes as alert-worthy (next date changed, order uploaded) or silent.
3. Treat CNR as a strong natural key within a tenant (BL-R1-01/02).

**Do not adopt** reverse engineering or MITM of eCourts.

### 11. ArkCase
A configurable case-type and workflow engine with plugin boundaries. It is LGPL-3.0, Java-heavy and aimed at FOIA/government use, so it is off-domain for LEXFLOW. Only the idea of an integration plugin boundary is relevant (BL-R4-04).

### 12. Court-Case-Management-System (ParamvirSingh55)
**What it has:** client → lawyer case requests that the lawyer accepts or rejects, and bcrypt passwords.

**Defects**
- SQL injection through `$_GET` interpolated into UPDATE statements.
- Reflected XSS.
- MySQL root user with an empty password.

**What LEXFLOW can learn:** a client-initiated intake request (BL-R2-05).

### 13. team-narcos
A mock AI model, a search over 6 preloaded cases, and committed `node_modules`. Little value.

## 3. Ranked references

1. **legal-case-erp:** approval gates, conflict checks, encryption at rest, hash-chained audit, extraction provenance.
2. **NowlezMunshi:** CNR-centric tracking, cause lists, a court-data port, alert classification. Also a legal caution.
3. **AnikaLegal Clerk:** assigned-case access, key dates and events, CI/CD, staging and backup discipline.
4. **tanujasadam MERN:** an anti-pattern checklist for IDOR and public uploads.
5. **CCMS:** the overlap algorithm, which LEXFLOW already has.
6. **LexAI:** a statute mapping and AI disclaimer, for Release 3.
7. **Smart-Legal-Tech:** adjournment notes and stages, which LEXFLOW already has.
8. The rest: lessons only.

## 4. Cross-cutting lessons and what LEXFLOW does about them

| # | Lesson | Evidence | LEXFLOW status |
|---|---|---|---|
| 4.1 | Object-level authorization is where student projects fail | IDOR, unauthenticated routes or broken login in 5 of the 8 assigned repos | ✅ Repository scoping + RLS + tenant-isolation tests. Add E2E URL-tampering test BL-T02 |
| 4.2 | Never serve documents statically | tanujasadam `/uploads` | ✅ Authorized stream download with access log. Encryption at rest of files: candidate (BL-SEC) |
| 4.3 | Secrets hygiene | adalat and LegalEase commit credentials; several have default secrets | ✅ `.env` ignored; env validated at boot. Add a production check that refuses default secrets (BL-SEC03 scope) |
| 4.4 | Multi-tenancy has little prior art | Only LEXFLOW has org-scoped RLS | ✅ Differentiator. Must keep testing in-house |
| 4.5 | India court workflows | CNR key, court hierarchy, adjournments, next date, cause lists, double-listing warnings | ✅ / ◐ Cause-list import not built; manual only |
| 4.6 | Court data is a legal question first | NowLez flags §43 IT Act / DPDP / ToS | ✅ Policy: no scraping; see [INDIAN_LEGAL_SOURCE_REGISTER.md](INDIAN_LEGAL_SOURCE_REGISTER.md) |
| 4.7 | AI needs human approval and provenance; avoid outcome prediction and "win rate" | ERP, NowLez, LexAI. Bar Council of India rules restrict advocate advertising and solicitation, so any rating, marketplace or win-rate feature needs legal review | 📐 R3 design rule |
| 4.8 | Billing in India needs INR and GST design | adalat (claimed only), ERP trust ledger | 📐 BL-R2-02 |
| 4.9 | Licences | 9 of 13 have no licence; only MIT/LGPL repos are reusable, and none is worth copying | Ideas only |

## 5. Not verified

- Whether any repository builds, runs or passes its tests. Nothing was executed.
- Accuracy claims for any AI feature.
- Whether credentials committed to public repositories are still live. They were deliberately not tested.
- ArkCase and Clerk security were assessed only at the level of their README and models.
- The exact wording of the Bar Council of India rules and of the eCourts terms of service. These are flagged for legal review.
