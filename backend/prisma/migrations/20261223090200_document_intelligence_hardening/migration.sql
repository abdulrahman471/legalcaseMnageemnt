-- Document intelligence hardening, from the migration review of 20261223090000 / 090100.
-- Touches only the three intelligence tables and adds one unique index on document_versions.
-- No existing column is changed and no document data is rewritten; the one UPDATE below sets the new
-- "isPending" flag on existing extraction jobs.
--
--  1. Consistency keys: an extraction's (document, version id, version number) must be one real
--     document version, and a chunk's (document, version number) must match its extraction. Before,
--     each id was checked on its own, so a mismatched row could show one document's text under
--     another document's access rules.
--  2. Queue: "isPending" (kept by a trigger) replaces the (status, queuedAt) index. Enum comparison
--     is not leakproof, so under FORCE ROW LEVEL SECURITY that index was never used; a boolean
--     comparison is leakproof, so the new index is used. "claimToken" fences results to the worker
--     that holds the job.
--  3. ai_outputs is a work record: content and authorship never change, the review decision is
--     written once, and runtime roles cannot DELETE rows.
--  4. CHECK constraints and least-privilege grants on the new tables.
--
-- Locking: dropping and re-adding the foreign keys takes ACCESS EXCLUSIVE on document_versions,
-- document_extractions, document_chunks (and the trigger on ai_outputs), held until the migration
-- commits: reads and writes of document versions wait for that time (short: the intelligence tables
-- are small or empty where this still has to run). All four are locked first, in the order the
-- application takes them, so the migration cannot deadlock with an upload or the worker.
-- lock_timeout fails fast instead of queueing behind traffic; re-run deploy after such a failure.
--
-- Rollback: a failed apply rolls back by itself (re-run deploy, or `prisma migrate resolve
-- --rolled-back` to mark it). To undo a SUCCESSFUL apply, ship a new forward migration doing:
--   DROP TRIGGER document_extractions_pending ON "document_extractions";
--   DROP TRIGGER ai_outputs_write_once ON "ai_outputs";
--   DROP FUNCTION lexflow_extraction_pending(), lexflow_ai_output_write_once();
--   ALTER TABLE "document_chunks" DROP CONSTRAINT "document_chunks_organizationId_documentId_extractionId_ver_fkey";
--   ALTER TABLE "document_extractions" DROP CONSTRAINT "document_extractions_organizationId_documentId_versionId_v_fkey";
--   re-add the two FKs dropped below; DROP the four new indexes; recreate the (status, queuedAt) index;
--   ALTER TABLE "document_extractions" DROP COLUMN "claimToken", DROP COLUMN "isPending";
--   drop the CHECK constraints added in section 4 and GRANT back the privileges revoked in section 5;
--   then restore schema.prisma and the code from before this migration.
SET lock_timeout = '2s';
LOCK TABLE "document_versions", "document_extractions", "document_chunks", "ai_outputs" IN ACCESS EXCLUSIVE MODE;

-- ----------------------------------------------------------------------------- 1. Consistency keys

ALTER TABLE "document_chunks" DROP CONSTRAINT "document_chunks_organizationId_extractionId_fkey";
ALTER TABLE "document_extractions" DROP CONSTRAINT "document_extractions_organizationId_versionId_fkey";

CREATE UNIQUE INDEX "document_versions_organizationId_documentId_id_versionNumbe_key" ON "document_versions"("organizationId", "documentId", "id", "versionNumber");
CREATE UNIQUE INDEX "document_extractions_organizationId_documentId_id_versionNu_key" ON "document_extractions"("organizationId", "documentId", "id", "versionNumber");

ALTER TABLE "document_extractions" ADD CONSTRAINT "document_extractions_organizationId_documentId_versionId_v_fkey" FOREIGN KEY ("organizationId", "documentId", "versionId", "versionNumber") REFERENCES "document_versions"("organizationId", "documentId", "id", "versionNumber") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "document_chunks" ADD CONSTRAINT "document_chunks_organizationId_documentId_extractionId_ver_fkey" FOREIGN KEY ("organizationId", "documentId", "extractionId", "versionNumber") REFERENCES "document_extractions"("organizationId", "documentId", "id", "versionNumber") ON DELETE CASCADE ON UPDATE CASCADE;

-- Search and chronology read only the current version of each document.
DROP INDEX "document_chunks_organizationId_documentId_idx";
CREATE INDEX "document_chunks_organizationId_documentId_versionNumber_idx" ON "document_chunks"("organizationId", "documentId", "versionNumber");

-- ----------------------------------------------------------------------------- 2. Queue

ALTER TABLE "document_extractions" ADD COLUMN "claimToken" UUID,
ADD COLUMN "isPending" BOOLEAN NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION lexflow_extraction_pending() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW."isPending" := NEW."status" IN ('QUEUED', 'PROCESSING');
  RETURN NEW;
