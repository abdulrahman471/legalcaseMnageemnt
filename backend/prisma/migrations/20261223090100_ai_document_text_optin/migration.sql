-- Matter intelligence: a separate firm-owner opt-in before extracted document text may be sent to
-- the AI provider. Off for every existing firm.
--
-- Additive. ADD COLUMN with a constant default is a metadata-only change in PostgreSQL 11+ (no table
-- rewrite); it takes a brief ACCESS EXCLUSIVE lock on "organizations", bounded by lock_timeout.
-- Existing table-level grants on "organizations" cover the new column.
--
-- Rollback (only before any firm has switched it on):
--   ALTER TABLE "organizations" DROP COLUMN "aiDocumentTextEnabled";

SET lock_timeout = '5s';

-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "aiDocumentTextEnabled" BOOLEAN NOT NULL DEFAULT false;
