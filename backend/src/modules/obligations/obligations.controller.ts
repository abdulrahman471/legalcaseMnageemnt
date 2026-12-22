import { actorOf } from '../../shared/http/context';
import { sendCreated, sendOk } from '../../shared/http/response';
import type { RouteHandler } from '../../shared/http/router';
import type { idParams } from '../../shared/validation';
import { obligationsService } from './obligations.service';
import type { createObligationBody, listObligationsQuery, updateObligationBody } from './obligations.validation';

type H<B = undefined, Q = undefined, P = undefined> = RouteHandler<B, Q, P>;
type Id = typeof idParams;

export const obligationsController = {
  list: (async ({ query }, req, res) => {
    const { data, meta } = await obligationsService.list(actorOf(req), query);
    sendOk(res, data, meta);
  }) satisfies H<undefined, typeof listObligationsQuery, undefined>,
  summary: (async (_input, req, res) => sendOk(res, await obligationsService.summary(actorOf(req)))) satisfies H,
  listForCase: (async ({ params }, req, res) => sendOk(res, await obligationsService.listForCase(actorOf(req), params.id))) satisfies H<undefined, undefined, Id>,
  create: (async ({ params, body }, req, res) => sendCreated(res, await obligationsService.create(actorOf(req), params.id, body))) satisfies H<
    typeof createObligationBody,
    undefined,
    Id
  >,
  update: (async ({ params, body }, req, res) => sendOk(res, await obligationsService.update(actorOf(req), params.id, body))) satisfies H<
    typeof updateObligationBody,
    undefined,
    Id
  >,
};