END
$$;
CREATE TRIGGER document_extractions_pending
  BEFORE INSERT OR UPDATE ON "document_extractions"
  FOR EACH ROW EXECUTE FUNCTION lexflow_extraction_pending();

-- Existing jobs: rows default to true, so only finished ones need writing (the trigger keeps it from here on).
UPDATE "document_extractions" SET "isPending" = false WHERE "status" NOT IN ('QUEUED', 'PROCESSING');

DROP INDEX "document_extractions_status_queuedAt_idx";
CREATE INDEX "document_extractions_isPending_queuedAt_idx" ON "document_extractions"("isPending", "queuedAt");

-- ----------------------------------------------------------------------------- 3. ai_outputs write-once

CREATE OR REPLACE FUNCTION lexflow_ai_output_write_once() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."id" IS DISTINCT FROM OLD."id"
     OR NEW."organizationId" IS DISTINCT FROM OLD."organizationId"
     OR NEW."caseId" IS DISTINCT FROM OLD."caseId"
     OR NEW."kind" IS DISTINCT FROM OLD."kind"
     OR NEW."question" IS DISTINCT FROM OLD."question"
     OR NEW."title" IS DISTINCT FROM OLD."title"
     OR NEW."contentJson"::text IS DISTINCT FROM OLD."contentJson"::text
     OR NEW."provider" IS DISTINCT FROM OLD."provider"
     OR NEW."model" IS DISTINCT FROM OLD."model"
     OR NEW."createdById" IS DISTINCT FROM OLD."createdById"
     OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt" THEN
    RAISE EXCEPTION 'LEXFLOW: the content of a stored AI answer cannot be changed'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD."status" <> 'DRAFT' AND (
       NEW."status" IS DISTINCT FROM OLD."status"
       OR NEW."reviewedAt" IS DISTINCT FROM OLD."reviewedAt"
       OR NEW."reviewNote" IS DISTINCT FROM OLD."reviewNote"
       -- The reviewer may only be cleared (ON DELETE SET NULL of the users FK), never replaced.
       OR (NEW."reviewedById" IS DISTINCT FROM OLD."reviewedById" AND NEW."reviewedById" IS NOT NULL)) THEN
    RAISE EXCEPTION 'LEXFLOW: an AI answer is reviewed once; the decision cannot be changed'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER ai_outputs_write_once
  BEFORE UPDATE ON "ai_outputs"
  FOR EACH ROW EXECUTE FUNCTION lexflow_ai_output_write_once();

-- ----------------------------------------------------------------------------- 4. CHECK constraints

ALTER TABLE "ai_outputs" ADD CONSTRAINT "ai_outputs_reviewed_has_time" CHECK ("status" = 'DRAFT' OR "reviewedAt" IS NOT NULL);
ALTER TABLE "document_extractions"
  ADD CONSTRAINT "document_extractions_attempts_nonneg" CHECK ("attempts" >= 0),
  ADD CONSTRAINT "document_extractions_version_positive" CHECK ("versionNumber" >= 1),
  ADD CONSTRAINT "document_extractions_counts_nonneg" CHECK (
    ("pageCount" IS NULL OR "pageCount" >= 0) AND ("charCount" IS NULL OR "charCount" >= 0)
    AND ("ocrPageCount" IS NULL OR ("ocrPageCount" >= 0 AND ("pageCount" IS NULL OR "ocrPageCount" <= "pageCount"))));
ALTER TABLE "document_chunks"
  ADD CONSTRAINT "document_chunks_version_positive" CHECK ("versionNumber" >= 1),
  ADD CONSTRAINT "document_chunks_page_positive" CHECK ("pageNumber" >= 1),
  ADD CONSTRAINT "document_chunks_index_nonneg" CHECK ("chunkIndex" >= 0),
  ADD CONSTRAINT "document_chunks_chars_nonneg" CHECK ("charCount" >= 0);

-- ----------------------------------------------------------------------------- 5. Grants

-- Explicit, so the tables are usable even where the default privileges were set by another role.
-- Then take away what the application never does: rewrite chunks, delete jobs, delete AI answers.
-- (Cascades from the owner's foreign keys still work.)
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['lexflow_app', 'lexflow_system'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON "document_extractions", "document_chunks", "ai_outputs" TO %I', r);
      EXECUTE format('REVOKE TRUNCATE ON "document_extractions", "document_chunks", "ai_outputs" FROM %I', r);
      EXECUTE format('REVOKE UPDATE ON "document_chunks" FROM %I', r);
      EXECUTE format('REVOKE DELETE ON "document_extractions", "ai_outputs" FROM %I', r);
    END IF;
  END LOOP;
END
$$;
