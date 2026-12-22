import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { SYSTEM_ROLES } from '@lexflow/shared';
import { afterAll, describe, expect, it } from 'vitest';
import { rolesService } from '../src/modules/roles/roles.service';
import type { Db } from '../src/shared/db/prisma';
import { as, registerFirm, uid } from './helpers';

const ownerDb = new PrismaClient({ datasourceUrl: process.env.DIRECT_DATABASE_URL }); // lexflow_migrator, as the script runs
afterAll(() => ownerDb.$disconnect());
const meta = { requestId: randomUUID(), ip: null, userAgent: 'role-sync test' };

type Tx = Parameters<Parameters<typeof ownerDb.$transaction>[0]>[0];
/** Roles have forced RLS, so even the schema owner needs the transaction-local bypass. */
const bypass = <T>(fn: (tx: Tx) => Promise<T>) =>
  ownerDb.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.rls_bypass', 'on', true)`;
    return fn(tx);
  });
const sync = (organizationId: string, apply: boolean) =>
  bypass((tx) => rolesService.syncSystemRoles(tx as unknown as Db, organizationId, { apply, meta }));

const keysOf = (organizationId: string, key: string) =>
  bypass(async (tx) => {
    const role = await tx.role.findFirstOrThrow({ where: { organizationId, key }, include: { permissions: { include: { permission: true } } } });
    return role.permissions.map((p) => p.permission.key).sort();
  });

describe('RBAC-09: system roles of existing firms follow the code definition', () => {
  it('reports drift in a dry run, repairs it on apply, leaves custom roles alone and audits the change', async () => {
    const firm = await registerFirm('RoleSync');
    const orgId = firm.organizationId!;
    expect(await sync(orgId, false)).toEqual([]); // a new firm is already current

    // Simulate an older release: LAWYER lacks a permission it now has and holds one it lost.
    await bypass(async (tx) => {
      const lawyer = await tx.role.findFirstOrThrow({ where: { organizationId: orgId, key: 'LAWYER' } });
      const notes = await tx.permission.findUniqueOrThrow({ where: { key: 'notes:write' } });
      const audit = await tx.permission.findUniqueOrThrow({ where: { key: 'audit:read' } });
      await tx.rolePermission.deleteMany({ where: { roleId: lawyer.id, permissionId: notes.id } });
      await tx.rolePermission.create({ data: { roleId: lawyer.id, permissionId: audit.id } });
    });
    const custom = await as(firm).post('/roles', { name: `Clerk ${uid()}`, permissions: ['org:read', 'audit:read'] });
    expect(custom.status).toBe(201);

    const preview = await sync(orgId, false);
    expect(preview).toEqual([{ key: 'LAWYER', created: false, added: ['notes:write'], removed: ['audit:read'], renamed: false }]);
    expect(await keysOf(orgId, 'LAWYER')).toContain('audit:read'); // dry run changed nothing

    expect(await sync(orgId, true)).toHaveLength(1);
    expect(await keysOf(orgId, 'LAWYER')).toEqual([...SYSTEM_ROLES.LAWYER.permissions].sort());
    expect(await keysOf(orgId, custom.body.data.key)).toEqual(['audit:read', 'org:read']);
    expect(await sync(orgId, false)).toEqual([]); // idempotent

    const logs = await as(firm).get('/audit-logs?action=role.system_sync');
    expect(logs.status).toBe(200);
    expect(JSON.stringify(logs.body)).toContain('notes:write');
  });

  it('only touches the firm it is run for', async () => {
    const [a, b] = await Promise.all([registerFirm('SyncA'), registerFirm('SyncB')]);
    await bypass(async (tx) => {
      const role = await tx.role.findFirstOrThrow({ where: { organizationId: b.organizationId!, key: 'PARALEGAL' } });
      await tx.rolePermission.deleteMany({ where: { roleId: role.id } });
    });
    expect(await sync(a.organizationId!, true)).toEqual([]);
    expect(await keysOf(b.organizationId!, 'PARALEGAL')).toEqual([]);
    expect((await sync(b.organizationId!, true))[0]).toMatchObject({ key: 'PARALEGAL', created: false });
  });
});
