#!/bin/sh
# LEXFLOW PostgreSQL role & database bootstrap.
#
# Runs automatically on the FIRST start of an empty volume (docker-entrypoint-initdb.d). It is
# idempotent, so it can also be re-applied to an existing volume without touching any data:
#
#   docker exec lexflow-postgres sh /docker-entrypoint-initdb.d/01-roles-and-databases.sh
#
# Role architecture (least privilege):
#   * POSTGRES_USER (lexflow)   ADMIN. Superuser created by the image. Bootstrap/DBA use only;
#                               never used by the API, migrations or seeds.
#   * lexflow_migrator          MIGRATIONS + SEEDS. Owns the `public` schema and every object in
#                               it. NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS. Because every
#                               tenant table has FORCE ROW LEVEL SECURITY, even this owner is
#                               subject to the tenant policies.
#   * lexflow_app               RUNTIME (the API). NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS,
#                               owns nothing, has only the DML GRANTs that the migrations apply.
#                               Setting app.rls_bypass has NO effect for this role.
#   * lexflow_system            IDENTITY FLOWS of the API (login, refresh, invite acceptance,
#                               session checks). Same attributes and DML GRANTs as lexflow_app, but
#                               it is the only runtime login for which app.rls_bypass is honoured
#                               (see migration 20261222090000_restrict_rls_bypass). Separate
#                               credentials mean SQL running as lexflow_app can never lift RLS.
#
# Databases: lexflow_db (development), lexflow_test (automated tests only) and lexflow_shadow
# (Prisma's scratch database for `prisma migrate dev`, owned by the migrator so the migrator does
# not need CREATEDB).
#
# Security notes:
#   * Names and passwords are passed as psql variables and quoted with format(%I / %L); nothing
#     from the environment is spliced into SQL text, so a quote in a password cannot inject SQL.
#   * PUBLIC loses CONNECT/TEMP on the LEXFLOW databases; only the roles above may connect.
#   * The defaults below are for LOCAL DEVELOPMENT ONLY. Set real secrets via .env elsewhere.
set -e

LF_ADMIN="${POSTGRES_USER:-lexflow}"
LF_MAIN_DB="${POSTGRES_DB:-lexflow_db}"
LF_TEST_DB="${POSTGRES_TEST_DB:-lexflow_test}"
LF_SHADOW_DB="${POSTGRES_SHADOW_DB:-lexflow_shadow}"
LF_APP_USER="${APP_DB_USER:-lexflow_app}"
LF_APP_PASSWORD="${APP_DB_PASSWORD:-lexflow_app_dev_password}"
LF_MIGRATOR_USER="${MIGRATOR_DB_USER:-lexflow_migrator}"
LF_MIGRATOR_PASSWORD="${MIGRATOR_DB_PASSWORD:-lexflow_migrator_dev_password}"
# The system role name is fixed: the RLS bypass function refers to it by name.
LF_SYSTEM_USER="lexflow_system"
LF_SYSTEM_PASSWORD="${SYSTEM_DB_PASSWORD:-lexflow_system_dev_password}"

lf_psql() {
  psql -v ON_ERROR_STOP=1 -X -q --username "$LF_ADMIN" \
    -v admin="$LF_ADMIN" -v main_db="$LF_MAIN_DB" -v test_db="$LF_TEST_DB" -v shadow_db="$LF_SHADOW_DB" \
    -v app_user="$LF_APP_USER" -v app_password="$LF_APP_PASSWORD" \
    -v migrator="$LF_MIGRATOR_USER" -v migrator_password="$LF_MIGRATOR_PASSWORD" \
    -v system_user="$LF_SYSTEM_USER" -v system_password="$LF_SYSTEM_PASSWORD" \
    "$@"
}

# ----------------------------------------------------------------------------- 1. Roles & databases
lf_psql --dbname "$LF_MAIN_DB" <<'EOSQL'
SELECT format('CREATE ROLE %I', r) FROM unnest(ARRAY[:'migrator', :'app_user', :'system_user']) AS r
 WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) \gexec

-- (Re)assert attributes every run so a hand-edited role converges back to least privilege.
SELECT format('ALTER ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOREPLICATION INHERIT PASSWORD %L',
              :'migrator', :'migrator_password') \gexec
