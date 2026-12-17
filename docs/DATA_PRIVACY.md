# Data Privacy & Governance — LEXFLOW

## 1. Synthetic Data Mandate (Development & Public Demos)

- **Strictly fictional data** (synthetic client names, addresses, phone numbers, email addresses, PAN/GSTIN placeholders, and case descriptions) must be used in all local seeds, tests, screenshots, and public demo deployments.
- Never commit real client records, court orders, or PII to the repository.

---

## 2. Privacy Controls for Real Legal Operations (DPDP Act, 2023 Readiness)

1. **Data Minimization & Purpose Limitation**: Collect only fields needed for client representation, conflict screening, court filings, and statutory billing.
2. **PII Masking & Audited Reveal**: Sensitive identifiers (e.g., masked PAN/Aadhaar/government IDs—never store full Aadhaar unnecessarily) are masked in standard list/detail responses and revealed only via an explicit `clients:pii_reveal` action recorded in `audit_logs`.
3. **Consent Tracking**: `clients.consentRecordedAt` and intake privacy notices capture explicit consent metadata during client onboarding.
4. **Data Retention & Erasure**: Configurable organization retention policies (`retentionDays`) govern archival and purge workflows after statutory limitation/bar retention periods, while preserving immutable financial/audit obligations where legally required.
5. **Data Export & Access Rights**: Support structured export of a client's authorized profile/matter data and controlled account deactivation/erasure workflows.
6. **Encryption**: TLS 1.2+ in transit; encrypted storage at rest for database volumes, backups, and sensitive `integrations.configEncrypted` secrets.
