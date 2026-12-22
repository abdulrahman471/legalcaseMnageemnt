# Indian Legal & Court Source Register

> **Research date:** 2026-12-22.
>
> **How the research was done:**
> - Read-only.
> - No CAPTCHA was bypassed.
> - No project or personal data was sent to any service.
>
> **Source markers:**
> - **[P]** = an official page fetched and read.
> - **[P-mirror]** = official gazette or statute text read from an unofficial reproduction, because the official host was blocked (HTTP 403).
> - **[S]** = secondary or commentary source only. Verify before relying on it.
>
> **This is not legal advice.** Before LEXFLOW makes any compliance claim, a practising Indian data-protection and litigation lawyer must confirm §5.

## 1. Headline conclusions

1. **No court data API is available to a private SaaS.**
   - No public API documentation was found on services.ecourts.gov.in, hcservices.ecourts.gov.in, njdg.ecourts.gov.in or ecommitteesci.gov.in.
   - The NJDG "Open API" described in government releases [S] serves Central and State Governments and institutional litigants, using a departmental ID and an access key. It is not open to private companies.
2. **The official services are built for people, not machines.**
   - CAPTCHA protects the eCourts CNR search, most High Court searches, SCR judgment search and NJDG.
   - The portal terms say the data is "for reference only" and "not meant for legal evidence".
   - The terms neither permit nor prohibit automated access. **Silence is not permission.**
3. **Most DPDP obligations are not yet in force.**
   - The core obligations of the DPDP Act 2023 and the DPDP Rules 2025 commence about **13 May 2027**, 18 months after gazette publication on 13 Nov 2025.
   - LEXFLOW should design for them now.
4. **BSA s.63 applies to electronic records.**
   - Bharatiya Sakshya Adhiniyam (BSA) s.63(4) requires a certificate with a **hash value** to accompany any electronic record offered in evidence.
   - The SHA-256 checksums LEXFLOW stores help a lawyer prepare that certificate. They are **not** the certificate.

## 2. Source register

| # | Source | URL | Provides | Access / limits |
|---|---|---|---|---|
| 1 | eCourts Services app help [P] | https://services.ecourts.gov.in/App/apphelp.html | CNR entry format, search modes, My Cases, notes, calendar, export | "Information provided is for reference only." No API |
| 2 | eCourts Services app FAQ [P] | https://services.ecourts.gov.in/App/appfaq.html | CNR definition, features, languages | No API |
| 3 | eCourts Services portal [P] | https://services.ecourts.gov.in/ | Searches by CNR, case status, orders, cause list, caveat | **CAPTCHA** |
| 4 | eCourts disclaimer [P] | https://services.ecourts.gov.in/ecourtindia_v6/?p=disclaimer/index | Liability terms | "not meant for legal evidence" |
| 5 | High Court services [P] | https://hcservices.ecourts.gov.in/ | HC and bench search modes, orders by neutral citation | **CAPTCHA** |
| 6 | HC services terms and disclaimer [P] | hcservices …/static_pages_for_HC/static/terms.php, disclaimer.php | Use terms | Not to be "used for any legal purposes". Automated access not mentioned |
| 7 | NJDG [P] | https://njdg.ecourts.gov.in/ (HC: /hcnjdg_v2/, SC: https://scdg.sci.gov.in/) | Pendency and disposal statistics | CAPTCHA modal |
| 8 | NJDG T&C, copyright, disclaimer [P] | https://njdg.ecourts.gov.in/njdg_v3/?p=home/footerlinks/tc (/cp, /di) | Reuse terms | Reuse needs "duly & prominently acknowledging the source". Hyperlinking policy **not read** |
| 9 | eCommittee, Supreme Court of India [P] | https://ecommitteesci.gov.in/ | Service descriptions | No API content |
| 10 | SC/HC judgment search (SCR) [P] | https://scr.sci.gov.in/scrsearch/ | Judgment search by keyword, SCR or neutral citation | **CAPTCHA**. T&C not read |
| 11 | Calcutta HC — CIS "Case Number Record" [P] | https://www.calcuttahighcourt.gov.in/downloads/ecourt_files/cis3/Some_Important_Modules/Case_Number_Record.pdf | **Official CNR structure** (district judiciary) | 2019 training document |
| 12 | PIB — DPDP Rules 2025 notified (17 Nov 2025) [P] | https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/nov/doc20251117695301.pdf | Rule summary, penalties, phasing | — |
| 13 | DPDP Rules 2025, G.S.R. 846(E) [P-mirror] | Official MeitY PDF blocked (403). Gazette scan at https://dpdpa.com/DPDP_Rules_2025_English_only.pdf | Full rule text | Confirm against egazette.gov.in |
| 14 | DPDP Act commencement, G.S.R. 843(E) [S] | Secondary summary | Sections and dates | Gazette not read |
| 15 | PIB — eCourts MMP explainer (Sep 2023) [P] | https://static.pib.gov.in/WriteReadData/specificdocs/documents/2023/sep/doc2023922255101.pdf | NJDG scale, eCourts channels | — |
| 16 | BSA 2023 s.63 and Schedule [P-mirror] | India Code was not retrievable. Read from a bare-act mirror | s.63 text, certificate form | Confirm against India Code |
| 17 | BSA commencement S.O. 849(E) [S] | Secondary | In force 1 July 2024 | — |
| 18 | Pune Bar Assn v. UoI, SC, 22 May 2026 [S] | LiveLaw report | s.63(4) upheld; hash = "electronic fingerprint" | Judgment not read |
| 19 | Bar Council of India Rules [S] | Official site unreadable (JS only) | Part VI Ch. II r.17 confidentiality | Unverified from official source |

