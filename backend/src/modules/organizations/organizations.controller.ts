import { actorOf } from '../../shared/http/context';
import { sendOk } from '../../shared/http/response';
import type { RouteHandler } from '../../shared/http/router';
import { organizationsService } from './organizations.service';
import type { updateOrganizationBody } from './organizations.validation';

export const organizationsController = {
  current: (async (_i, req, res) => sendOk(res, await organizationsService.current(actorOf(req)))) satisfies RouteHandler<
    undefined,
    undefined,
    undefined
  >,
  update: (async ({ body }, req, res) =>
    sendOk(res, await organizationsService.update(actorOf(req), body))) satisfies RouteHandler<
    typeof updateOrganizationBody,
    undefined,
    undefined
  >,
};
