#!/bin/sh
# LEXFLOW PostgreSQL bootstrap (runs once, on first container start with an empty volume).
#
# Creates:
#   * lexflow_app  — the NON-superuser role the API connects as. Superusers and table owners
#                    bypass Row-Level Security, so the runtime role must be neither.
#   * lexflow_test — a separate database used by the automated test suites.
#
# Table-level GRANTs for lexflow_app are applied by the Prisma migrations themselves, so they
# stay in sync with the schema.
set -e

APP_DB_USER="${APP_DB_USER:-lexflow_app}"
APP_DB_PASSWORD="${APP_DB_PASSWORD:-lexflow_app_dev_password}"
TEST_DB="${POSTGRES_TEST_DB:-lexflow_test}"

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
	DO \$\$
	BEGIN
	  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${APP_DB_USER}') THEN
	    CREATE ROLE ${APP_DB_USER} LOGIN PASSWORD '${APP_DB_PASSWORD}'
	      NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
	  END IF;
	END
	\$\$;
	CREATE DATABASE ${TEST_DB} OWNER ${POSTGRES_USER};
	GRANT CONNECT ON DATABASE ${POSTGRES_DB} TO ${APP_DB_USER};
	GRANT CONNECT ON DATABASE ${TEST_DB} TO ${APP_DB_USER};
EOSQL