Hosts that failed with 403, a TLS error or a timeout: meity.gov.in, doj.gov.in, mha.gov.in, pib.gov.in HTML pages, indiacode (JS-rendered), informatics.nic.in, eparlib.sansad.in.

## 3. Findings that shape the product

### 3.1 CNR (Case Number Record)
- **Definition:** a "unique identification number assigned to each case", for a case filed in a district or taluka court [P, src 2, 9].
- **Entry rule:** "16-character alphanumeric CNR Number without spaces or hyphens" [P, src 1, 3].
- **District structure** [P, src 11]:

  | Positions | Field | Form |
  |---|---|---|
  | 1–2 | State code | letters |
  | 3–4 | District code | letters |
  | 5–6 | Establishment code | digits |
  | 7–12 | Filing serial | 6 digits |
  | 13–16 | Filing year | 4 digits |

  So `PBJL010152942016` may be *displayed* as `PBJL01-015294-2016`, but it must be stored without hyphens.
- **Not verified:** the High Court and Supreme Court layouts. The Supreme Court also uses diary numbers.
- **Why the CNR exists:** case type/number/year such as "OS 1/2016" repeats across courts. Only the CNR is nationally unique [P, src 11].

**LEXFLOW today**
- `cases.validation.ts` hard-requires `^[A-Z]{4}[A-Z0-9]{2}\d{10}$`. That is compatible with the district layout, but it would **reject** any High Court or Supreme Court CNR that does not match.
- CNR uniqueness is scoped per tenant, which is correct: two firms can track the same case.
- See BL-R1-02.

### 3.2 Case identifiers
eCourts searches by four identifiers [P, src 1]:
- **case number** = case type + registration number + registration year;
- **filing number** + filing year, which is a *different* identifier;
- CNR;
- FIR (police station + FIR number + year).

**LEXFLOW today:** `court_case_references` already stores typed references (`COURT_REFERENCE_TYPES`). Make sure the UI never treats Type/No./Year as unique without the court.

### 3.3 Court hierarchy
- **Supreme Court:** separate.
- **High Court:** then Bench.
- **District:** State → District → Court Complex → Establishment → Court (number and judge). Taluka courts sit under the district.
- **Tribunals:** separate types.

**LEXFLOW today:** court types, courts, court locations (bench/complex) and courtrooms (hall). This matches; "establishment" is folded into location.

### 3.4 What eCourts shows, and the app features to match

**What eCourts shows:** case details, status, parties with their advocates, hearing/case history, orders, IA and transfer details, and subordinate-court information. Field-level labels such as "business on date", "purpose" and "next date" were seen only as outline headings and are **unverified**.

**eCourts app features, and the LEXFLOW equivalent** (all entered manually, with no sync):

| eCourts app | LEXFLOW |
|---|---|
| My Cases watchlist | "Only my matters" filter |
| Per-case notes | Case notes |
| Calendar of upcoming dates | Calendar page |
| Export/import backup | BL-R1-10 firm export |
| Cause list for advocates | Not built. Manual hearing list per day exists |
| Multilingual UI | Not built (English only); R3 candidate |

### 3.5 NJDG
- Publishes daily pendency and disposal statistics by age band, delay reasons and case type.
- "The pendency data at the national, state and district levels are open and in the public domain" [P].
- Reuse requires prominent acknowledgement of the source [P].
- No bulk open-data licence was found.

### 3.6 DPDP Act 2023 and DPDP Rules 2025

**Commencement**

| Status | Provisions |
|---|---|
| In force from 13 Nov 2025 | Definitions; Data Protection Board (Rules 1, 2, 17–21; Act ss.18–26 and related) |
| In force from about 13 Nov 2026 | Consent Manager registration (Rule 4) |
| **About 13 May 2027** | Notice, consent, security safeguards, breach notification, children, rights, penalties (Rules 3, 5–16, 22, 23; Act ss.3–17, 27–34, …) |

- A proposal to shorten the 18-month window to 12 months has been reported [S], with no gazette amendment seen.
- Until then, IT Act s.43A and the SPDI Rules 2011 reportedly continue to apply [S].

**Obligations relevant to LEXFLOW** (G.S.R. 846(E) [P-mirror]):

