/**
 * LEXFLOW seed.
 *
 *   pnpm db:seed            catalog + synthetic demo firms (refused when NODE_ENV=production)
 *   pnpm db:seed:catalog    catalog only (permissions, court types, public courts) — every environment
 *
 * Runs as the schema OWNER (DIRECT_DATABASE_URL): the runtime role `lexflow_app` cannot write the
 * permission / court-type catalog by design. RLS bypass is set per transaction only.
 */
import { PrismaClient } from '@prisma/client';
import { config } from '../src/config/env';
import { prisma as appPrisma } from '../src/shared/db/prisma';
import { seedCatalog } from './seed/catalog';
import { DEMO_LOGINS, DEMO_PASSWORD, demoAlreadySeeded, seedDemo } from './seed/demo';

async function main() {
  const catalogOnly = process.argv.includes('--catalog-only');
  const ownerUrl = process.env.DIRECT_DATABASE_URL;
  if (!ownerUrl) throw new Error('DIRECT_DATABASE_URL (schema owner) is required to seed');
  const owner = new PrismaClient({ datasourceUrl: ownerUrl });

  try {
    const result = await owner.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.rls_bypass', 'on', true)`;
        return seedCatalog(tx);
      },
      { timeout: 60_000 },
    );
    console.log(`✔ Catalog: ${result.permissions} permissions, ${result.courtTypes} court types, ${result.courts} new public courts`);

    if (catalogOnly) return;
    if (config.isProduction) {
      console.log('ℹ NODE_ENV=production: synthetic demo data is never seeded in production.');
      return;
    }
    if (await demoAlreadySeeded(owner)) {
      console.log('ℹ Demo firms already exist — skipping. Run `pnpm db:reset` for a fresh demo.');
      return;
    }
    await seedDemo(owner);
    console.log('✔ Synthetic demo data created (fictional firms, people and matters).');
    console.log(`\n  Demo password for every account: ${DEMO_PASSWORD}\n`);
    for (const l of DEMO_LOGINS) console.log(`  ${l.email.padEnd(36)} ${l.name.padEnd(16)} ${l.roles.join(' | ')}`);
  } finally {
    await owner.$disconnect();
    await appPrisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error('✖ Seed failed:', err);
  process.exitCode = 1;
});
