/**
 * RBAC-09: aligns every firm's SYSTEM roles with the definitions in packages/shared/src/permissions.ts
 * after a release changes them. Custom roles are never touched.
 *
 *   pnpm --filter @lexflow/backend roles:sync              # dry run: lists what would change
 *   pnpm --filter @lexflow/backend roles:sync --apply      # applies and audits (role.system_sync)
 *   ... --org=<organizationId>                             # limit to one firm
 *
 * Runs as the schema owner (DIRECT_DATABASE_URL) with the transaction-local RLS bypass, one
 * transaction per firm, so a failure leaves other firms consistent. Safe to re-run.
 */
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { rolesService } from '../src/modules/roles/roles.service';
import type { Db } from '../src/shared/db/prisma';

const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];

async function main() {
  const apply = process.argv.includes('--apply');
  const only = arg('org');
  const ownerUrl = process.env.DIRECT_DATABASE_URL;
  if (!ownerUrl) throw new Error('DIRECT_DATABASE_URL (schema owner) is required');
  const owner = new PrismaClient({ datasourceUrl: ownerUrl });
  const meta = { requestId: randomUUID(), ip: null, userAgent: 'roles:sync script' };
  try {
    // Organizations are under forced RLS too, so the list is read with the same bypass.
    const orgs = await owner.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.rls_bypass', 'on', true)`;
      return tx.organization.findMany({ where: only ? { id: only } : {}, select: { id: true, name: true }, orderBy: { createdAt: 'asc' } });
    });
    let changed = 0;
    const failed: string[] = [];
    for (const org of orgs) {
      // One firm failing must not stop the others; each firm is its own transaction.
      let changes: Awaited<ReturnType<typeof rolesService.syncSystemRoles>>;
      try {
        changes = await owner.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.rls_bypass', 'on', true)`;
        const [row] = await tx.$queryRaw<{ ok: boolean; role: string }[]>`SELECT lexflow_rls_bypass() AS ok, current_user::text AS role`;
        if (!row?.ok) throw new Error(`Role sync refused: "${row?.role ?? 'unknown'}" cannot bypass row-level security`);
        return rolesService.syncSystemRoles(tx as unknown as Db, org.id, { apply, meta });
        });
      } catch (err) {
        failed.push(org.id);
        console.error(`${org.id}: failed, nothing changed for this firm (${err instanceof Error ? err.message : 'unknown error'})`);
        continue;
      }
      if (!changes.length) continue;
      changed++;
      console.log(`${org.id} (${org.name}):`);
      for (const c of changes) {
        const parts = [c.created && 'create', c.renamed && 'rename', c.added.length && `+${c.added.join(',')}`, c.removed.length && `-${c.removed.join(',')}`].filter(Boolean);
        console.log(`  ${c.key}: ${parts.join(' ')}`);
      }
    }
    console.log(
      `Role sync${apply ? '' : ' (dry run; pass --apply)'}: ${orgs.length} firm(s) checked, ${changed} with changes, ${failed.length} failed.`,
    );
    if (failed.length) process.exitCode = 1;
  } finally {
    await owner.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
