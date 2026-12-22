import type { PrismaClient } from '@prisma/client';
import { decryptPii, encryptPii, needsReencryption } from './pii';

/**
 * SEC-GAP-03 backfill core, shared by `scripts/backfill-pii.ts` and the tests.
 *
 * - Moves legacy plaintext `clients.pan` values into `panCiphertext` + `panLast4`.
 * - Re-encrypts ciphertexts written with a retired key (rotation backlog).
 *
 * Safety properties:
 * - Every new ciphertext is decrypted and compared with the original before anything is written,
 *   so plaintext is never cleared unless the current key can read the replacement.
 * - Updates are conditional on the row still holding the value that was read. A row changed by
 *   the application meanwhile (for example a user editing the PAN) is skipped and counted, never
 *   overwritten with stale data.
 * - Work is done in batches, each in its own short transaction. A crash or timeout loses nothing:
 *   finished rows no longer match the selection, so a re-run continues where it stopped.
 * - Unreadable ciphertexts (unknown key, tampering) are counted and left untouched.
 * - Only counts are returned; no PAN value is ever printed or logged.
 */
/**
 * The bypass flag only works for the roles named in lexflow_rls_bypass() (system and the migrating
 * owner). Under any other role FORCE RLS silently returns zero rows, and a backfill would report
 * "scanned 0" and exit successfully while plaintext stays in place. Refuse instead.
 */
async function assertBypassEffective(tx: { $queryRaw: <T>(q: TemplateStringsArray, ...v: unknown[]) => Promise<T> }): Promise<void> {
  const [row] = await tx.$queryRaw<{ ok: boolean; role: string }[]>`SELECT lexflow_rls_bypass() AS ok, current_user::text AS role`;
  if (!row?.ok) {
    throw new Error(
      `PII backfill refused: the database role "${row?.role ?? 'unknown'}" cannot bypass row-level security, so it would see no clients. ` +
        'Run it with DIRECT_DATABASE_URL set to the migration owner (lexflow_migrator) or the system role.',
    );
  }
}

export interface PiiBackfillOptions {
  apply: boolean;
  /** Limit to one firm (operational roll-out or tests). */
  organizationId?: string;
  batchSize?: number;
  /** Test seam: runs after a batch is prepared and before it is written. */
  beforeWrite?: () => Promise<void>;
}

export interface PiiBackfillResult {
  scanned: number;
  encrypted: number;
  rotated: number;
  skippedChanged: number;
  unreadable: number;
}

type Row = { id: string; organizationId: string; pan: string | null; panCiphertext: string | null };

export async function runPiiBackfill(owner: PrismaClient, opts: PiiBackfillOptions): Promise<PiiBackfillResult> {
  const batchSize = Math.min(Math.max(opts.batchSize ?? 200, 1), 1000);
  const result: PiiBackfillResult = { scanned: 0, encrypted: 0, rotated: 0, skippedChanged: 0, unreadable: 0 };
  let cursor: string | undefined;

  for (;;) {
    const rows: Row[] = await owner.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.rls_bypass', 'on', true)`;
      await assertBypassEffective(tx);
      return tx.client.findMany({
        where: {
          ...(opts.organizationId ? { organizationId: opts.organizationId } : {}),
          OR: [{ pan: { not: null } }, { panCiphertext: { not: null } }],
        },
        select: { id: true, organizationId: true, pan: true, panCiphertext: true },
        orderBy: { id: 'asc' },
        take: batchSize,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
    });
    if (!rows.length) break;
    cursor = rows[rows.length - 1]!.id;
    result.scanned += rows.length;

    // Prepare outside the write transaction; every replacement is verified before use.
    const writes: { row: Row; data: { pan?: null; panCiphertext: string; panLast4?: string | null }; kind: 'encrypt' | 'rotate' }[] = [];
    for (const row of rows) {
      const binding = { organizationId: row.organizationId, recordId: row.id };
      if (row.pan !== null && row.panCiphertext === null) {
        const ciphertext = encryptPii(row.pan, binding);
        if (decryptPii(ciphertext, binding) !== row.pan) throw new Error(`PII backfill: verification failed for client ${row.id}`);
        writes.push({
          row,
          kind: 'encrypt',
          data: { pan: null, panCiphertext: ciphertext, panLast4: row.pan.length >= 4 ? row.pan.slice(-4) : null },
        });
      } else if (row.panCiphertext !== null && needsReencryption(row.panCiphertext)) {
        let plain: string;
        try {
          plain = decryptPii(row.panCiphertext, binding);
        } catch {
          result.unreadable++;
          continue;
        }
        const ciphertext = encryptPii(plain, binding);
        if (decryptPii(ciphertext, binding) !== plain) throw new Error(`PII backfill: verification failed for client ${row.id}`);
        writes.push({ row, kind: 'rotate', data: { panCiphertext: ciphertext } });
      }
    }

    for (const w of writes) {
      if (w.kind === 'encrypt') result.encrypted++;
      else result.rotated++;
    }
    if (!opts.apply || !writes.length) continue;
    if (opts.beforeWrite) await opts.beforeWrite();

    await owner.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.rls_bypass', 'on', true)`;
        await assertBypassEffective(tx);
        for (const w of writes) {
          // Conditional: only if the row still holds exactly what was read.
          const { count } = await tx.client.updateMany({
            where:
              w.kind === 'encrypt'
                ? { id: w.row.id, pan: w.row.pan, panCiphertext: null }
                : { id: w.row.id, panCiphertext: w.row.panCiphertext },
            data: w.data,
          });
          if (count === 0) {
            result.skippedChanged++;
            if (w.kind === 'encrypt') result.encrypted--;
            else result.rotated--;
          }
        }
      },
      { timeout: 60_000 },
    );
  }
  return result;
}
