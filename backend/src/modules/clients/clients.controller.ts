import { actorOf } from '../../shared/http/context';
import { sendCreated, sendOk } from '../../shared/http/response';
import type { RouteHandler } from '../../shared/http/router';
import type { idParams } from '../../shared/validation';
import { clientsService } from './clients.service';
import type {
  contactBody,
  contactParams,
  createClientBody,
  duplicateCheckBody,
  listClientsQuery,
  updateClientBody,
} from './clients.validation';

type H<B = undefined, Q = undefined, P = undefined> = RouteHandler<B, Q, P>;
type Id = typeof idParams;

export const clientsController = {
  list: (async ({ query }, req, res) => {
    const r = await clientsService.list(actorOf(req), query);
    sendOk(res, r.items, r.meta);
  }) satisfies H<undefined, typeof listClientsQuery>,
  get: (async ({ params }, req, res) =>
    sendOk(res, await clientsService.get(actorOf(req), params.id))) satisfies H<undefined, undefined, Id>,
  create: (async ({ body }, req, res) =>
    sendCreated(res, await clientsService.create(actorOf(req), body))) satisfies H<typeof createClientBody>,
  update: (async ({ params, body }, req, res) =>
    sendOk(res, await clientsService.update(actorOf(req), params.id, body))) satisfies H<
    typeof updateClientBody,
    undefined,
    Id
  >,
  archive: (async ({ params }, req, res) =>
    sendOk(res, await clientsService.archive(actorOf(req), params.id))) satisfies H<undefined, undefined, Id>,
  restore: (async ({ params }, req, res) =>
    sendOk(res, await clientsService.restore(actorOf(req), params.id))) satisfies H<undefined, undefined, Id>,
  duplicateCheck: (async ({ body }, req, res) =>
    sendOk(res, await clientsService.duplicateCheck(actorOf(req), body))) satisfies H<
    typeof duplicateCheckBody
  >,
  revealPii: (async ({ params }, req, res) => {
    const revealed = await clientsService.revealPii(actorOf(req), params.id);
    // The full identifier must not be kept by browsers or intermediate caches.
    res.setHeader('Cache-Control', 'no-store, private');
    sendOk(res, revealed);
  }) satisfies H<
    undefined,
    undefined,
    Id
  >,
  addContact: (async ({ params, body }, req, res) =>
    sendCreated(res, await clientsService.addContact(actorOf(req), params.id, body))) satisfies H<
    typeof contactBody,
    undefined,
    Id
  >,
  updateContact: (async ({ params, body }, req, res) =>
    sendOk(
      res,
      await clientsService.updateContact(actorOf(req), params.id, params.contactId, body),
    )) satisfies H<typeof contactBody, undefined, typeof contactParams>,
  removeContact: (async ({ params }, req, res) =>
    sendOk(res, await clientsService.removeContact(actorOf(req), params.id, params.contactId))) satisfies H<
    undefined,
    undefined,
    typeof contactParams
  >,
};
