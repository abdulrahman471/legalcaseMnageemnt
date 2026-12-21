import { PERMISSIONS, SYSTEM_ROLES, SYSTEM_ROLE_KEYS, type PermissionKey } from '@lexflow/shared';
import { withTenant, type Db, type TenantScope } from '../../shared/db/prisma';
import { conflict, notFound, unprocessable } from '../../shared/errors';
import type { Actor } from '../../shared/http/context';
import { auditService } from '../audit/audit.service';
import { rolesRepository } from './roles.repository';
import type { RoleDto } from './roles.types';
import type { CreateRoleBody, SetRolePermissionsBody } from './roles.validation';

type RoleRow = NonNullable<Awaited<ReturnType<typeof rolesRepository.findById>>>;

const toDto = (r: RoleRow): RoleDto => ({
  id: r.id,
  key: r.key,
  name: r.name,
  description: r.description,
  isSystem: r.isSystem,
  permissions: r.permissions.map((p) => p.permission.key).sort(),
  memberCount: r._count.memberships,
});

async function permissionIds(db: Db, keys: readonly PermissionKey[]): Promise<string[]> {
  const map = await rolesRepository.permissionIdsByKey(db, keys);
  const missing = keys.filter((k) => !map.has(k));
  if (missing.length) {
    throw new Error(`Permission catalog is missing ${missing.join(', ')} — run the catalog seed (pnpm db:seed)`);
  }
  return keys.map((k) => map.get(k)!);
}

export const rolesService = {
  /** Creates the 12 system roles with their permission sets for a brand-new organization. */
  async provisionSystemRoles(db: Db, organizationId: string): Promise<Map<string, string>> {
    const roleIds = new Map<string, string>();
    for (const key of SYSTEM_ROLE_KEYS) {
      const def = SYSTEM_ROLES[key];
      const role = await rolesRepository.create(db, {
        organizationId,
        key,
        name: def.name,
        description: def.description,
        isSystem: true,
      });
      await rolesRepository.replacePermissions(db, role.id, await permissionIds(db, def.permissions));
      roleIds.set(key, role.id);
    }
    return roleIds;
  },

  findRole: (scope: TenantScope, id: string) => rolesRepository.findById(scope, id),
  findRoleByKey: (scope: TenantScope, key: string) => rolesRepository.findByKey(scope, key),

  list: (actor: Actor) =>
    withTenant(actor.auth.organizationId, async (scope) => (await rolesRepository.list(scope)).map(toDto)),

  async permissionCatalog(actor: Actor) {
    return withTenant(actor.auth.organizationId, async (scope) => {
      const rows = await rolesRepository.listPermissions(scope.db);
      return rows.map((p) => ({ key: p.key, module: p.module, description: PERMISSIONS[p.key as PermissionKey] ?? p.description }));
    });
  },

  create: (actor: Actor, body: CreateRoleBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const key = `CUSTOM_${body.name.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '')}`.slice(0, 40);
      if (await rolesRepository.findByKey(scope, key)) throw conflict('A role with this name already exists');
      const role = await rolesRepository.create(scope.db, {
        organizationId: scope.organizationId,
        key,
        name: body.name,
        description: body.description ?? null,
        isSystem: false,
      });
      await rolesRepository.replacePermissions(scope.db, role.id, await permissionIds(scope.db, body.permissions));
      await auditService.record(scope, actor, {
        action: 'role.create',
        resourceType: 'Role',
        resourceId: role.id,
        after: { key, name: body.name, permissions: body.permissions },
      });
      return toDto((await rolesRepository.findById(scope, role.id))!);
    }),

  setPermissions: (actor: Actor, id: string, body: SetRolePermissionsBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const role = await rolesRepository.findById(scope, id);
      if (!role) throw notFound('Role');
      if (role.isSystem) throw unprocessable('System role permissions are fixed. Create a custom role instead.');
      const before = role.permissions.map((p) => p.permission.key);
      await rolesRepository.replacePermissions(scope.db, role.id, await permissionIds(scope.db, body.permissions));
      await auditService.record(scope, actor, {
        action: 'role.permissions_update',
        resourceType: 'Role',
        resourceId: role.id,
        before: { permissions: before },
        after: { permissions: body.permissions },
      });
      return toDto((await rolesRepository.findById(scope, role.id))!);
    }),

  remove: (actor: Actor, id: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const role = await rolesRepository.findById(scope, id);
      if (!role) throw notFound('Role');
      if (role.isSystem) throw unprocessable('System roles cannot be deleted');
      if (role._count.memberships > 0) throw unprocessable('Reassign members before deleting this role');
      await rolesRepository.delete(scope, id);
      await auditService.record(scope, actor, { action: 'role.delete', resourceType: 'Role', resourceId: id, before: { key: role.key } });
      return { id };
    }),
};
