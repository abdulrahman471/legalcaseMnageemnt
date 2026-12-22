-- Case relationships (graph): a recorded link between two matters of the same firm — appeal of,
-- revision of, connected, transferred from, interim application in, remanded from, same parties.
--
-- Additive only: one enum, one new table, indexes, composite tenant FKs, CHECKs, RLS and grants.
-- No existing row is read or changed. Locking: the FKs take SHARE ROW EXCLUSIVE briefly on
-- organizations, cases and users while the empty table is validated (instant). lock_timeout makes
-- it fail fast instead of queueing.
--
-- Rules the database enforces (the API enforces them too):
--   * both matters belong to the link's firm (composite FKs to cases(organizationId, id));
--   * a matter is never linked to itself; one link per (from, to, kind);
--   * a link is added or removed, never edited (no UPDATE grant).
-- Rollback (forward migration): DROP TABLE "case_links"; DROP TYPE "CaseLinkKind";
SET lock_timeout = '2s';

-- CreateEnum
CREATE TYPE "CaseLinkKind" AS ENUM ('APPEAL_OF', 'REVISION_OF', 'CONNECTED', 'TRANSFERRED_FROM', 'INTERIM_APPLICATION_IN', 'REMANDED_FROM', 'SAME_PARTIES', 'OTHER');

-- CreateTable
CREATE TABLE "case_links" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "fromCaseId" UUID NOT NULL,
    "toCaseId" UUID NOT NULL,
    "kind" "CaseLinkKind" NOT NULL,
    "note" VARCHAR(500),
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "case_links_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "case_links_organizationId_toCaseId_idx" ON "case_links"("organizationId", "toCaseId");

-- CreateIndex
CREATE UNIQUE INDEX "case_links_organizationId_id_key" ON "case_links"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "case_links_organizationId_fromCaseId_toCaseId_kind_key" ON "case_links"("organizationId", "fromCaseId", "toCaseId", "kind");

-- AddForeignKey
ALTER TABLE "case_links" ADD CONSTRAINT "case_links_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_links" ADD CONSTRAINT "case_links_organizationId_fromCaseId_fkey" FOREIGN KEY ("organizationId", "fromCaseId") REFERENCES "cases"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_links" ADD CONSTRAINT "case_links_organizationId_toCaseId_fkey" FOREIGN KEY ("organizationId", "toCaseId") REFERENCES "cases"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_links" ADD CONSTRAINT "case_links_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ----------------------------------------------------------------------------- CHECKs
ALTER TABLE "case_links" ADD CONSTRAINT "case_links_not_self" CHECK ("fromCaseId" <> "toCaseId");
ALTER TABLE "case_links" ADD CONSTRAINT "case_links_note_not_blank" CHECK ("note" IS NULL OR length(btrim("note")) > 0);

-- ----------------------------------------------------------------------------- Row-level security
ALTER TABLE "case_links" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "case_links" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "case_links"
  USING (lexflow_rls_bypass() OR "organizationId" = lexflow_current_tenant())
  WITH CHECK (lexflow_rls_bypass() OR "organizationId" = lexflow_current_tenant());

-- ----------------------------------------------------------------------------- Grants
-- Explicit, no UPDATE and no TRUNCATE: a link is added or removed. No cross-tenant job reads links,
-- so the system login gets nothing here (least privilege).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lexflow_app') THEN
    REVOKE ALL ON "case_links" FROM lexflow_app;
    GRANT SELECT, INSERT, DELETE ON "case_links" TO lexflow_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lexflow_system') THEN
    REVOKE ALL ON "case_links" FROM lexflow_system;
  END IF;
END
$$;
