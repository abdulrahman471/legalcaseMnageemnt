/**
 * SEC-GAP-03 backfill: moves legacy plaintext client PAN values into encrypted storage and
 * re-encrypts values written with a retired key (key rotation).
 *
 *   pnpm --filter @lexflow/backend pii:backfill                          # dry run: counts only
 *   pnpm --filter @lexflow/backend pii:backfill --apply --key-id=<id>    # encrypt / re-key
 *   ... --org=<organizationId>                                          # limit to one firm
 *
 * Before --apply: take a database backup, and run the dry run with the SAME environment the API
 * uses. --key-id must equal PII_ENCRYPTION_KEY_ID, so a value is never encrypted with a key the
 * API does not have. Every value is verified by decrypting it before plaintext is cleared; rows
 * changed meanwhile are skipped; the run is batched and can be re-run safely.
 *
 * Runs as the schema owner (DIRECT_DATABASE_URL) with the transaction-local RLS bypass, like the
 * seed. Prints counts only, never a PAN value or key material.
 */
import { PrismaClient } from '@prisma/client';
import { config } from '../src/config/env';
import { runPiiBackfill } from '../src/shared/security/pii-backfill';

const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];

async function main() {
  const apply = process.argv.includes('--apply');
  const keyId = arg('key-id');
  const organizationId = arg('org');
  if (apply && keyId !== config.PII_ENCRYPTION_KEY_ID) {
    throw new Error(
      `Refusing to apply: pass --key-id=${config.PII_ENCRYPTION_KEY_ID} to confirm the key this run will encrypt with ` +
        '(it must be the key the API is configured with).',
    );
  }
  const ownerUrl = process.env.DIRECT_DATABASE_URL;
  if (!ownerUrl) throw new Error('DIRECT_DATABASE_URL (schema owner) is required');
  const owner = new PrismaClient({ datasourceUrl: ownerUrl });
  try {
    console.log(`PII backfill using key id "${config.PII_ENCRYPTION_KEY_ID}"${organizationId ? ` for organization ${organizationId}` : ''}${apply ? '' : ' (dry run)'}`);
    const r = await runPiiBackfill(owner, { apply, organizationId });
    const verb = apply ? 'updated' : 'would update (dry run; pass --apply --key-id=…)';
    console.log(
      `PII backfill: scanned ${r.scanned}; plaintext→ciphertext ${verb}: ${r.encrypted}; re-keyed ${verb}: ${r.rotated}; ` +
        `skipped (changed during run): ${r.skippedChanged}; unreadable (left untouched): ${r.unreadable}`,
    );
    if (r.unreadable > 0) process.exitCode = 2;
  } finally {
    await owner.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
