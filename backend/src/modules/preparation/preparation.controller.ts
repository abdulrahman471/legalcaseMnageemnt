import { actorOf } from '../../shared/http/context';
import { sendOk } from '../../shared/http/response';
import type { RouteHandler } from '../../shared/http/router';
import { preparationService } from './preparation.service';
import type { hearingIdParams, readinessListQuery } from './preparation.validation';

export const preparationController = {
  list: (async ({ query }, req, res) => {
    const { data, meta } = await preparationService.list(actorOf(req), query);
    sendOk(res, data, meta);
  }) satisfies RouteHandler<undefined, typeof readinessListQuery, undefined>,
  get: (async ({ params }, req, res) => sendOk(res, await preparationService.get(actorOf(req), params.id))) satisfies RouteHandler<
    undefined,
    undefined,
    typeof hearingIdParams
  >,
};
