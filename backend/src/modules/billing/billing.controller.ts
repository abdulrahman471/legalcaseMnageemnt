import { actorOf } from '../../shared/http/context';
import { sendCreated, sendOk } from '../../shared/http/response';
import type { RouteHandler } from '../../shared/http/router';
import type { idParams } from '../../shared/validation';
import { billingService } from './billing.service';
import type {
  addLineBody,
  attachItemsBody,
  billingSettingsBody,
  clientParams,
  createInvoiceBody,
  exportInvoicesQuery,
  issueInvoiceBody,
  lineParams,
  listInvoicesQuery,
  reasonBody,
  recordPaymentBody,
  updateInvoiceBody,
  updateLineBody,
} from './billing.validation';

type H<B = undefined, Q = undefined, P = undefined> = RouteHandler<B, Q, P>;
type Id = typeof idParams;
type Line = typeof lineParams;

export const billingController = {
  getSettings: (async (_i, req, res) => sendOk(res, await billingService.getSettings(actorOf(req)))) satisfies H,
  updateSettings: (async ({ body }, req, res) => sendOk(res, await billingService.updateSettings(actorOf(req), body))) satisfies H<typeof billingSettingsBody>,
  summary: (async (_i, req, res) => sendOk(res, await billingService.summary(actorOf(req)))) satisfies H,
  statement: (async ({ params }, req, res) => sendOk(res, await billingService.statement(actorOf(req), params.clientId))) satisfies H<undefined, undefined, typeof clientParams>,

  list: (async ({ query }, req, res) => {
    const { data, meta } = await billingService.list(actorOf(req), query);
    sendOk(res, data, meta);
  }) satisfies H<undefined, typeof listInvoicesQuery, undefined>,
  exportCsv: (async ({ query }, req, res) => {
    const csv = await billingService.exportCsv(actorOf(req), query);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="invoices.csv"');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(`\uFEFF${csv}`); // BOM so Excel reads ₹ and Indian names correctly
  }) satisfies H<undefined, typeof exportInvoicesQuery, undefined>,
  get: (async ({ params }, req, res) => sendOk(res, await billingService.get(actorOf(req), params.id))) satisfies H<undefined, undefined, Id>,
  create: (async ({ body }, req, res) => sendCreated(res, await billingService.create(actorOf(req), body))) satisfies H<typeof createInvoiceBody>,
  update: (async ({ params, body }, req, res) => sendOk(res, await billingService.update(actorOf(req), params.id, body))) satisfies H<typeof updateInvoiceBody, undefined, Id>,
  unbilled: (async ({ params }, req, res) => sendOk(res, await billingService.unbilled(actorOf(req), params.id))) satisfies H<undefined, undefined, Id>,
  attach: (async ({ params, body }, req, res) => sendOk(res, await billingService.attach(actorOf(req), params.id, body))) satisfies H<typeof attachItemsBody, undefined, Id>,
  addLine: (async ({ params, body }, req, res) => sendCreated(res, await billingService.addLine(actorOf(req), params.id, body))) satisfies H<typeof addLineBody, undefined, Id>,
  updateLine: (async ({ params, body }, req, res) => sendOk(res, await billingService.updateLine(actorOf(req), params.id, params.lineId, body))) satisfies H<
    typeof updateLineBody,
    undefined,
    Line
  >,
  removeLine: (async ({ params }, req, res) => sendOk(res, await billingService.removeLine(actorOf(req), params.id, params.lineId))) satisfies H<undefined, undefined, Line>,
  issue: (async ({ params, body }, req, res) => sendOk(res, await billingService.issue(actorOf(req), params.id, body))) satisfies H<typeof issueInvoiceBody, undefined, Id>,
  cancel: (async ({ params, body }, req, res) => sendOk(res, await billingService.cancel(actorOf(req), params.id, body))) satisfies H<typeof reasonBody, undefined, Id>,
  recordPayment: (async ({ params, body }, req, res) => sendCreated(res, await billingService.recordPayment(actorOf(req), params.id, body))) satisfies H<
    typeof recordPaymentBody,
    undefined,
    Id
  >,
  voidPayment: (async ({ params, body }, req, res) => sendOk(res, await billingService.voidPayment(actorOf(req), params.id, body))) satisfies H<typeof reasonBody, undefined, Id>,
};
