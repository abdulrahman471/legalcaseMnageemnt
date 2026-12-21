import { actorOf } from '../../shared/http/context';
import { sendCreated, sendOk } from '../../shared/http/response';
import type { RouteHandler } from '../../shared/http/router';
import type { idParams } from '../../shared/validation';
import { notesService } from './notes.service';
import type { createNoteBody, updateNoteBody } from './notes.validation';

type H<B = undefined, Q = undefined, P = undefined> = RouteHandler<B, Q, P>;
type Id = typeof idParams;

export const notesController = {
  listForCase: (async ({ params }, req, res) => sendOk(res, await notesService.listForCase(actorOf(req), params.id))) satisfies H<
    undefined,
    undefined,
    Id
  >,
  create: (async ({ params, body }, req, res) => sendCreated(res, await notesService.create(actorOf(req), params.id, body))) satisfies H<
    typeof createNoteBody,
    undefined,
    Id
  >,
  update: (async ({ params, body }, req, res) => sendOk(res, await notesService.update(actorOf(req), params.id, body))) satisfies H<
    typeof updateNoteBody,
    undefined,
    Id
  >,
  remove: (async ({ params }, req, res) => sendOk(res, await notesService.remove(actorOf(req), params.id))) satisfies H<undefined, undefined, Id>,
};
