-- =============================================================================
-- Follow-up to 20261222180000_restrict_app_identity_access.
--
-- Prisma sends every defaulted column on INSERT (passwordHash, isSuspended, failedLoginCount), so
-- the invitation flow needs INSERT on those columns. Holding the column privilege must not let
-- tenant code create a usable account, so a trigger refuses any user row inserted without the RLS
-- bypass (i.e. by the tenant runtime role) that carries a password hash or any account-state flag.
-- Registration, password set-up and seeds run with the bypass (system / migrator role) and are
-- unaffected. Additive: no rows change.
--
-- Also re-creates the role_permissions policy from 180000 with a fully qualified column reference
-- (an unqualified "roleId" would silently change meaning if roles ever gained such a column).
-- Fails fast instead of queueing behind long transactions: every sign-in reads users.
-- =============================================================================

SET lock_timeout = '5s';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lexflow_app') THEN
    GRANT INSERT ("passwordHash", "isSuspended", "failedLoginCount") ON "users" TO lexflow_app;
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION lexflow_users_tenant_insert_guard() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NOT lexflow_rls_bypass() AND (
       NEW."passwordHash" <> '' OR NEW."isSuspended" OR NEW."failedLoginCount" <> 0
       OR NEW."lockedUntil" IS NOT NULL OR NEW."emailVerifiedAt" IS NOT NULL OR NEW."deletedAt" IS NOT NULL
     ) THEN
    RAISE EXCEPTION 'users: tenant context may only create pending invitation accounts'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS users_tenant_insert_guard ON "users";
CREATE TRIGGER users_tenant_insert_guard BEFORE INSERT ON "users"
  FOR EACH ROW EXECUTE FUNCTION lexflow_users_tenant_insert_guard();

DROP POLICY IF EXISTS tenant_isolation ON "role_permissions";
CREATE POLICY tenant_isolation ON "role_permissions"
  USING (lexflow_rls_bypass() OR EXISTS (SELECT 1 FROM "roles" r WHERE r."id" = "role_permissions"."roleId"))
  WITH CHECK (lexflow_rls_bypass() OR EXISTS (SELECT 1 FROM "roles" r WHERE r."id" = "role_permissions"."roleId"));
