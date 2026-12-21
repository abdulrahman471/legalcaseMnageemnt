import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { seedCatalog } from '../prisma/seed/catalog';
import { buildTestEnv } from './test-env';

/**
 * Brings the TEST database to the latest schema (non-destructive `migrate deploy`) and loads the
 * reference catalog. Each test creates its own uniquely-named firms and users, so no reset is
 * required between runs and tests never depend on each other's data.
 */
export default async function setup(): Promise<void> {
  const env = buildTestEnv();
  const backendDir = path.resolve(__dirname, '..');
  execFileSync(process.execPath, [path.join(backendDir, 'node_modules/prisma/build/index.js'), 'migrate', 'deploy'], {
    cwd: backendDir,
    env: { ...process.env, ...env },
    stdio: 'pipe',
  });

  const owner = new PrismaClient({ datasourceUrl: env.DIRECT_DATABASE_URL });
  try {
    await owner.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.rls_bypass', 'on', true)`;
        await seedCatalog(tx);
      },
      { timeout: 60_000 },
    );
  } finally {
    await owner.$disconnect();
  }
}
