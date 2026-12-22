-- Document intelligence (Release 3 slice): text-extraction jobs, page-level text chunks and stored AI
-- outputs with lawyer review. ADDITIVE ONLY: three new tables, three enums and one new unique index on
-- document_versions ("organizationId", "id"), which is implied by the existing primary key, so it cannot
-- fail on existing data. No existing column is changed and no data is rewritten.
--
-- Locking: CREATE UNIQUE INDEX on document_versions takes a SHARE lock (writes to that table wait while
-- it builds; reads continue). The table is small in Release 1; lock_timeout makes the migration fail
-- fast instead of queueing behind a long transaction.
--
-- Rollback (nothing else depends on these objects yet):
--   DROP TABLE "document_chunks", "document_extractions", "ai_outputs";
--   DROP TYPE "ExtractionStatus", "ExtractionMethod", "AiOutputStatus";
--   DROP INDEX "document_versions_organizationId_id_key";
SET lock_timeout = '5s';

-- CreateEnum
CREATE TYPE "ExtractionStatus" AS ENUM ('QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED', 'UNSUPPORTED');

-- CreateEnum
CREATE TYPE "ExtractionMethod" AS ENUM ('PDF_TEXT', 'PDF_OCR', 'DOCX', 'TEXT', 'IMAGE_OCR');

-- CreateEnum
CREATE TYPE "AiOutputStatus" AS ENUM ('DRAFT', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "document_extractions" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "documentId" UUID NOT NULL,
    "versionId" UUID NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "status" "ExtractionStatus" NOT NULL DEFAULT 'QUEUED',
    "method" "ExtractionMethod",
    "pageCount" INTEGER,
    "ocrPageCount" INTEGER,
    "charCount" INTEGER,
    "errorCode" VARCHAR(40),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "queuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "lockedUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "document_extractions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_chunks" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "documentId" UUID NOT NULL,
    "extractionId" UUID NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "pageNumber" INTEGER NOT NULL,
    "pageIsSection" BOOLEAN NOT NULL DEFAULT false,
    "chunkIndex" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "charCount" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_chunks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_outputs" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "caseId" UUID NOT NULL,
    "kind" VARCHAR(30) NOT NULL,
    "status" "AiOutputStatus" NOT NULL DEFAULT 'DRAFT',
    "question" VARCHAR(1000),
    "title" VARCHAR(200) NOT NULL,
    "contentJson" JSONB NOT NULL,
    "provider" VARCHAR(40) NOT NULL,
    "model" VARCHAR(80) NOT NULL,
    "createdById" UUID NOT NULL,
    "reviewedById" UUID,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" VARCHAR(1000),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_outputs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "document_extractions_status_queuedAt_idx" ON "document_extractions"("status", "queuedAt");

-- CreateIndex
CREATE INDEX "document_extractions_organizationId_documentId_idx" ON "document_extractions"("organizationId", "documentId");

-- CreateIndex
CREATE UNIQUE INDEX "document_extractions_organizationId_id_key" ON "document_extractions"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "document_extractions_organizationId_versionId_key" ON "document_extractions"("organizationId", "versionId");

-- CreateIndex
CREATE INDEX "document_chunks_organizationId_documentId_idx" ON "document_chunks"("organizationId", "documentId");

-- CreateIndex
CREATE UNIQUE INDEX "document_chunks_extractionId_pageNumber_chunkIndex_key" ON "document_chunks"("extractionId", "pageNumber", "chunkIndex");

-- CreateIndex
CREATE INDEX "ai_outputs_organizationId_caseId_createdAt_idx" ON "ai_outputs"("organizationId", "caseId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "document_versions_organizationId_id_key" ON "document_versions"("organizationId", "id");

-- AddForeignKey
ALTER TABLE "document_extractions" ADD CONSTRAINT "document_extractions_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_extractions" ADD CONSTRAINT "document_extractions_organizationId_documentId_fkey" FOREIGN KEY ("organizationId", "documentId") REFERENCES "documents"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_extractions" ADD CONSTRAINT "document_extractions_organizationId_versionId_fkey" FOREIGN KEY ("organizationId", "versionId") REFERENCES "document_versions"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_chunks" ADD CONSTRAINT "document_chunks_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_chunks" ADD CONSTRAINT "document_chunks_organizationId_documentId_fkey" FOREIGN KEY ("organizationId", "documentId") REFERENCES "documents"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_chunks" ADD CONSTRAINT "document_chunks_organizationId_extractionId_fkey" FOREIGN KEY ("organizationId", "extractionId") REFERENCES "document_extractions"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_outputs" ADD CONSTRAINT "ai_outputs_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_outputs" ADD CONSTRAINT "ai_outputs_organizationId_caseId_fkey" FOREIGN KEY ("organizationId", "caseId") REFERENCES "cases"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_outputs" ADD CONSTRAINT "ai_outputs_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_outputs" ADD CONSTRAINT "ai_outputs_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- ----------------------------------------------------------------------------- Row-level security
-- Same rule as every tenant-owned table: a row is visible and writable only inside its firm's
-- tenant context (withTenant) or with the restricted bypass (lexflow_system / schema owner only).
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['document_extractions', 'document_chunks', 'ai_outputs'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I
         USING (lexflow_rls_bypass() OR "organizationId" = lexflow_current_tenant())
         WITH CHECK (lexflow_rls_bypass() OR "organizationId" = lexflow_current_tenant())', t);
  END LOOP;
END
$$;

-- Runtime roles get DML through the default privileges set up in earlier migrations. TRUNCATE is
-- never granted to them; make that explicit for the new tables.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lexflow_app') THEN
    REVOKE TRUNCATE ON "document_extractions", "document_chunks", "ai_outputs" FROM lexflow_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lexflow_system') THEN
    REVOKE TRUNCATE ON "document_extractions", "document_chunks", "ai_outputs" FROM lexflow_system;
  END IF;
END
$$;