SELECT format('ALTER ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOREPLICATION INHERIT PASSWORD %L',
              :'app_user', :'app_password') \gexec
SELECT format('ALTER ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOREPLICATION INHERIT PASSWORD %L',
              :'system_user', :'system_password') \gexec

SELECT format('CREATE DATABASE %I OWNER %I', :'test_db', :'admin')
 WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'test_db') \gexec
SELECT format('CREATE DATABASE %I OWNER %I', :'shadow_db', :'migrator')
 WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'shadow_db') \gexec
SELECT format('ALTER DATABASE %I OWNER TO %I', :'shadow_db', :'migrator') \gexec

-- Database-level access: nobody but the LEXFLOW roles may connect.
SELECT format('REVOKE ALL ON DATABASE %I FROM PUBLIC', d),
       format('GRANT CONNECT, CREATE ON DATABASE %I TO %I', d, :'migrator'),
       format('GRANT CONNECT ON DATABASE %I TO %I', d, :'app_user'),
       format('GRANT CONNECT ON DATABASE %I TO %I', d, :'system_user')
  FROM unnest(ARRAY[:'main_db', :'test_db']) AS d \gexec
SELECT format('REVOKE ALL ON DATABASE %I FROM PUBLIC', :'shadow_db') \gexec
EOSQL

# ----------------------------------------------------------------------------- 2. Schema ownership
# The migrator owns `public` and everything in it (tables, sequences, views, functions, enums).
# On an existing volume this hands over objects previously created by the admin role; on a fresh
# volume there is nothing to transfer. ALTER ... OWNER keeps all data and existing GRANTs.
for LF_DB in "$LF_MAIN_DB" "$LF_TEST_DB"; do
  lf_psql --dbname "$LF_DB" <<'EOSQL'
SELECT set_config('lexflow.migrator', :'migrator', false) AS lf_migrator \gset
SELECT format('ALTER SCHEMA public OWNER TO %I', :'migrator') \gexec
REVOKE CREATE ON SCHEMA public FROM PUBLIC;

DO $$
DECLARE
  target text := current_setting('lexflow.migrator');
  r record;
BEGIN
  -- Tables / views / materialized views (column-owned sequences follow their table).
  FOR r IN
    SELECT c.relname, c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm')
       AND pg_get_userbyid(c.relowner) <> target
  LOOP
    EXECUTE format('ALTER %s public.%I OWNER TO %I',
      CASE r.relkind WHEN 'v' THEN 'VIEW' WHEN 'm' THEN 'MATERIALIZED VIEW' ELSE 'TABLE' END, r.relname, target);
  END LOOP;
  -- Stand-alone sequences.
  FOR r IN
    SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind = 'S' AND pg_get_userbyid(c.relowner) <> target
       AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = c.oid AND d.deptype IN ('a', 'i'))
  LOOP
    EXECUTE format('ALTER SEQUENCE public.%I OWNER TO %I', r.relname, target);
  END LOOP;
  -- Functions (RLS helpers, append-only triggers).
  FOR r IN
    SELECT p.proname, pg_get_function_identity_arguments(p.oid) AS args
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND pg_get_userbyid(p.proowner) <> target
  LOOP
    EXECUTE format('ALTER ROUTINE public.%I(%s) OWNER TO %I', r.proname, r.args, target);
  END LOOP;
  -- Enums and domains (table row types follow their table).
  FOR r IN
    SELECT t.typname FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
     WHERE n.nspname = 'public' AND t.typtype IN ('e', 'd') AND pg_get_userbyid(t.typowner) <> target
  LOOP
    EXECUTE format('ALTER TYPE public.%I OWNER TO %I', r.typname, target);
  END LOOP;
END
$$;

-- Tables created by future migrations get the runtime DML grants automatically (each migration
-- still REVOKEs what the app must not have, e.g. UPDATE/DELETE on append-only tables).
SELECT format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO %I',
              :'migrator', :'app_user') \gexec
SELECT format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO %I',
              :'migrator', :'system_user') \gexec
EOSQL
done

echo "LEXFLOW roles ready: admin=$LF_ADMIN migrator=$LF_MIGRATOR_USER app=$LF_APP_USER system=$LF_SYSTEM_USER; databases: $LF_MAIN_DB, $LF_TEST_DB, $LF_SHADOW_DB"
