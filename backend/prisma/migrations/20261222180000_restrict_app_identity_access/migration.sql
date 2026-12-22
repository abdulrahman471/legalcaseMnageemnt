-- =============================================================================
-- Least privilege for the tenant runtime role on identity tables (security review RLS-01, RLS-02).
--
-- Before: lexflow_app (the role behind every tenant request) had SELECT/INSERT/UPDATE/DELETE on
-- users, user_sessions, password_reset_tokens and email_verification_tokens. Those tables have no
-- tenant column and no RLS, so a single SQL-injection or query bug in tenant code could read every
-- password hash, plant a session or reset token for any user in any firm, or change a password.
-- All identity flows already run through withSystem() as lexflow_system, which keeps its grants.
--
-- After:
--   * lexflow_app has NO access to sessions and one-time tokens.
--   * On users it may read only profile columns (never passwordHash, failedLoginCount, lockedUntil)
--     and insert only the columns an invitation needs; it can no longer UPDATE or DELETE users.
--   * passwordHash defaults to '' (the "pending invitation" marker) so invitations do not write it.
--   * role_permissions gets RLS: a role's permissions are visible/changeable only through a role
--     the current tenant can see (roles is itself tenant-isolated).
--
-- Additive and data-preserving: no rows change. Re-runnable grants; the policy is created once.
-- =============================================================================

ALTER TABLE "users" ALTER COLUMN "passwordHash" SET DEFAULT '';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lexflow_app') THEN
    REVOKE ALL ON "user_sessions", "password_reset_tokens", "email_verification_tokens" FROM lexflow_app;
    REVOKE ALL ON "users" FROM lexflow_app;
    GRANT SELECT ("id", "email", "fullName", "phone", "emailVerifiedAt", "isSuspended", "lastLoginAt",
                  "createdAt", "updatedAt", "deletedAt") ON "users" TO lexflow_app;
    GRANT INSERT ("id", "email", "fullName", "createdAt", "updatedAt") ON "users" TO lexflow_app;
  END IF;
END
$$;

ALTER TABLE "role_permissions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "role_permissions" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "role_permissions"
  USING (lexflow_rls_bypass() OR EXISTS (SELECT 1 FROM "roles" r WHERE r."id" = "roleId"))
  WITH CHECK (lexflow_rls_bypass() OR EXISTS (SELECT 1 FROM "roles" r WHERE r."id" = "roleId"));
