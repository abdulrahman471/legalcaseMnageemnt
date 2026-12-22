-- =============================================================================
-- SEC-GAP-03 / BL-SEC01 — client PAN encrypted at rest.
--
-- New writes store AES-256-GCM ciphertext in "panCiphertext" (format v1:<keyId>:<iv>:<tag>:<ct>,
-- bound to organizationId + clientId as additional authenticated data) and only the last four
-- characters in "panLast4" for the masked display. The legacy plaintext "pan" column is kept
-- ONLY so existing rows can be converted by `pnpm --filter @lexflow/backend pii:backfill`
-- (the key lives in the application environment, so SQL cannot encrypt). The column is never
-- written by the application any more and is to be dropped once every environment is backfilled.
-- =============================================================================

ALTER TABLE "clients"
  ADD COLUMN "panCiphertext" TEXT,
  ADD COLUMN "panLast4" VARCHAR(4);

-- A row never holds both the plaintext and the ciphertext.
ALTER TABLE "clients"
  ADD CONSTRAINT "clients_pan_single_representation" CHECK ("pan" IS NULL OR "panCiphertext" IS NULL);

ALTER TABLE "clients"
  ADD CONSTRAINT "clients_pan_last4_length" CHECK ("panLast4" IS NULL OR char_length("panLast4") = 4);
