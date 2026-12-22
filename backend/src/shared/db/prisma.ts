import { AsyncLocalStorage } from 'node:async_hooks';
import { type Prisma, PrismaClient } from '@prisma/client';
import { config } from '../../config/env';
import { logger } from '../../config/logger';

interface OpenTransaction {
  kind: 'tenant' | 'system';
  /** Work that must wait until the transaction has committed (emails). Dropped on rollback. */
  afterCommit: Array<() => Promise<void>>;
}

/** Marks code running inside withTenant()/withSystem(), so network calls there can be caught. */
const openTransaction = new AsyncLocalStorage<OpenTransaction>();

/**
 * Project rule: never hold a database transaction open across a network call (storage, AI provider,
 * malware scanner). Fails loudly in development and tests; logs in production rather than break a request.
 */
export function assertNoOpenTransaction(operation: string): void {
  const kind = openTransaction.getStore()?.kind;
  if (!kind) return;
  const message = `${operation} was called inside a ${kind} database transaction`;
  if (config.isProduction) logger.error({ operation, kind }, message);
  else throw new Error(message);
}

/**
 * Runs `task` once the surrounding withTenant()/withSystem() transaction has committed, or at once
 * when there is none. A rolled-back transaction drops its tasks, so nothing is announced (for
 * example by email) that the database did not keep. Failures are logged, never thrown: the
 * transaction has already committed and the caller's response must not depend on them.
 */
export async function runAfterCommit(task: () => Promise<void>): Promise<void> {
  const open = openTransaction.getStore();
  if (open) {
    open.afterCommit.push(task);
    return;
  }
  await task();
}

async function inTransaction<T>(kind: OpenTransaction['kind'], run: (state: OpenTransaction) => Promise<T>): Promise<T> {
  const state: OpenTransaction = { kind, afterCommit: [] };
  const result = await run(state);
  // Committed. Run the deferred work outside the transaction, so the connection is already free.
  for (const task of state.afterCommit) {
    try {
      await openTransaction.exit(task);
    } catch (err) {
      logger.error({ err }, 'After-commit task failed');
    }
  }
  return result;
}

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

/**
 * Second client for identity flows, connected as `lexflow_system`. Only this login (and the
 * schema owner) can lift RLS with app.rls_bypass; the runtime login above cannot, even if some
 * SQL sets the flag (migration 20261222090000_restrict_rls_bypass). Used ONLY by withSystem().
 */
const systemPrisma = new PrismaClient({
  datasourceUrl: config.SYSTEM_DATABASE_URL,
  log: config.isProduction ? ['error'] : ['error', 'warn'],
  transactionOptions: { maxWait: 5_000, timeout: 15_000 },
});

/** Closes both connection pools (graceful shutdown, test teardown). */
export const disconnectDatabases = () => Promise.all([prisma.$disconnect(), systemPrisma.$disconnect()]);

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
  return inTransaction('tenant', (state) =>
    prisma.$transaction(async (tx) =>
      openTransaction.run(state, async () => {
        await tx.$executeRaw`SELECT set_config('app.tenant_id', ${organizationId}, true)`;
        return fn({ db: tx, organizationId });
      }),
    ),
  );
}

/**
 * Runs `fn` in a transaction with RLS bypass enabled, on the `lexflow_system` connection.
 * Reserved for identity flows (login, registration, refresh, invite acceptance, membership listing
 * for the signed-in user). Every use must still filter explicitly by the authenticated user / token.
 */
export async function withSystem<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  return inTransaction('system', (state) =>
    systemPrisma.$transaction(async (tx) =>
      openTransaction.run(state, async () => {
        await tx.$executeRaw`SELECT set_config('app.rls_bypass', 'on', true)`;
        return fn(tx);
      }),
    ),
  );
}
