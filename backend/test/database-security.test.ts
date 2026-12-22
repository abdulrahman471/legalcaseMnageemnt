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

  it('the runtime role cannot read password hashes or write identity tables', async () => {
    // Profile columns stay readable (member lists, advocate names)...
    await expect(app.$queryRaw`SELECT id, email, "fullName" FROM users LIMIT 1`).resolves.toBeDefined();
    // No table-wide privilege survives on identity tables (a future copy of a GRANT ... ON ALL TABLES
    // block would silently override the column grants; this catches it).
    const [priv] = await app.$queryRaw<{ users_select: boolean; users_update: boolean; sessions_select: boolean }[]>`
      SELECT has_table_privilege(current_user, 'users', 'SELECT') AS users_select,
             has_table_privilege(current_user, 'users', 'UPDATE') AS users_update,
             has_table_privilege(current_user, 'user_sessions', 'SELECT') AS sessions_select`;
    expect(priv).toEqual({ users_select: false, users_update: false, sessions_select: false });
    // ...but secrets, sessions and one-time tokens are out of reach of tenant code entirely.
    await expect(app.$queryRaw`SELECT "passwordHash" FROM users LIMIT 1`).rejects.toThrow(/permission denied/i);
    await expect(app.$queryRaw`SELECT * FROM users LIMIT 1`).rejects.toThrow(/permission denied/i);
    await expect(app.$queryRaw`SELECT id FROM user_sessions LIMIT 1`).rejects.toThrow(/permission denied/i);
    await expect(app.$queryRaw`SELECT id FROM password_reset_tokens LIMIT 1`).rejects.toThrow(/permission denied/i);
    await expect(app.$queryRaw`SELECT id FROM email_verification_tokens LIMIT 1`).rejects.toThrow(/permission denied/i);
    await expect(app.$executeRaw`UPDATE users SET "fullName" = 'tampered'`).rejects.toThrow(/permission denied/i);
    await expect(app.$executeRaw`UPDATE users SET "passwordHash" = 'x'`).rejects.toThrow(/permission denied/i);
    await expect(app.$executeRaw`DELETE FROM users`).rejects.toThrow(/permission denied/i);
    // A tenant may create only a pending invitation account (no usable password, no flags).
    await expect(
      app.$executeRaw`INSERT INTO users (id, email, "fullName", "passwordHash", "updatedAt") VALUES (gen_random_uuid(), 'planted@example.test', 'P', 'x', now())`,
    ).rejects.toThrow(/pending invitation accounts|permission denied/i);
    await expect(
      app.$executeRaw`INSERT INTO users (id, email, "fullName", "updatedAt", "emailVerifiedAt") VALUES (gen_random_uuid(), 'planted2@example.test', 'P', now(), now())`,
    ).rejects.toThrow(/permission denied/i);
  });

  it("another firm's role permissions are invisible and cannot be changed", async () => {
    const [aRole] = await ownerDb.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.rls_bypass', 'on', true)`;
      return tx.$queryRaw<{ id: string }[]>`SELECT id FROM roles WHERE "organizationId" = ${A.organizationId}::uuid AND key = 'LAWYER'`;
    });
    expect(aRole?.id).toBeTruthy();
    const asB = <T>(fn: (tx: Parameters<Parameters<typeof app.$transaction>[0]>[0]) => Promise<T>) =>
      app.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.tenant_id', ${B.organizationId}, true)`;
        return fn(tx);
      });
    const seen = await asB((tx) => tx.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM role_permissions WHERE "roleId" = ${aRole!.id}::uuid`);
    expect(Number(seen[0]?.n)).toBe(0);
    await expect(
      asB((tx) => tx.$executeRaw`INSERT INTO role_permissions ("roleId", "permissionId") SELECT ${aRole!.id}::uuid, id FROM permissions WHERE key = 'audit:read'`),
    ).rejects.toThrow(/row-level security|violates/i);
    // Without any tenant context nothing is visible at all.
    expect(Number((await app.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM role_permissions`)[0]?.n)).toBe(0);
  });

  it('every table with an organizationId column has row-level security enabled and forced', async () => {
    const rows = await app.$queryRaw<{ table: string; enabled: boolean; forced: boolean }[]>`
      SELECT c.relname AS "table", c.relrowsecurity AS enabled, c.relforcerowsecurity AS forced
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
       WHERE c.relkind = 'r'
         AND EXISTS (SELECT 1 FROM information_schema.columns col
                      WHERE col.table_schema = 'public' AND col.table_name = c.relname AND col.column_name = 'organizationId')`;
    expect(rows.length).toBeGreaterThan(20);
    expect(rows.filter((r) => !r.enabled || !r.forced).map((r) => r.table)).toEqual([]);
  });
});
