import { actorOf } from '../../shared/http/context';
import { sendCreated, sendOk } from '../../shared/http/response';
import type { RouteHandler } from '../../shared/http/router';
import type { idParams } from '../../shared/validation';
import { relationsService } from './relations.service';
import type { createLinkBody, linkParams } from './relations.validation';

export const relationsController = {
  list: (async ({ params }, req, res) =>
    sendOk(res, await relationsService.listLinks(actorOf(req), params.id))) satisfies RouteHandler<
    undefined,
    undefined,
    typeof idParams
  >,
  create: (async ({ params, body }, req, res) =>
    sendCreated(res, await relationsService.addLink(actorOf(req), params.id, body))) satisfies RouteHandler<
    typeof createLinkBody,
    undefined,
    typeof idParams
  >,
  remove: (async ({ params }, req, res) =>
    sendOk(
      res,
      await relationsService.removeLink(actorOf(req), params.id, params.linkId),
    )) satisfies RouteHandler<undefined, undefined, typeof linkParams>,
  graph: (async ({ params }, req, res) =>
    sendOk(res, await relationsService.graph(actorOf(req), params.id))) satisfies RouteHandler<
    undefined,
    undefined,
    typeof idParams
  >,
};
