import { actorOf } from '../../shared/http/context';
import { sendCreated, sendOk } from '../../shared/http/response';
import type { RouteHandler } from '../../shared/http/router';
import type { idParams } from '../../shared/validation';
import { courtsService } from './courts.service';
import type {
  createCourtBody,
  createCourtroomBody,
  createLocationBody,
  listCourtsQuery,
  locationParams,
  updateCourtBody,
} from './courts.validation';

type H<B = undefined, Q = undefined, P = undefined> = RouteHandler<B, Q, P>;
type Id = typeof idParams;

export const courtsController = {
  types: (async (_i, req, res) => sendOk(res, await courtsService.types(actorOf(req)))) satisfies H,
  list: (async ({ query }, req, res) => {
    const r = await courtsService.list(actorOf(req), query);
    sendOk(res, r.items, r.meta);
  }) satisfies H<undefined, typeof listCourtsQuery>,
  get: (async ({ params }, req, res) => sendOk(res, await courtsService.get(actorOf(req), params.id))) satisfies H<undefined, undefined, Id>,
  create: (async ({ body }, req, res) => sendCreated(res, await courtsService.create(actorOf(req), body))) satisfies H<typeof createCourtBody>,
  update: (async ({ params, body }, req, res) =>
    sendOk(res, await courtsService.update(actorOf(req), params.id, body))) satisfies H<typeof updateCourtBody, undefined, Id>,
  addLocation: (async ({ params, body }, req, res) =>
    sendCreated(res, await courtsService.addLocation(actorOf(req), params.id, body))) satisfies H<typeof createLocationBody, undefined, Id>,
  addCourtroom: (async ({ params, body }, req, res) =>
    sendCreated(res, await courtsService.addCourtroom(actorOf(req), params.locationId, body))) satisfies H<
    typeof createCourtroomBody,
    undefined,
    typeof locationParams
  >,
};
