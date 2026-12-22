import { actorOf } from '../../shared/http/context';
import { sendCreated, sendOk } from '../../shared/http/response';
import type { RouteHandler } from '../../shared/http/router';
import type { idParams } from '../../shared/validation';
import { lawyersService } from './lawyers.service';
import type {
  createLawyerBody,
  createStaffBody,
  handoverBody,
  handoverPreviewQuery,
  listLawyersQuery,
  listStaffQuery,
  updateLawyerBody,
  updateStaffBody,
} from './lawyers.validation';

type H<B = undefined, Q = undefined, P = undefined> = RouteHandler<B, Q, P>;
type Id = typeof idParams;

export const lawyersController = {
  list: (async ({ query }, req, res) => sendOk(res, await lawyersService.list(actorOf(req), query))) satisfies H<undefined, typeof listLawyersQuery>,
  get: (async ({ params }, req, res) => sendOk(res, await lawyersService.get(actorOf(req), params.id))) satisfies H<undefined, undefined, Id>,
  create: (async ({ body }, req, res) => sendCreated(res, await lawyersService.create(actorOf(req), body))) satisfies H<typeof createLawyerBody>,
  update: (async ({ params, body }, req, res) =>
    sendOk(res, await lawyersService.update(actorOf(req), params.id, body))) satisfies H<typeof updateLawyerBody, undefined, Id>,
  listStaff: (async ({ query }, req, res) =>
    sendOk(res, await lawyersService.listStaff(actorOf(req), query.includeInactive ?? false))) satisfies H<undefined, typeof listStaffQuery>,
  createStaff: (async ({ body }, req, res) => sendCreated(res, await lawyersService.createStaff(actorOf(req), body))) satisfies H<typeof createStaffBody>,
  updateStaff: (async ({ params, body }, req, res) =>
    sendOk(res, await lawyersService.updateStaff(actorOf(req), params.id, body))) satisfies H<typeof updateStaffBody, undefined, Id>,
  handoverPreview: (async ({ params, query }, req, res) =>
    sendOk(res, await lawyersService.handoverPreview(actorOf(req), params.id, query.toLawyerId ?? undefined))) satisfies H<undefined, typeof handoverPreviewQuery, Id>,
  handover: (async ({ params, body }, req, res) =>
    sendOk(res, await lawyersService.handover(actorOf(req), params.id, body))) satisfies H<typeof handoverBody, undefined, Id>,
};
