import { createModuleRouter } from '../../shared/http/router';
import { idParams } from '../../shared/validation';
import { rolesController } from './roles.controller';
import { createRoleBody, setRolePermissionsBody } from './roles.validation';

const r = createModuleRouter('/roles', 'Roles & permissions');

r.get('/', { summary: 'List organization roles with permissions', permission: 'roles:read' }, rolesController.list);
r.get(
  '/assignable',
  { summary: 'Roles the signed-in member may give when inviting', permission: 'users:invite' },
  rolesController.assignable,
);
r.get('/permissions', { summary: 'Permission catalog', permission: 'roles:read' }, rolesController.permissions);
r.post('/', { summary: 'Create a custom role', permission: 'roles:manage', body: createRoleBody }, rolesController.create);
r.put(
  '/:id/permissions',
  { summary: 'Replace a custom role\'s permissions', permission: 'roles:manage', params: idParams, body: setRolePermissionsBody },
  rolesController.setPermissions,
);
r.delete('/:id', { summary: 'Delete an unused custom role', permission: 'roles:manage', params: idParams }, rolesController.remove);

export const rolesRouter = r.router;
