import { actorOf } from '../../shared/http/context';
import { sendOk } from '../../shared/http/response';
import type { RouteHandler } from '../../shared/http/router';
import type { idParams } from '../../shared/validation';
import { insightsService } from './insights.service';
import type { insightsQuery, workloadQuery } from './insights.validation';

export const insightsController = {
  list: (async ({ query }, req, res) => sendOk(res, await insightsService.list(actorOf(req), query))) satisfies RouteHandler<
    undefined,
    typeof insightsQuery,
    undefined
  >,
  workload: (async ({ query }, req, res) => sendOk(res, await insightsService.workload(actorOf(req), query))) satisfies RouteHandler<
    undefined,
    typeof workloadQuery,
    undefined
  >,
  journey: (async ({ params }, req, res) => sendOk(res, await insightsService.journey(actorOf(req), params.id))) satisfies RouteHandler<
    undefined,
    undefined,
    typeof idParams
  >,
};