| Rule | Obligation | LEXFLOW mapping |
|---|---|---|
| r.3 | Itemised notice in plain language, with withdrawal as easy as consent | Tenant notice and consent templates (R2) |
| r.6 | Encryption, obfuscation or masking; access control; access logs with monitoring; backups; **logs kept 1 year**; processor contracts | RBAC + RLS ✅; PAN masking ✅ but **not encrypted** (SEC-GAP-03); audit log ✅; backups ✗ (BL-OPS-01) |
| r.7 | Breach: tell affected persons without delay; tell the Board without delay, then a detailed report **within 72 h** | Incident runbook + tenant notification (security doc §5) |
| r.8(3) | Keep personal data and processing logs **≥ 1 year** (applies to cloud processors too) | Audit retention ≥ 1 year; no purge job before that |
| r.9 | Publish a contact person or DPO | Product setting + privacy page |
| r.10–11 | Verifiable parental consent for children | Minor flag on client portal users (R3) |
| r.14 | Rights requests answered within 90 days; nomination | Per-client export, correct and erase tooling (R2) |
| r.15 | Cross-border transfer allowed unless restricted | Host in India by default; subprocessor register |

**Penalties** [P, PIB]:
- Up to ₹250 crore for failing to keep security safeguards.
- Up to ₹200 crore for breach-notification or children's-data failures.
- Up to ₹50 crore for other failures.

**LEXFLOW's role (inference, not advice):**
- **Data Processor** for each law-firm tenant.
- **Data Fiduciary** for its own account and billing data.
- The s.17(1)(a) exemption for "enforcing any legal right or claim" may cover advocates, but **s.8(5) security still applies**.

### 3.7 Bharatiya Sakshya Adhiniyam 2023 (in force 1 July 2024)
- **s.63(1)–(2):** electronic records are admissible if four conditions are met (regular use, regular input, proper operation, faithful output).
- **s.63(4):** a certificate must accompany the record each time it is produced. It is signed by the person in charge of the device **and an expert**, in the Schedule form.
- **Schedule form:** device type (including **Cloud**), identifiers, and the **hash value with its algorithm** (SHA1/SHA256/MD5/other), with a hash report attached.
- **Old law:** proceedings started before 1 July 2024 reportedly continue under the Indian Evidence Act [S].

**LEXFLOW today:**
- SHA-256 is computed and stored per document version ✅, and download access is logged ✅.
- **Gap:** an exportable "hash and custody report" per document, labelled as an aid to the certificate (BL-R3-08 scope, could move to R2).
- **Never** claim "court-admissible" or "BSA-compliant".

### 3.8 Criminal references (BNSS 2023) [S]
- s.173 BNSS replaces CrPC s.154 from 1 July 2024. It allows e-FIR (signed within 3 days) and zero FIR.
- eCourts identifies pre-trial matters by **police station + FIR number + year** [P].

**LEXFLOW:**
- Store offence sections together with their code (IPC/CrPC or BNS/BNSS), because matters filed before July 2024 continue under the old codes.
- Candidate fields on `court_case_references`: FIR number, police station, year.

### 3.9 Advocate confidentiality [S]
- BCI Rules Part VI Ch. II r.17 forbids breaching the duty of professional communications (IEA s.126, now BSA s.132).
- LEXFLOW therefore treats all matter data as privileged by default:
  - no cross-tenant analytics;
  - no AI training on tenant data;
  - platform-staff access only through break-glass, and audited.

## 4. Product rules derived from this register

| Rule | Status |
|---|---|
| No scraping or CAPTCHA automation of eCourts, HC services, NJDG or SCR | Policy ✅ (nothing implemented) |
| No UI or marketing text claiming "synced with eCourts", "official data" or "court-admissible" | ✅ Check before each release |
| Court data is entered manually, and provenance is shown ("Entered manually — verify on the official portal") | ◐ BL-R1-08 |
| Outbound plain links to public portals only after reading their hyperlinking policies | ✗ Pending policy read |
| Acknowledge the source prominently when showing anything copied from eCourts/NJDG | Policy |
| Store CNR without hyphens; hard check 16 alphanumeric; district pattern as a soft warning | ◐ BL-R1-02 |
| SHA-256 at upload, immutable; access log | ✅ |
| Logs and personal data kept ≥ 1 year | ✅ (no purge exists) — document it |
| India hosting by default | 📐 BL-R4-06 |
| An official API is used only after written authorization or a published API for private parties | Blocker for any court-sync feature |

## 5. Unresolved and unverified

1. High Court and Supreme Court CNR layouts.
2. eCourts field-level labels for hearing history.
3. NJDG Open API eligibility and terms (primary pages blocked).
4. Hyperlinking policies of NJDG, eCourts and SCR, and the SCR T&C.
5. Legal status of third-party "eCourts API" vendors. Do not adopt one without legal review.
6. DPDP commencement gazette G.S.R. 843(E). The exact date is 13 or 14 May 2027, and any 2026 amendment or Removal of Difficulties Order is unconfirmed.
7. DPDP Rules text was read from a mirror and must be confirmed on egazette.gov.in.
8. LEXFLOW's processor/fiduciary role and the s.17(1)(a) exemption need a lawyer's opinion.
9. BSA s.2(1)(d), s.57, s.61–62 and the s.170 savings clause; the official India Code text could not be read.
10. BNSS s.173 and s.531 details (secondary sources only).
11. The official text of BCI Rule 17, and any BCI guidance on cloud storage.
12. The eCourts app's language list is inconsistent across official sources.
