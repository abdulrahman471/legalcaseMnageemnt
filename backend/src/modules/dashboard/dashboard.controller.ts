import { actorOf } from '../../shared/http/context';
import { sendOk } from '../../shared/http/response';
import type { RouteHandler } from '../../shared/http/router';
import { dashboardService as s } from './dashboard.service';
import type { searchParamsQuery } from './dashboard.validation';

export const dashboardController = {
  overview: (async (_input, req, res) => sendOk(res, await s.overview(actorOf(req)))) satisfies RouteHandler<undefined, undefined, undefined>,
  search: (async ({ query }, req, res) => sendOk(res, await s.search(actorOf(req), query))) satisfies RouteHandler<
    undefined,
    typeof searchParamsQuery,
    undefined
  >,
};
