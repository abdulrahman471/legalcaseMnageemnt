import { PERMISSIONS, SYSTEM_ROLES, SYSTEM_ROLE_KEYS, type PermissionKey } from '@lexflow/shared';
import { withTenant, type Db, type TenantScope } from '../../shared/db/prisma';
import { conflict, forbidden, notFound, unprocessable } from '../../shared/errors';
import type { Actor, RequestMeta } from '../../shared/http/context';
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


/**
 * Note and client-publishing rights that a FIRM ADMINISTRATOR (holder of users:manage) may hand to
 * the advocates they staff the firm with, without holding them personally: an Org Admin cannot author
 * legal notes but must be able to invite advocates who do. Deliberate, audited trade-off
 * (membership.invite / membership.role_change record the role): an admin could invite a second
 * account they control as an advocate. Anyone else (Branch Managers, custom roles) must hold every
 * permission they grant. Decision recorded in docs/audit/LEXFLOW_PERMISSION_MATRIX.md (PERM-D1).
 */
const AUTHORING_PERMISSIONS: ReadonlySet<PermissionKey> = new Set(['notes:write', 'notes:publish_client', 'documents:publish_client']);

/**
 * Least-privilege rule for every grant: nobody may give a role, or a custom role's permission set,
 * any permission they do not hold themselves (authoring rights excepted when assigning a member).
 * Without it a Branch Manager with users:invite could invite a second account as Org Admin.
 */
function missingGrants(actor: Actor, permissions: readonly string[], allowAuthoring: boolean): string[] {
  const authoringExempt = allowAuthoring && actor.auth.permissions.has('users:manage');
  return permissions.filter(
    (p) => !actor.auth.permissions.has(p as PermissionKey) && !(authoringExempt && AUTHORING_PERMISSIONS.has(p as PermissionKey)),
  );
}

export function assertGrantable(
  actor: Actor,
  permissions: readonly string[],
  what: string,
  { allowAuthoring }: { allowAuthoring: boolean },
): void {
  const missing = missingGrants(actor, permissions, allowAuthoring);
  if (missing.length) {
    throw forbidden(`You cannot ${what}: it includes permissions you do not hold (${missing.sort().join(', ')})`);
  }
}

export interface RoleSyncChange {
  key: string;
  created: boolean;
  added: string[];
  removed: string[];
  renamed: boolean;
}

export const rolePermissionKeys = (role: { permissions: { permission: { key: string } }[] }): string[] =>
  role.permissions.map((p) => p.permission.key);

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

  /**
   * RBAC-09: brings one firm's system roles in line with `SYSTEM_ROLES` in code (missing roles are
   * created, permissions added AND removed, names refreshed). Firms cannot edit system roles, so the
   * code definition is authoritative. Dry run unless `apply`; each applied change is audited.
   * Caller must provide a transaction with the RLS bypass (scripts/sync-system-roles.ts).
   */
  async syncSystemRoles(db: Db, organizationId: string, { apply, meta }: { apply: boolean; meta: RequestMeta }): Promise<RoleSyncChange[]> {
    if (apply) {
      await rolesRepository.ensurePermissionCatalog(
        db,
        (Object.keys(PERMISSIONS) as PermissionKey[]).map((key) => ({ key, module: key.split(':')[0]!, description: PERMISSIONS[key] })),
      );
    }
    const existing = new Map((await rolesRepository.systemRoles(db, organizationId)).map((r) => [r.key, r]));
    const changes: RoleSyncChange[] = [];
    for (const key of SYSTEM_ROLE_KEYS) {
      const def = SYSTEM_ROLES[key];
      const role = existing.get(key);
      const have = new Set(role ? rolePermissionKeys(role) : []);
      const want = new Set<string>(def.permissions);
      const added = [...want].filter((k) => !have.has(k)).sort();
      const removed = [...have].filter((k) => !want.has(k)).sort();
      const renamed = !!role && (role.name !== def.name || role.description !== def.description);
      if (role && !added.length && !removed.length && !renamed) continue;
      const change: RoleSyncChange = { key, created: !role, added, removed, renamed };
      changes.push(change);
      if (!apply) continue;
      const id = role
        ? role.id
        : (await rolesRepository.create(db, { organizationId, key, name: def.name, description: def.description, isSystem: true })).id;
      if (renamed) await rolesRepository.updateMeta(db, id, { name: def.name, description: def.description });
      if (!role || added.length || removed.length) await rolesRepository.replacePermissions(db, id, await permissionIds(db, def.permissions));
      await auditService.recordIdentity(db, meta, {
        organizationId,
        action: 'role.system_sync',
        resourceType: 'Role',
        resourceId: id,
        after: change,
      });
    }
    return changes;
  },

  findRole: (scope: TenantScope, id: string) => rolesRepository.findById(scope, id),
  findRoleByKey: (scope: TenantScope, key: string) => rolesRepository.findByKey(scope, key),

  list: (actor: Actor) =>
    withTenant(actor.auth.organizationId, async (scope) => (await rolesRepository.list(scope)).map(toDto)),

  /**
   * Roles the actor may give to a new member: the same rule as invite (subset of the actor's own
   * permissions, authoring rights delegable by `users:manage`, Owner only from an Owner). Lets members
   * who invite but cannot read the role catalogue (Branch Managers) pick a role.
   */
  assignable: (actor: Actor) =>
    withTenant(actor.auth.organizationId, async (scope) =>
      (await rolesRepository.list(scope))
        .filter(
          (r) =>
            (r.key !== 'ORG_OWNER' || actor.auth.roleKey === 'ORG_OWNER') &&
            missingGrants(actor, rolePermissionKeys(r), true).length === 0,
        )
        .map(toDto),
    ),

  async permissionCatalog(actor: Actor) {
    return withTenant(actor.auth.organizationId, async (scope) => {
      const rows = await rolesRepository.listPermissions(scope.db);
      return rows.map((p) => ({ key: p.key, module: p.module, description: PERMISSIONS[p.key as PermissionKey] ?? p.description }));
    });
  },

  create: (actor: Actor, body: CreateRoleBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const key = `CUSTOM_${body.name.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '')}`.slice(0, 40);
      assertGrantable(actor, body.permissions, 'create this role', { allowAuthoring: false });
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
      const before = rolePermissionKeys(role);
      // Both the old and the new set: editing a role above your own level is also an escalation path.
      assertGrantable(actor, [...before, ...body.permissions], 'change this role', { allowAuthoring: false });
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
