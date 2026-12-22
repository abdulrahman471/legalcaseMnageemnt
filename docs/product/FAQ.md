# LEXFLOW — Frequently Asked Questions

> Answers describe **what LEXFLOW does today** (Release 1, verified 2026-12-22). Anything not built yet is marked **Planned** with its release. If an answer here and the product disagree, the product wins and this page has a bug.

## For advocates

**Can I register a case before it has a CNR?**
Yes. CNR is optional when you register a matter. Add it later with *Edit* on the matter's page; other numbers (filing number, appeal numbers) go under *Overview → Court references*. Each CNR is checked for the 16-character format. It is stored without spaces or hyphens.

**Does LEXFLOW fetch case status or cause lists from eCourts?**
No. LEXFLOW does not connect to eCourts, High Court services, NJDG or the Supreme Court website. Those services are CAPTCHA-protected, and none of them offers an API that a private product may use. You enter hearing dates and outcomes yourself, and check them on the official portal. **Planned (R1 backlog BL-R1-08):** a visible "entered manually / last verified" label on court data.

**What happens when I record an adjournment?**
Open the hearing and choose *Record outcome → Adjourned*. You must give the reason and the next date. LEXFLOW then:
- keeps the original hearing;
- creates the next hearing linked to it;
- updates the matter's next date and timeline;
- notifies the people involved.

The hearing page shows the chain of dates.

**Two of my hearings clash. What happens?**
When you schedule a hearing for an advocate who is already listed at an overlapping time, LEXFLOW stops and shows the clashing matters. You can still save it by giving a reason, which is recorded. If the same court hall has another listing at that time, LEXFLOW only warns you, because halls routinely run many matters.

**Where do I see my day?**
- *Court calendar* shows a month grid in IST. Click a day to see its listings.
- *Hearings* lists every listing grouped by day.
- The dashboard shows upcoming hearings and your tasks.

**Can I mark a task done if something it depends on is unfinished?**
No. LEXFLOW refuses and names the unfinished prerequisite. On the task board you can move cards by drag-and-drop, or with the keyboard: focus a card, press Space, use the arrow keys, then press Space again.

**Can clients see my notes or documents?**
Not yet. There is no client portal in Release 1. Marking a document "Client visible" only flags it for future sharing. **Planned (R3):** a client portal with practitioner approval before anything is shared.

## For firm owners and administrators

**How do I add a colleague?**
Go to *Settings → Members → Invite* and choose a role. The person receives a link to set their password. Advocates also need an *advocate profile* (from *Advocates & staff*) before matters and hearings can be assigned to them.

**Someone is leaving the firm. What should I do?**
Go to *Settings → Members → Suspend access*. Their access ends on their next request. Their matters, tasks and hearings stay assigned to them until you reassign each one. **Planned (BL-R1-07):** bulk reassignment in one step.

**Can I create my own roles?**
Yes. Go to *Settings → Roles & permissions → New*, then tick the permissions the role needs. Built-in roles cannot be edited. A role that still has members cannot be deleted.

**Who can see a client's PAN?**
Everyone sees it masked. Only roles with the *reveal PAN* permission can reveal it, and every reveal is written to the audit log. PAN is also **encrypted at rest** (AES-256-GCM): the database holds only ciphertext and the last four characters, so a database copy alone does not reveal it.

**Can I see who did what?**
Yes. Members with audit access can use *Audit log* to filter by action, record type, member and date. Entries cannot be edited or deleted through the application, and the database itself blocks ordinary edits and deletions, including by the role that owns the tables. Refused access attempts (for example opening another firm's link) are also recorded.

**Can I export all my firm's data?**
Not yet. **Planned (BL-R1-10):** an owner-only export of the firm's records.

**Is there billing or invoicing?**
Not in Release 1. **Planned (R2):** fee agreements, GST-aware invoices, expenses and payment records with duplicate protection.

**Are there email or SMS reminders?**
Release 1 sends in-app notifications, plus emails for account events such as invitations, verification and password resets. There are no scheduled hearing reminders yet. **Planned (R2):** reminders with retries and delivery status. SMS and WhatsApp would come only through an authorized provider.

## For associates, paralegals and clerks

**Why can't I see a matter my colleague is working on?**
Unless your role can see all matters, you see only matters you are assigned to. Ask the lead advocate or an administrator to add you to the matter's team.

**Why is a button greyed out or missing?**
Your role does not include that permission. Hovering over a disabled control explains why where possible. The server enforces the same rule even if the button is shown.

**Can I upload any file type?**
No. You can upload PDF, Word, plain text and images, up to the configured size limit (25 MB by default). LEXFLOW checks each file's actual content, not just its name. Every document must be linked to a matter or a client.

## For clients of a firm

**Can I log in to see my case?**
Not yet. LEXFLOW is used by your advocate's office. **Planned (R3):** a client portal.

**Who can see my information?**
Only members of the firm you instructed, according to the roles the firm assigns. Each firm's data is isolated from every other firm's, both in the application and in the database itself.

## For technical support

**How is one firm kept apart from another?**
Three independent layers:
1. Every query is filtered by the member's firm.
2. PostgreSQL row-level security is applied to every firm table.
3. Composite foreign keys prevent cross-firm links.

The application connects as a database role that owns nothing and cannot bypass row-level security, even if some code tries to switch the bypass on. Sign-in and session checks use a second, separately credentialed role; only that role can look across firms, and only for identity checks. See [SECURITY_AND_PRIVACY_REQUIREMENTS.md](../security/SECURITY_AND_PRIVACY_REQUIREMENTS.md).

**Where are documents stored? Is there a public link?**
In development, documents are stored on the server's local disk (`STORAGE_LOCAL_DIR`). There are never public links: every download is authorized and logged. **Planned (before production):** encrypted object storage hosted in India.

**What does the SHA-256 checksum on a document mean?**
It is a fingerprint taken at upload; the application never changes it, and backup drills re-check every file against it. It can help whoever prepares an electronic-record certificate under Bharatiya Sakshya Adhiniyam s.63, but LEXFLOW does **not** issue that certificate.

**How do I run it locally?**
See [ENVIRONMENT_SETUP.md](../ENVIRONMENT_SETUP.md). Use only synthetic data.

**Is LEXFLOW production-ready or certified?**
No. See the exit gates in [RELEASE_1_ACCEPTANCE_CRITERIA.md](../testing/RELEASE_1_ACCEPTANCE_CRITERIA.md) and §7 of the security requirements.
