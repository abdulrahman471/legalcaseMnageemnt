import { actorOf } from '../../shared/http/context';
import { sendCreated, sendOk } from '../../shared/http/response';
import type { RouteHandler } from '../../shared/http/router';
import type { idParams } from '../../shared/validation';
import { ordersService } from './orders.service';
import type { fromProposalsBody, proposalsQuery } from './orders.validation';

export const ordersController = {
  proposals: (async ({ params, query }, req, res) =>
    sendOk(res, await ordersService.proposals(actorOf(req), params.id, query))) satisfies RouteHandler<
    undefined,
    typeof proposalsQuery,
    typeof idParams
  >,
  createFromProposals: (async ({ params, body }, req, res) =>
    sendCreated(
      res,
      await ordersService.createFromProposals(actorOf(req), params.id, body),
    )) satisfies RouteHandler<typeof fromProposalsBody, undefined, typeof idParams>,
};
