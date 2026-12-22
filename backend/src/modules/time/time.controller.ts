import { actorOf } from '../../shared/http/context';
import { sendCreated, sendOk } from '../../shared/http/response';
import type { RouteHandler } from '../../shared/http/router';
import type { idParams } from '../../shared/validation';
import { timeService } from './time.service';
import type { createExpenseBody, createTimeEntryBody, listExpensesQuery, listTimeQuery, updateExpenseBody, updateTimeEntryBody } from './time.validation';

type H<B = undefined, Q = undefined, P = undefined> = RouteHandler<B, Q, P>;
type Id = typeof idParams;

export const timeController = {
  listTime: (async ({ query }, req, res) => {
    const { data, meta } = await timeService.listTime(actorOf(req), query);
    sendOk(res, data, meta);
  }) satisfies H<undefined, typeof listTimeQuery, undefined>,
  getTime: (async ({ params }, req, res) => sendOk(res, await timeService.getTime(actorOf(req), params.id))) satisfies H<undefined, undefined, Id>,
  createTime: (async ({ body }, req, res) => sendCreated(res, await timeService.createTime(actorOf(req), body))) satisfies H<typeof createTimeEntryBody>,
  updateTime: (async ({ params, body }, req, res) => sendOk(res, await timeService.updateTime(actorOf(req), params.id, body))) satisfies H<
    typeof updateTimeEntryBody,
    undefined,
    Id
  >,
  deleteTime: (async ({ params }, req, res) => sendOk(res, await timeService.deleteTime(actorOf(req), params.id))) satisfies H<undefined, undefined, Id>,

  listExpenses: (async ({ query }, req, res) => {
    const { data, meta } = await timeService.listExpenses(actorOf(req), query);
    sendOk(res, data, meta);
  }) satisfies H<undefined, typeof listExpensesQuery, undefined>,
  createExpense: (async ({ body }, req, res) => sendCreated(res, await timeService.createExpense(actorOf(req), body))) satisfies H<typeof createExpenseBody>,
  updateExpense: (async ({ params, body }, req, res) => sendOk(res, await timeService.updateExpense(actorOf(req), params.id, body))) satisfies H<
    typeof updateExpenseBody,
    undefined,
    Id
  >,
  deleteExpense: (async ({ params }, req, res) => sendOk(res, await timeService.deleteExpense(actorOf(req), params.id))) satisfies H<undefined, undefined, Id>,
};
