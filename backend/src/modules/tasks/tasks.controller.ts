import { actorOf } from '../../shared/http/context';
import { sendCreated, sendOk } from '../../shared/http/response';
import type { RouteHandler } from '../../shared/http/router';
import type { idParams } from '../../shared/validation';
import { tasksService as s } from './tasks.service';
import type {
  boardQuery,
  commentBody,
  createTaskBody,
  dependencyBody,
  dependencyParams,
  listTasksQuery,
  moveTaskBody,
  updateTaskBody,
} from './tasks.validation';

type H<B = undefined, Q = undefined, P = undefined> = RouteHandler<B, Q, P>;
type Id = typeof idParams;

export const tasksController = {
  list: (async ({ query }, req, res) => {
    const r = await s.list(actorOf(req), query);
    sendOk(res, r.items, r.meta);
  }) satisfies H<undefined, typeof listTasksQuery>,
  board: (async ({ query }, req, res) => sendOk(res, await s.board(actorOf(req), query))) satisfies H<undefined, typeof boardQuery>,
  get: (async ({ params }, req, res) => sendOk(res, await s.get(actorOf(req), params.id))) satisfies H<undefined, undefined, Id>,
  create: (async ({ body }, req, res) => sendCreated(res, await s.create(actorOf(req), body))) satisfies H<typeof createTaskBody>,
  update: (async ({ params, body }, req, res) => sendOk(res, await s.update(actorOf(req), params.id, body))) satisfies H<
    typeof updateTaskBody,
    undefined,
    Id
  >,
  move: (async ({ params, body }, req, res) => sendOk(res, await s.move(actorOf(req), params.id, body))) satisfies H<
    typeof moveTaskBody,
    undefined,
    Id
  >,
  remove: (async ({ params }, req, res) => sendOk(res, await s.remove(actorOf(req), params.id))) satisfies H<undefined, undefined, Id>,
  addDependency: (async ({ params, body }, req, res) =>
    sendCreated(res, await s.addDependency(actorOf(req), params.id, body.dependsOnTaskId))) satisfies H<typeof dependencyBody, undefined, Id>,
  removeDependency: (async ({ params }, req, res) =>
    sendOk(res, await s.removeDependency(actorOf(req), params.id, params.dependencyId))) satisfies H<undefined, undefined, typeof dependencyParams>,
  addComment: (async ({ params, body }, req, res) => sendCreated(res, await s.addComment(actorOf(req), params.id, body.body))) satisfies H<
    typeof commentBody,
    undefined,
    Id
  >,
};
