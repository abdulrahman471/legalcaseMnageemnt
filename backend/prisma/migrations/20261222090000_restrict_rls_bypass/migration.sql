-- =============================================================================
-- SEC-GAP-01 / BL-SEC02 — the RLS bypass is no longer available to the runtime role.
--
-- Before: any session could run  SELECT set_config('app.rls_bypass', 'on', true)  and read every
-- tenant's rows. That included the API's runtime role `lexflow_app`, so a SQL-injection bug or a
-- misused helper could lift tenant isolation.
--
-- After: the flag is honoured ONLY for
--   * `lexflow_system` — a separate login used by the API's identity flows (login, refresh,
--     invite acceptance, session checks). Its credentials are distinct from `lexflow_app`.
--   * the role that applies migrations (the schema owner, `lexflow_migrator`), for seeds and
--     test setup. Its name is captured below from current_user at migration time.
-- For every other role, including `lexflow_app`, setting the flag changes nothing: RLS applies.
-- The tenant policies themselves are unchanged; they already call lexflow_rls_bypass().
-- =============================================================================

DO $$
BEGIN
  EXECUTE format(
    $fn$
    CREATE OR REPLACE FUNCTION lexflow_rls_bypass() RETURNS boolean
    LANGUAGE sql STABLE AS $body$
      SELECT current_user IN ('lexflow_system', %L)
         AND COALESCE(current_setting('app.rls_bypass', true), '') = 'on'
    $body$
    $fn$,
    current_user);
END
$$;

COMMENT ON FUNCTION lexflow_rls_bypass() IS
  'True only when app.rls_bypass = on AND the session role is lexflow_system or the schema owner. Never true for lexflow_app.';

-- Grants for the system role mirror the runtime role exactly (DML only, append-only tables
-- insert-only, catalogs read-only, no access to migration bookkeeping).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lexflow_system') THEN
    GRANT USAGE ON SCHEMA public TO lexflow_system;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO lexflow_system;
    IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
      REVOKE ALL ON "_prisma_migrations" FROM lexflow_system;
    END IF;
    REVOKE UPDATE, DELETE, TRUNCATE ON "audit_logs", "document_access_logs", "case_events" FROM lexflow_system;
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON "permissions", "court_types" FROM lexflow_system;
    GRANT EXECUTE ON FUNCTION lexflow_current_tenant(), lexflow_rls_bypass() TO lexflow_system;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO lexflow_system;
  END IF;
END
$$;
