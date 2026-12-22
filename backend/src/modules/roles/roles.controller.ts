import { actorOf } from '../../shared/http/context';
import { sendCreated, sendOk } from '../../shared/http/response';
import type { RouteHandler } from '../../shared/http/router';
import type { idParams } from '../../shared/validation';
import { rolesService } from './roles.service';
import type { createRoleBody, setRolePermissionsBody } from './roles.validation';

export const rolesController = {
  list: (async (_i, req, res) => sendOk(res, await rolesService.list(actorOf(req)))) satisfies RouteHandler<undefined, undefined, undefined>,

  assignable: (async (_i, req, res) => sendOk(res, await rolesService.assignable(actorOf(req)))) satisfies RouteHandler<
    undefined,
    undefined,
    undefined
  >,

  permissions: (async (_i, req, res) => sendOk(res, await rolesService.permissionCatalog(actorOf(req)))) satisfies RouteHandler<
    undefined,
    undefined,
    undefined
  >,

  create: (async ({ body }, req, res) => sendCreated(res, await rolesService.create(actorOf(req), body))) satisfies RouteHandler<
    typeof createRoleBody,
    undefined,
    undefined
  >,

  setPermissions: (async ({ body, params }, req, res) =>
    sendOk(res, await rolesService.setPermissions(actorOf(req), params.id, body))) satisfies RouteHandler<
    typeof setRolePermissionsBody,
    undefined,
    typeof idParams
  >,

  remove: (async ({ params }, req, res) => sendOk(res, await rolesService.remove(actorOf(req), params.id))) satisfies RouteHandler<
    undefined,
    undefined,
    typeof idParams
  >,
};
