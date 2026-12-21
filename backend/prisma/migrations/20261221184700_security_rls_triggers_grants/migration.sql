-- =============================================================================
-- LEXFLOW — Database-level security controls (hand-written; Prisma does not model these)
--
--  1. CHECK constraints for business invariants.
--  2. Append-only triggers on audit_logs, document_access_logs and case_events.
--  3. Row-Level Security (defense in depth behind mandatory repository scoping):
--       * The API runs every tenant query inside a transaction that first executes
--         SELECT set_config('app.tenant_id', '<org uuid>', true)  -- transaction-scoped (SET LOCAL)
--       * Identity flows that legitimately span organizations (login, registration, invite
--         acceptance, session refresh) run in an explicit "system" transaction that sets
--         app.rls_bypass = 'on'. No other code path sets it.
--       * With neither setting present, tenant tables return ZERO rows and reject writes.
--  4. Least-privilege GRANTs for the runtime role `lexflow_app` (non-superuser, NOBYPASSRLS).
-- =============================================================================

-- ----------------------------------------------------------------------------- 1. CHECK constraints
ALTER TABLE "task_dependencies"
  ADD CONSTRAINT "task_dependencies_not_self" CHECK ("taskId" <> "dependsOnTaskId");

ALTER TABLE "hearings"
  ADD CONSTRAINT "hearings_end_after_start" CHECK ("endAt" > "startAt");

ALTER TABLE "lawyer_profiles"
  ADD CONSTRAINT "lawyer_profiles_enrollment_year_range"
  CHECK ("enrollmentYear" IS NULL OR "enrollmentYear" BETWEEN 1950 AND 2100);

ALTER TABLE "lawyer_profiles"
  ADD CONSTRAINT "lawyer_profiles_max_cases_positive"
  CHECK ("maxActiveCases" IS NULL OR "maxActiveCases" > 0);

ALTER TABLE "document_versions"
  ADD CONSTRAINT "document_versions_size_positive" CHECK ("sizeBytes" > 0);

ALTER TABLE "document_versions"
  ADD CONSTRAINT "document_versions_version_positive" CHECK ("versionNumber" >= 1);

ALTER TABLE "cases"
  ADD CONSTRAINT "cases_closed_requires_outcome"
  CHECK ("status" <> 'CLOSED' OR "outcome" IS NOT NULL);

ALTER TABLE "organizations"
  ADD CONSTRAINT "organizations_next_case_seq_positive" CHECK ("nextCaseSeq" >= 1);

-- ----------------------------------------------------------------------------- 2. Append-only tables
CREATE OR REPLACE FUNCTION lexflow_reject_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'LEXFLOW: % on % is not permitted (append-only table)', TG_OP, TG_TABLE_NAME
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE TRIGGER audit_logs_append_only
  BEFORE UPDATE OR DELETE ON "audit_logs"
  FOR EACH ROW EXECUTE FUNCTION lexflow_reject_mutation();
CREATE TRIGGER audit_logs_no_truncate
  BEFORE TRUNCATE ON "audit_logs"
  FOR EACH STATEMENT EXECUTE FUNCTION lexflow_reject_mutation();

CREATE TRIGGER document_access_logs_append_only
  BEFORE UPDATE OR DELETE ON "document_access_logs"
  FOR EACH ROW EXECUTE FUNCTION lexflow_reject_mutation();
CREATE TRIGGER document_access_logs_no_truncate
  BEFORE TRUNCATE ON "document_access_logs"
  FOR EACH STATEMENT EXECUTE FUNCTION lexflow_reject_mutation();

CREATE TRIGGER case_events_append_only
  BEFORE UPDATE OR DELETE ON "case_events"
  FOR EACH ROW EXECUTE FUNCTION lexflow_reject_mutation();

-- ----------------------------------------------------------------------------- 3. Row-Level Security
CREATE OR REPLACE FUNCTION lexflow_current_tenant() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.tenant_id', true), '')::uuid
$$;

CREATE OR REPLACE FUNCTION lexflow_rls_bypass() RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT COALESCE(current_setting('app.rls_bypass', true), '') = 'on'
$$;

-- Organizations: a tenant sees only itself.
ALTER TABLE "organizations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "organizations" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "organizations"
  USING (lexflow_rls_bypass() OR "id" = lexflow_current_tenant())
  WITH CHECK (lexflow_rls_bypass() OR "id" = lexflow_current_tenant());

-- Strictly tenant-owned tables (organizationId NOT NULL).
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'roles', 'organization_memberships', 'clients', 'client_contacts', 'lawyer_profiles',
    'staff_profiles', 'cases', 'case_parties', 'case_lawyers', 'case_notes', 'case_events',
    'court_case_references', 'hearings', 'hearing_participants', 'documents',
    'document_versions', 'document_access_logs', 'tasks', 'task_dependencies',
    'task_comments', 'notifications', 'audit_logs'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I
         USING (lexflow_rls_bypass() OR "organizationId" = lexflow_current_tenant())
         WITH CHECK (lexflow_rls_bypass() OR "organizationId" = lexflow_current_tenant())', t);
  END LOOP;
END
$$;

-- Court directory: global rows (organizationId IS NULL) are readable by every tenant, but a
-- tenant can only create/modify rows that belong to itself.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['courts', 'court_locations', 'courtrooms'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_read ON %I FOR SELECT
         USING (lexflow_rls_bypass() OR "organizationId" IS NULL OR "organizationId" = lexflow_current_tenant())', t);
    EXECUTE format(
      'CREATE POLICY tenant_write ON %I FOR INSERT
         WITH CHECK (lexflow_rls_bypass() OR "organizationId" = lexflow_current_tenant())', t);
    EXECUTE format(
      'CREATE POLICY tenant_update ON %I FOR UPDATE
         USING (lexflow_rls_bypass() OR "organizationId" = lexflow_current_tenant())
         WITH CHECK (lexflow_rls_bypass() OR "organizationId" = lexflow_current_tenant())', t);
    EXECUTE format(
      'CREATE POLICY tenant_delete ON %I FOR DELETE
         USING (lexflow_rls_bypass() OR "organizationId" = lexflow_current_tenant())', t);
  END LOOP;
END
$$;

-- ----------------------------------------------------------------------------- 4. Runtime role GRANTs
-- Applied only when the runtime role exists (created by infra/postgres/init or your DBA).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lexflow_app') THEN
    GRANT USAGE ON SCHEMA public TO lexflow_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO lexflow_app;
    -- Migration bookkeeping is off-limits to the application.
    -- (absent in Prisma's shadow database, hence the guard)
    IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
      REVOKE ALL ON "_prisma_migrations" FROM lexflow_app;
    END IF;
    -- Append-only tables: no UPDATE/DELETE privilege at all (the triggers are a second layer).
    REVOKE UPDATE, DELETE, TRUNCATE ON "audit_logs", "document_access_logs", "case_events" FROM lexflow_app;
    -- Global catalogs are seeded by migrations/seed (owner role) and read-only to the app.
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON "permissions", "court_types" FROM lexflow_app;
    GRANT EXECUTE ON FUNCTION lexflow_current_tenant(), lexflow_rls_bypass() TO lexflow_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO lexflow_app;
  END IF;
END
$$;
