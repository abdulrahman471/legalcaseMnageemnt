-- Follow-ups from the review of 20261223090200. Additive: one index, one replaced trigger function,
-- one CHECK, fewer privileges. No data is changed.
--
--  1. Index (organizationId, startedAt) for fair claiming: the firm whose last job started longest
--     ago goes first, so one firm's bulk upload does not hold up the others.
--  2. ai_outputs write-once now also covers INSERT: a row is created only as an unreviewed DRAFT, so
--     a decision cannot be written directly. A DRAFT can carry no review fields.
--  3. lexflow_system only claims and closes extraction jobs: it keeps SELECT on the text and answer
--     tables (whole-firm reads), loses INSERT/UPDATE/DELETE there.
--
-- Locking: CREATE INDEX takes SHARE on document_extractions (writes to it wait while it builds; the
-- table is small). The CHECK validates ai_outputs (ACCESS EXCLUSIVE briefly). lock_timeout fails fast.
-- Rollback (forward migration): DROP INDEX "document_extractions_organizationId_startedAt_idx";
--   ALTER TABLE "ai_outputs" DROP CONSTRAINT "ai_outputs_draft_unreviewed"; recreate the trigger as
--   BEFORE UPDATE with the 090200 function body; GRANT the revoked privileges back.
SET lock_timeout = '2s';

-- ----------------------------------------------------------------------------- 1. Fair claiming
CREATE INDEX "document_extractions_organizationId_startedAt_idx" ON "document_extractions"("organizationId", "startedAt");

-- ----------------------------------------------------------------------------- 2. Write-once on INSERT
CREATE OR REPLACE FUNCTION lexflow_ai_output_write_once() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."status" <> 'DRAFT' OR NEW."reviewedById" IS NOT NULL OR NEW."reviewedAt" IS NOT NULL OR NEW."reviewNote" IS NOT NULL THEN
      RAISE EXCEPTION 'LEXFLOW: an AI answer is stored as an unreviewed draft'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;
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
DROP TRIGGER ai_outputs_write_once ON "ai_outputs";
CREATE TRIGGER ai_outputs_write_once
  BEFORE INSERT OR UPDATE ON "ai_outputs"
  FOR EACH ROW EXECUTE FUNCTION lexflow_ai_output_write_once();

ALTER TABLE "ai_outputs" ADD CONSTRAINT "ai_outputs_draft_unreviewed"
  CHECK ("status" <> 'DRAFT' OR ("reviewedById" IS NULL AND "reviewedAt" IS NULL AND "reviewNote" IS NULL));

-- ----------------------------------------------------------------------------- 3. System role
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lexflow_system') THEN
    REVOKE INSERT, UPDATE, DELETE ON "document_chunks", "ai_outputs" FROM lexflow_system;
  END IF;
END
$$;
