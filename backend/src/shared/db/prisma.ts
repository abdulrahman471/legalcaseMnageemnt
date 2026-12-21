import { type Prisma, PrismaClient } from '@prisma/client';
import { config } from '../../config/env';

/**
 * Single PrismaClient for the process. It connects as the NON-superuser runtime role, so
 * PostgreSQL Row-Level Security applies to every query.
 *
 * NEVER query tenant-owned tables through `prisma` directly — use `withTenant()` (normal
 * requests) or `withSystem()` (identity flows that span organizations). Outside those helpers
 * RLS returns zero rows and rejects writes, which is exactly the fail-closed behaviour we want.
 */
export const prisma = new PrismaClient({
  log: config.isProduction ? ['error'] : ['error', 'warn'],
  transactionOptions: { maxWait: 5_000, timeout: 15_000 },
});

export type Db = Prisma.TransactionClient;

/**
 * The organization-scoped repository context ("withOrgScope"). Repositories receive this and
 * MUST filter by `organizationId` themselves; RLS is the second, independent layer.
 */
export interface TenantScope {
  db: Db;
  organizationId: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Runs `fn` in a transaction whose PostgreSQL tenant context is `organizationId`. */
export async function withTenant<T>(organizationId: string, fn: (scope: TenantScope) => Promise<T>): Promise<T> {
  if (!organizationId || !UUID_RE.test(organizationId)) {
    // A missing tenant context is a programming error, never a reason to run unscoped.
    throw new Error('withTenant() requires a valid organizationId');
  }
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${organizationId}, true)`;
    return fn({ db: tx, organizationId });
  });
}

/**
 * Runs `fn` in a transaction with RLS bypass enabled. Reserved for identity flows (login,
 * registration, refresh, invite acceptance, membership listing for the signed-in user) and seed
 * scripts. Every use must still filter explicitly by the authenticated user / token.
 */
export async function withSystem<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.rls_bypass', 'on', true)`;
    return fn(tx);
  });
}
