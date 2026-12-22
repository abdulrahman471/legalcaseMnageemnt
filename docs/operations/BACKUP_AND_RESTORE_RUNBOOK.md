# LEXFLOW — Backup and Restore Runbook

> **Status:** Release 1, local/Docker environment. Created 2026-12-22 (BL-OPS-01).
> **Scope:** the PostgreSQL database and the private document vault. A hosted production setup (managed PostgreSQL, object storage, point-in-time recovery) is BL-R4-06 and will extend this runbook. It does not replace it.
> **Rule:** a backup only counts once it has been restored and verified. Record every drill in §5.

---

## 1. What has to be backed up

| Asset | Where (Release 1) | Contains | Backed up by |
|---|---|---|---|
| Database | PostgreSQL 17, container `lexflow-postgres`, databases `lexflow_db` (dev) / production DB | All tenant data, audit log, document metadata and SHA-256 checksums, encrypted PAN | `pg_dump -Fc` (§3) |
| Document files | `STORAGE_LOCAL_DIR` (default `backend/uploads/`) | The uploaded files themselves. **Not inside the database dump.** | File-level copy of the directory, taken right after the database dump |
| PII encryption key(s) | `PII_ENCRYPTION_KEY` (+ `PII_ENCRYPTION_PREVIOUS_KEYS`) in the secrets store | The key that decrypts client PAN | Secrets manager. **Never in the same place as the database backup.** |
| Role passwords and JWT secrets | Environment / secrets store | Login credentials for `lexflow_app`, `lexflow_system`, `lexflow_migrator` | Secrets manager |

**Why the key is stored separately:** a stolen database backup must not expose client PAN. If the key is lost, encrypted PAN values cannot be recovered. Everything else still restores, and PAN must be re-collected from clients.

## 2. Targets (proposed, to be confirmed by the product owner)

| | Target | Basis |
|---|---|---|
| RPO (data loss tolerated) | ≤ 24 h for Release 1 pilots; ≤ 15 min once hosted with WAL archiving / PITR | Daily dump now; PITR is BL-R4-06 |
| RTO (time to restore) | ≤ 1 h | Drill below: 17 s for the scratch data set; scales with data size |
| Retention | 7 daily, 4 weekly, 12 monthly | Legal records are long-lived; adjust to the firm's retention policy |

## 3. Taking a backup

```bash
# Database (custom format, compressed). Run as the admin role inside the container.
docker exec lexflow-postgres pg_dump -U lexflow -d lexflow_db -Fc -f /tmp/lexflow_db.dump
docker cp lexflow-postgres:/tmp/lexflow_db.dump ./backups/lexflow_db-$(date +%F).dump
docker exec lexflow-postgres rm -f /tmp/lexflow_db.dump

# Document vault, immediately afterwards so files and metadata match.
tar -czf ./backups/uploads-$(date +%F).tgz -C backend uploads

# Record checksums next to the artefacts.
sha256sum ./backups/*-$(date +%F).* > ./backups/SHA256SUMS-$(date +%F)
```

Store backups encrypted at rest, off the database host, with restricted access. Backups contain client personal data, so the DPDP Act duties apply to them exactly as to the live database.

## 4. Restoring

### 4.1 Drill (non-destructive, run regularly)

```bash
scripts/db-restore-drill.sh <source_db> [uploads_dir]     # e.g. scripts/db-restore-drill.sh lexflow_db backend/uploads
```

The script never modifies the source database. In order, it:

1. Dumps the source database.
2. Restores the dump into a **new** database `<source>_restore_drill`. It refuses to run if that database already exists.
3. Compares every table's row count **and** a content fingerprint (an md5 over all rows) between source and copy.
4. Checks that the security controls survived the restore:
   - FORCE RLS tables;
   - append-only triggers;
   - migration history;
   - role grants;
   - the runtime role still sees **zero** rows without a tenant.
5. Checks that every document version's file exists in the vault and matches its recorded SHA-256.
6. Drops the drill database and the dump. Set `KEEP=1` to keep them for inspection.

It prints counts, checksums and timings only, never row contents. Exit code 0 means the drill passed.

### 4.2 Real recovery (destructive to the target — needs explicit approval)

1. Stop the API so nothing writes during the restore.
2. Make sure the roles exist: `docker exec lexflow-postgres sh /docker-entrypoint-initdb.d/01-roles-and-databases.sh`. It is idempotent.
3. Restore into a **new** database name first, for example `lexflow_db_restored`, and run the verification queries from the drill script against it.
4. Point `DATABASE_URL`, `SYSTEM_DATABASE_URL` and `DIRECT_DATABASE_URL` at the restored database. Do not drop the old one until the firm has confirmed the data.
5. Restore the document vault from the matching `uploads-*.tgz`, then re-run the drill's file check.
6. Start the API. Confirm `GET /api/v1/health` succeeds and a known user can sign in.
7. Record the incident and the recovery in the audit trail of the operations log (outside the application).

## 5. Drill record

| Date (UTC) | Source | Dump size / SHA-256 | Tables / rows | Controls (forced RLS · append-only triggers · migrations · grants) | Files checked | Duration | Result | By |
|---|---|---|---|---|---|---|---|---|
| 2026-12-22 08:49 | `lexflow_preview` (synthetic scratch DB) | 231,829 B / `67a0a834…7cb2e0c5f` | 34 / 1,110, counts **and** content fingerprints identical | 26 · 5 · 4 · 240, identical to source | 5 versions, 0 missing, 0 checksum mismatches | 17 s | **PASS** | Claude Code (scripted), on the developer workstation |

**Not yet drilled:**
- The development database `lexflow_db`.
- A restore onto a different host.
- Recovery from an off-host copy.
- Key-loss handling.

These are needed before any pilot with real client data. See [SECURITY_AND_PRIVACY_REQUIREMENTS.md](../security/SECURITY_AND_PRIVACY_REQUIREMENTS.md) §7.
