#!/usr/bin/env bash
# LEXFLOW backup & restore drill (BL-OPS-01). Read-only on the source database.
#
#   scripts/db-restore-drill.sh <source_db> [uploads_dir]
#
#   1. pg_dump (custom format) of <source_db>, run inside the lexflow-postgres container as the admin.
#   2. Restores it into a NEW throw-away database <source_db>_restore_drill (refuses if it exists).
#   3. Verifies the copy: per-table row counts AND a content fingerprint (md5 over every row),
#      migration history, FORCE RLS on every tenant table, append-only triggers, role GRANTs, and
#      that the runtime role still sees zero rows without a tenant context.
#   4. Verifies document storage: every stored file exists and matches its recorded SHA-256.
#   5. Drops the drill database and deletes the dump (set KEEP=1 to keep both for inspection).
#
# Prints counts, checksums and timings only — never row contents. Exit code 0 = drill passed.
set -euo pipefail

SRC="${1:?usage: scripts/db-restore-drill.sh <source_db> [uploads_dir]}"
UPLOADS="${2:-backend/uploads}"
DST="${SRC}_restore_drill"
CONTAINER="${PG_CONTAINER:-lexflow-postgres}"
ADMIN="${POSTGRES_USER:-lexflow}"
DUMP="/tmp/${SRC}.drill.dump"
export MSYS_NO_PATHCONV=1 # Git Bash on Windows: do not rewrite /tmp paths passed to docker

case "$SRC" in *[!a-z0-9_]*) echo "invalid database name: $SRC" >&2; exit 2 ;; esac
psql_in() { docker exec -i "$CONTAINER" psql -U "$ADMIN" -v ON_ERROR_STOP=1 -X -q -At "$@"; }

if [ "$(psql_in -d postgres -c "SELECT count(*) FROM pg_database WHERE datname = '$DST'")" != 0 ]; then
  echo "refusing: $DST already exists (drop it yourself after checking it)" >&2; exit 2
fi

cleanup() {
  if [ "${KEEP:-0}" != 1 ]; then
    psql_in -d postgres -c "DROP DATABASE IF EXISTS $DST" >/dev/null 2>&1 || true
    docker exec "$CONTAINER" rm -f "$DUMP" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

started=$(date -u +%Y-%m-%dT%H:%M:%SZ); t0=$(date +%s)
echo "== LEXFLOW restore drill  source=$SRC  target=$DST  started=$started"

# 1. Backup
docker exec "$CONTAINER" pg_dump -U "$ADMIN" -d "$SRC" -Fc -f "$DUMP"
size=$(docker exec "$CONTAINER" stat -c %s "$DUMP")
sum=$(docker exec "$CONTAINER" sha256sum "$DUMP" | cut -d' ' -f1)
t1=$(date +%s); echo "backup:   ${size} bytes  sha256=${sum}  ($((t1 - t0))s)"

# 2. Restore (ownership and GRANTs preserved: the roles are cluster-wide)
psql_in -d postgres -c "CREATE DATABASE $DST OWNER $ADMIN" -c "REVOKE ALL ON DATABASE $DST FROM PUBLIC" \
  -c "GRANT CONNECT, CREATE ON DATABASE $DST TO lexflow_migrator" -c "GRANT CONNECT ON DATABASE $DST TO lexflow_app, lexflow_system"
docker exec "$CONTAINER" pg_restore -U "$ADMIN" -d "$DST" --exit-on-error "$DUMP"
t2=$(date +%s); echo "restore:  ok  ($((t2 - t1))s)"

# 3. Verify the copy
FINGERPRINT_SQL="
SELECT t.table_name,
       (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM public.%I', t.table_name), false, true, '')))[1]::text,
       (xpath('/row/h/text()', query_to_xml(format(
          'SELECT coalesce(md5(string_agg(md5(x::text), '''' ORDER BY md5(x::text))), ''empty'') AS h FROM public.%I x', t.table_name), false, true, '')))[1]::text
  FROM information_schema.tables t
 WHERE t.table_schema = 'public' AND t.table_type = 'BASE TABLE'
 ORDER BY 1"
src_fp=$(psql_in -d "$SRC" -c "$FINGERPRINT_SQL")
dst_fp=$(psql_in -d "$DST" -c "$FINGERPRINT_SQL")
tables=$(printf '%s\n' "$src_fp" | wc -l | tr -d ' ')
rows=$(printf '%s\n' "$src_fp" | awk -F'|' '{s += $2} END {print s}')
if [ "$src_fp" != "$dst_fp" ]; then
  echo "FAIL: table contents differ" >&2
  diff <(printf '%s\n' "$src_fp") <(printf '%s\n' "$dst_fp") >&2 || true
  exit 1
fi
echo "data:     $tables tables, $rows rows — counts and content fingerprints identical"

CONTROLS_SQL="
SELECT (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relrowsecurity AND c.relforcerowsecurity)                  AS forced_rls,
       (SELECT count(*) FROM pg_trigger WHERE tgname LIKE '%append_only' OR tgname LIKE '%no_truncate') AS append_only_triggers,
       (SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL)                       AS migrations,
       (SELECT count(*) FROM information_schema.role_table_grants WHERE grantee IN ('lexflow_app', 'lexflow_system')) AS grants"
src_ctl=$(psql_in -d "$SRC" -c "$CONTROLS_SQL"); dst_ctl=$(psql_in -d "$DST" -c "$CONTROLS_SQL")
[ "$src_ctl" = "$dst_ctl" ] || { echo "FAIL: security controls differ: source=$src_ctl restored=$dst_ctl" >&2; exit 1; }
echo "controls: forced_rls|append_only_triggers|migrations|grants = $dst_ctl (same as source)"

leak=$(docker exec -i -e PGPASSWORD="${APP_DB_PASSWORD:-lexflow_app_dev_password}" "$CONTAINER" \
  psql -h 127.0.0.1 -U lexflow_app -d "$DST" -X -q -At -c "SELECT count(*) FROM clients")
[ "$leak" = 0 ] || { echo "FAIL: runtime role sees $leak client rows without a tenant in the restored copy" >&2; exit 1; }
echo "rls:      runtime role sees 0 client rows without a tenant in the restored copy"

# 4. Document storage integrity (the database backup does not contain the files themselves)
missing=0; mismatched=0; checked=0
while IFS='|' read -r key expected; do
  [ -n "$key" ] || continue
  checked=$((checked + 1))
  if [ ! -f "$UPLOADS/$key" ]; then missing=$((missing + 1)); continue; fi
  actual=$(sha256sum "$UPLOADS/$key" | cut -d' ' -f1)
  [ "$actual" = "$expected" ] || mismatched=$((mismatched + 1))
done < <(psql_in -d "$DST" -c 'SELECT "storageKey", "sha256Checksum" FROM document_versions')
echo "files:    $checked document versions checked in $UPLOADS — missing=$missing, checksum mismatches=$mismatched"
[ "$missing" = 0 ] && [ "$mismatched" = 0 ] || { echo "FAIL: document storage is incomplete" >&2; exit 1; }

t3=$(date +%s)
echo "== PASS  total $((t3 - t0))s  (RTO for this data size; the drill database is $([ "${KEEP:-0}" = 1 ] && echo kept || echo dropped))"
