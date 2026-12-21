import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { as, createCase, createClient, ownerAsLawyer, registerFirm, type Session } from './helpers';

/**
 * Defence in depth BELOW the application: even a query that forgets its organizationId filter, or
 * code that tries to rewrite history, is stopped by PostgreSQL itself (RLS + triggers + grants).
 */
describe('database-level safeguards', () => {
  const app = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL }); // runtime role lexflow_app
  const ownerDb = new PrismaClient({ datasourceUrl: process.env.DIRECT_DATABASE_URL }); // schema owner (lexflow_migrator)
  let A: Session;
  let B: Session;
  let caseId: string;

  beforeAll(async () => {
    A = await ownerAsLawyer(await registerFirm('RlsA'));
    B = await registerFirm('RlsB');
    caseId = (await createCase(A, await createClient(A))).id;
    await as(A).post(`/cases/${caseId}/notes`, { body: 'note' });
  });
  afterAll(async () => {
    await app.$disconnect();
    await ownerDb.$disconnect();
  });

  it('runs as a role that cannot bypass RLS', async () => {
    const [role] = await app.$queryRaw<{ rolsuper: boolean; rolbypassrls: boolean }[]>`
      SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user`;
    expect(role).toEqual({ rolsuper: false, rolbypassrls: false });
  });

  it('returns zero rows without a tenant context (a forgotten filter leaks nothing)', async () => {
    expect(await app.client.count()).toBe(0);
    expect(await app.case.count()).toBe(0);
    expect(await app.auditLog.count()).toBe(0);
    expect(await app.$queryRaw<unknown[]>`SELECT id FROM cases WHERE id = ${caseId}::uuid`).toHaveLength(0);
  });

  it('only sees the current tenant even with no WHERE clause', async () => {
    const seen = await app.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.tenant_id', ${B.organizationId}, true)`;
      return tx.case.findMany({ select: { id: true } });
    });
    expect(seen.map((c) => c.id)).not.toContain(caseId);
    const own = await app.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.tenant_id', ${A.organizationId}, true)`;
      return tx.case.findMany({ select: { id: true } });
    });
    expect(own.map((c) => c.id)).toContain(caseId);
  });

  it('refuses to write a row into another tenant', async () => {
    await expect(
      app.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.tenant_id', ${B.organizationId}, true)`;
        await tx.client.create({ data: { organizationId: A.organizationId, clientType: 'INDIVIDUAL', name: 'Planted' } });
      }),
    ).rejects.toThrow(/row-level security|violates/i);
  });

  it('audit log, document access log and case timeline are append-only', async () => {
    const asTenant = <T>(fn: (tx: Parameters<Parameters<typeof app.$transaction>[0]>[0]) => Promise<T>) =>
      app.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.tenant_id', ${A.organizationId}, true)`;
        return fn(tx);
      });
    await expect(asTenant((tx) => tx.$executeRaw`UPDATE audit_logs SET action = 'tampered'`)).rejects.toThrow(/permission denied/i);
    await expect(asTenant((tx) => tx.$executeRaw`DELETE FROM audit_logs`)).rejects.toThrow(/permission denied/i);
    await expect(asTenant((tx) => tx.$executeRaw`UPDATE case_events SET title = 'tampered'`)).rejects.toThrow(/permission denied/i);
    await expect(asTenant((tx) => tx.$executeRaw`DELETE FROM document_access_logs`)).rejects.toThrow(/permission denied/i);
    // Even the schema owner (lexflow_migrator) is stopped by the trigger, also with the RLS bypass on.
    await expect(
      ownerDb.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.rls_bypass', 'on', true)`;
        await tx.$executeRaw`UPDATE audit_logs SET action = 'tampered' WHERE "organizationId" = ${A.organizationId}::uuid`;
      }),
    ).rejects.toThrow(/append-only|not allowed|immutable/i);
  });

  it('migrations run as a non-superuser schema owner that is itself bound by RLS', async () => {
    const [role] = await ownerDb.$queryRaw<{ rolsuper: boolean; rolbypassrls: boolean; rolcreatedb: boolean; rolcreaterole: boolean }[]>`
      SELECT rolsuper, rolbypassrls, rolcreatedb, rolcreaterole FROM pg_roles WHERE rolname = current_user`;
    expect(role).toEqual({ rolsuper: false, rolbypassrls: false, rolcreatedb: false, rolcreaterole: false });
    const [owner] = await ownerDb.$queryRaw<{ owner: string; me: string }[]>`
      SELECT tableowner AS owner, current_user AS me FROM pg_tables WHERE schemaname = 'public' AND tablename = 'cases'`;
    expect(owner?.owner).toBe(owner?.me);
    // FORCE ROW LEVEL SECURITY: without a tenant context the owner sees nothing either.
    expect(await ownerDb.case.count()).toBe(0);
    // The runtime role owns nothing (table owners would be able to disable RLS).
    const [appOwned] = await app.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM pg_class WHERE relowner = (SELECT oid FROM pg_roles WHERE rolname = current_user)`;
    expect(Number(appOwned?.n)).toBe(0);
  });

  it('the runtime role cannot touch migrations or the permission catalog', async () => {
    await expect(app.$queryRaw`SELECT * FROM _prisma_migrations`).rejects.toThrow(/permission denied/i);
    await expect(app.$executeRaw`UPDATE permissions SET description = 'x'`).rejects.toThrow(/permission denied/i);
  });
});
