-- Obligations register (roadmap 53/54/55/57/60): court directions, registry objections, service of
-- process, certified copies and filings as dated duties with an owner, evidence and a resolution.
--
-- Additive only: two enums, one new table, indexes, composite tenant FKs, RLS, CHECKs, grants.
-- No existing row is read or changed. Locking: the FKs take SHARE ROW EXCLUSIVE briefly on
-- organizations, cases, hearings, documents and users (writes there wait while the empty table is
-- validated, which is instant). lock_timeout makes it fail fast instead of queueing.
-- Rollback (forward migration): DROP TABLE "obligations"; DROP TYPE "ObligationStatus";
--   DROP TYPE "ObligationKind";
SET lock_timeout = '2s';

-- CreateEnum
CREATE TYPE "ObligationKind" AS ENUM ('COURT_DIRECTION', 'REGISTRY_OBJECTION', 'SERVICE_OF_PROCESS', 'CERTIFIED_COPY', 'FILING', 'OTHER');

-- CreateEnum
CREATE TYPE "ObligationStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'COMPLIED', 'WAIVED');

-- CreateTable
CREATE TABLE "obligations" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "caseId" UUID NOT NULL,
    "hearingId" UUID,
    "kind" "ObligationKind" NOT NULL,
    "title" VARCHAR(300) NOT NULL,
    "details" VARCHAR(4000),
    "reference" VARCHAR(100),
    "directedOn" DATE,
    "dueDate" DATE,
    "ownerId" UUID,
    "status" "ObligationStatus" NOT NULL DEFAULT 'OPEN',
    "resolutionNote" VARCHAR(2000),
    "evidenceDocumentId" UUID,
    "resolvedAt" TIMESTAMP(3),
    "resolvedById" UUID,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "obligations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "obligations_organizationId_status_dueDate_idx" ON "obligations"("organizationId", "status", "dueDate");

-- CreateIndex
CREATE INDEX "obligations_organizationId_caseId_idx" ON "obligations"("organizationId", "caseId");

-- CreateIndex
CREATE INDEX "obligations_organizationId_ownerId_idx" ON "obligations"("organizationId", "ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "obligations_organizationId_id_key" ON "obligations"("organizationId", "id");

-- AddForeignKey
ALTER TABLE "obligations" ADD CONSTRAINT "obligations_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "obligations" ADD CONSTRAINT "obligations_organizationId_caseId_fkey" FOREIGN KEY ("organizationId", "caseId") REFERENCES "cases"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "obligations" ADD CONSTRAINT "obligations_organizationId_hearingId_fkey" FOREIGN KEY ("organizationId", "hearingId") REFERENCES "hearings"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "obligations" ADD CONSTRAINT "obligations_organizationId_evidenceDocumentId_fkey" FOREIGN KEY ("organizationId", "evidenceDocumentId") REFERENCES "documents"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "obligations" ADD CONSTRAINT "obligations_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "obligations" ADD CONSTRAINT "obligations_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "obligations" ADD CONSTRAINT "obligations_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ----------------------------------------------------------------------------- Integrity
-- A resolved obligation records when and by whom, and why; an open one carries no resolution.
ALTER TABLE "obligations" ADD CONSTRAINT "obligations_resolution_consistent" CHECK (
  ("status" IN ('COMPLIED', 'WAIVED')) = ("resolvedAt" IS NOT NULL AND "resolvedById" IS NOT NULL)
);
ALTER TABLE "obligations" ADD CONSTRAINT "obligations_waiver_has_reason" CHECK (
  "status" <> 'WAIVED' OR length(btrim(coalesce("resolutionNote", ''))) > 0
);
ALTER TABLE "obligations" ADD CONSTRAINT "obligations_title_not_blank" CHECK (length(btrim("title")) > 0);

-- ----------------------------------------------------------------------------- Row-level security
ALTER TABLE "obligations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "obligations" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "obligations"
  USING (lexflow_rls_bypass() OR "organizationId" = lexflow_current_tenant())
  WITH CHECK (lexflow_rls_bypass() OR "organizationId" = lexflow_current_tenant());

-- ----------------------------------------------------------------------------- Grants
-- Runtime roles get DML through default privileges. An obligation is never deleted (it is waived,
-- with a reason, so the register stays a record of what the court asked for): no DELETE, no TRUNCATE.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lexflow_app') THEN
    REVOKE DELETE, TRUNCATE ON "obligations" FROM lexflow_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lexflow_system') THEN
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON "obligations" FROM lexflow_system;
  END IF;
END
$$;
