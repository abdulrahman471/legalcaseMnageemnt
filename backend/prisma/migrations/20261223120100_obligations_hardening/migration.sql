-- Follow-ups from the review of 20261223120000_obligations. Additive or tightening only; no row is
-- changed. The table is new, so validating the CHECKs and building the index is instant.
--
--  1. Index (organizationId, dueDate) replaces (organizationId, status, dueDate): status is an enum,
--     enum comparison is not leakproof, so under FORCE RLS the status column could never be used.
--  2. Explicit grants, so the table works even where default privileges were set by another role.
--  3. Two rules the service enforces are now also database CHECKs: a due date is not before the
--     order date, and "complied" records a note or a proof document.
--
-- Locking: ACCESS EXCLUSIVE on "obligations" only, briefly. lock_timeout fails fast.
-- Rollback (forward migration): CREATE INDEX "obligations_organizationId_status_dueDate_idx" ON
--   "obligations"("organizationId", "status", "dueDate"); DROP INDEX "obligations_organizationId_dueDate_idx";
--   ALTER TABLE "obligations" DROP CONSTRAINT "obligations_due_after_order",
--   DROP CONSTRAINT "obligations_compliance_recorded".
SET lock_timeout = '2s';

-- ----------------------------------------------------------------------------- 1. Index
DROP INDEX "obligations_organizationId_status_dueDate_idx";
CREATE INDEX "obligations_organizationId_dueDate_idx" ON "obligations"("organizationId", "dueDate");

-- ----------------------------------------------------------------------------- 2. Grants
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lexflow_app') THEN
    GRANT SELECT, INSERT, UPDATE ON "obligations" TO lexflow_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lexflow_system') THEN
    GRANT SELECT ON "obligations" TO lexflow_system;
  END IF;
END
$$;

-- ----------------------------------------------------------------------------- 3. Integrity
ALTER TABLE "obligations" ADD CONSTRAINT "obligations_due_after_order" CHECK (
  "dueDate" IS NULL OR "directedOn" IS NULL OR "dueDate" >= "directedOn"
);
ALTER TABLE "obligations" ADD CONSTRAINT "obligations_compliance_recorded" CHECK (
  "status" <> 'COMPLIED' OR length(btrim(coalesce("resolutionNote", ''))) > 0 OR "evidenceDocumentId" IS NOT NULL
);
