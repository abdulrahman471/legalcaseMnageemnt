import { actorOf } from '../../shared/http/context';
import { sendCreated, sendOk } from '../../shared/http/response';
import type { RouteHandler } from '../../shared/http/router';
import type { idParams } from '../../shared/validation';
import { usersService } from './users.service';
import type { changeRoleBody, changeStatusBody, inviteMemberBody, listMembersQuery } from './users.validation';

type H<B = undefined, Q = undefined, P = undefined> = RouteHandler<B, Q, P>;

export const usersController = {
  list: (async ({ query }, req, res) => {
    const r = await usersService.list(actorOf(req), query);
    sendOk(res, r.items, r.meta);
  }) satisfies H<undefined, typeof listMembersQuery>,
  get: (async ({ params }, req, res) => sendOk(res, await usersService.get(actorOf(req), params.id))) satisfies H<undefined, undefined, typeof idParams>,
  invite: (async ({ body }, req, res) => sendCreated(res, await usersService.invite(actorOf(req), body))) satisfies H<typeof inviteMemberBody>,
  resendInvite: (async ({ params }, req, res) => sendOk(res, await usersService.resendInvite(actorOf(req), params.id))) satisfies H<
    undefined,
    undefined,
    typeof idParams
  >,
  revokeInvite: (async ({ params }, req, res) => sendOk(res, await usersService.revokeInvite(actorOf(req), params.id))) satisfies H<
    undefined,
    undefined,
    typeof idParams
  >,
  changeRole: (async ({ params, body }, req, res) =>
    sendOk(res, await usersService.changeRole(actorOf(req), params.id, body.roleId))) satisfies H<typeof changeRoleBody, undefined, typeof idParams>,
  changeStatus: (async ({ params, body }, req, res) =>
    sendOk(res, await usersService.changeStatus(actorOf(req), params.id, body.status))) satisfies H<
    typeof changeStatusBody,
    undefined,
    typeof idParams
  >,
};
