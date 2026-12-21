import { createModuleRouter } from '../../shared/http/router';
import { idParams } from '../../shared/validation';
import { usersController } from './users.controller';
import { changeRoleBody, changeStatusBody, inviteMemberBody, listMembersQuery } from './users.validation';

const r = createModuleRouter('/users', 'Team & memberships');

r.get('/', { summary: 'List organization members & invitations', permission: 'users:read', query: listMembersQuery }, usersController.list);
r.post('/invite', { summary: 'Invite a person to the organization', permission: 'users:invite', body: inviteMemberBody }, usersController.invite);
r.get('/:id', { summary: 'Get a member', permission: 'users:read', params: idParams }, usersController.get);
r.post('/:id/resend-invite', { summary: 'Re-send a pending invitation', permission: 'users:invite', params: idParams, successStatus: 200 }, usersController.resendInvite);
r.delete('/:id/invite', { summary: 'Revoke a pending invitation', permission: 'users:invite', params: idParams }, usersController.revokeInvite);
r.patch('/:id/role', { summary: 'Change a member\'s role', permission: 'users:manage', params: idParams, body: changeRoleBody }, usersController.changeRole);
r.patch('/:id/status', { summary: 'Suspend or reactivate a member', permission: 'users:manage', params: idParams, body: changeStatusBody }, usersController.changeStatus);

export const usersRouter = r.router;
