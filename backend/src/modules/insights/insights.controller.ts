import { actorOf } from '../../shared/http/context';
import { sendOk } from '../../shared/http/response';
import type { RouteHandler } from '../../shared/http/router';
import { insightsService } from './insights.service';
import type { insightsQuery } from './insights.validation';

export const insightsController = {
  list: (async ({ query }, req, res) => sendOk(res, await insightsService.list(actorOf(req), query))) satisfies RouteHandler<
    undefined,
    typeof insightsQuery,
    undefined
  >,
};
