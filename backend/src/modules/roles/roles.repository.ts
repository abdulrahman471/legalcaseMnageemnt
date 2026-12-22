import type { Db, TenantScope } from '../../shared/db/prisma';

export const rolesRepository = {
  listPermissions: (db: Db) =>
    db.permission.findMany({ orderBy: [{ module: 'asc' }, { key: 'asc' }], select: { id: true, key: true, module: true, description: true } }),

  permissionIdsByKey: async (db: Db, keys: readonly string[]) => {
    const rows = await db.permission.findMany({ where: { key: { in: [...keys] } }, select: { id: true, key: true } });
    return new Map(rows.map((r) => [r.key, r.id]));
  },

  list: (scope: TenantScope) =>
    scope.db.role.findMany({
      where: { organizationId: scope.organizationId },
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
      include: {
        permissions: { select: { permission: { select: { key: true } } } },
        _count: { select: { memberships: true } },
      },
    }),

  findById: (scope: TenantScope, id: string) =>
    scope.db.role.findFirst({
      where: { id, organizationId: scope.organizationId },
      include: { permissions: { select: { permission: { select: { key: true } } } }, _count: { select: { memberships: true } } },
    }),

  findByKey: (scope: TenantScope, key: string) =>
    scope.db.role.findFirst({ where: { key, organizationId: scope.organizationId } }),

  create: (db: Db, data: { organizationId: string; key: string; name: string; description: string | null; isSystem: boolean }) =>
    db.role.create({ data }),

  /** System roles of one firm with their permission keys (role sync; runs with the RLS bypass). */
  systemRoles: (db: Db, organizationId: string) =>
    db.role.findMany({
      where: { organizationId, isSystem: true },
      select: { id: true, key: true, name: true, description: true, permissions: { select: { permission: { select: { key: true } } } } },
    }),

  updateMeta: (db: Db, id: string, data: { name: string; description: string | null }) => db.role.update({ where: { id }, data }),

  /** Adds or refreshes every permission key the code defines (new keys must exist before roles use them). */
  ensurePermissionCatalog: async (db: Db, entries: { key: string; module: string; description: string }[]) => {
    for (const e of entries) {
      await db.permission.upsert({ where: { key: e.key }, update: { module: e.module, description: e.description }, create: e });
    }
  },

  replacePermissions: async (db: Db, roleId: string, permissionIds: string[]) => {
    await db.rolePermission.deleteMany({ where: { roleId } });
    if (permissionIds.length) {
      await db.rolePermission.createMany({ data: permissionIds.map((permissionId) => ({ roleId, permissionId })) });
    }
  },

  delete: (scope: TenantScope, id: string) => scope.db.role.deleteMany({ where: { id, organizationId: scope.organizationId } }),
};
