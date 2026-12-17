# Data Privacy & Confidentiality Policy — LEXFLOW

> **Compliance Disclaimer**: The policies below describe **proposed product and engineering privacy controls** for LEXFLOW. They do **not** constitute legal advice or automatic compliance with the Digital Personal Data Protection (DPDP) Act, 2023 (India) or Bar Council rules; formal legal/compliance assessment is required before processing live client records.

---

## 1. Synthetic Data Mandate (Development & Public Demos)

- All local development seeds, automated tests, screenshots, and public demonstrations **must use strictly fictional client, lawyer, and case data**. Real client PII or court filings must never be committed to Git.

---

## 2. Personal Data Categories & Confidentiality

- **Identity & Contact Data**: Client names, emails, phone numbers, addresses, corporate authorized contacts.
- **Sensitive Identifiers**: Masked PAN (`panMasked`) or GSTIN (`gstin`) where legally needed for invoicing/KYC—never collect unnecessary Aadhaar numbers.
- **Privileged Legal Data**: Case pleadings, internal strategy notes, hearing outcomes, conflict-check findings, and confidential documents.

---

## 3. Privacy & Governance Controls (Planned)

1. **Data Minimization & Purpose Limitation**: Collect only fields required for legal representation, conflict screening, court scheduling, and statutory billing.
2. **Access Restrictions & PII Masking**: Sensitive identifiers are masked in list/detail responses; explicit reveal requires `clients:pii_reveal` and writes an immutable `AuditLog` entry.
3. **Consent & Retention**: `Client.consentRecordedAt` records onboarding consent; `Organization.retentionDays` governs retention schedules.
4. **Deletion & Legal Holds**: Soft deletion (`deletedAt`) preserves statutory billing and litigation audit trails; active legal holds prevent premature purge of retained records.
5. **Data Export & Subject Requests**: Authorized firm admins can export client/matter data (`REQ-REPORT-002`); every export is logged in `AuditLog`.
6. **Backup Retention & Incident Response**: Encrypted daily DB backups with defined retention windows; structured logging + `AuditLog` enable forensic investigation during incident response.
7. **Third-Party Processors & Future AI**: External integrations (SMTP, MS Graph, Slack, Twilio, S3) are optional and configured per org; Phase 14 AI processing must enforce strict `organizationId` isolation and avoid training external models on confidential firm documents.
