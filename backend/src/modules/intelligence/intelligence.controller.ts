import { actorOf } from '../../shared/http/context';
import { sendCreated, sendOk } from '../../shared/http/response';
import type { RouteHandler } from '../../shared/http/router';
import type { idParams } from '../../shared/validation';
import { intelligenceService as s } from './intelligence.service';
import type { askBody, outputsQuery, reviewBody, searchBody } from './intelligence.validation';

type H<B = undefined, Q = undefined, P = undefined> = RouteHandler<B, Q, P>;

/** Responses quote document text: never cache them in the browser or a proxy. */
const noStore = (res: Parameters<H>[2]) => res.setHeader('Cache-Control', 'no-store');

export const intelligenceController = {
  extractionStatus: (async ({ params }, req, res) => sendOk(res, await s.extractionStatus(actorOf(req), params.id))) satisfies H<undefined, undefined, typeof idParams>,
  requestExtraction: (async ({ params }, req, res) => sendOk(res, await s.requestExtraction(actorOf(req), params.id))) satisfies H<
    undefined,
    undefined,
    typeof idParams
  >,
  search: (async ({ params, body }, req, res) => {
    noStore(res);
    sendOk(res, await s.search(actorOf(req), params.id, body));
  }) satisfies H<typeof searchBody, undefined, typeof idParams>,
  chronology: (async ({ params }, req, res) => {
    noStore(res);
    sendOk(res, await s.chronology(actorOf(req), params.id));
  }) satisfies H<undefined, undefined, typeof idParams>,
  gaps: (async ({ params }, req, res) => sendOk(res, await s.gaps(actorOf(req), params.id))) satisfies H<undefined, undefined, typeof idParams>,
  ask: (async ({ params, body }, req, res) => {
    noStore(res);
    sendCreated(res, await s.ask(actorOf(req), params.id, body));
  }) satisfies H<typeof askBody, undefined, typeof idParams>,
  listOutputs: (async ({ params, query }, req, res) => {
    noStore(res);
    sendOk(res, await s.listOutputs(actorOf(req), params.id, query));
  }) satisfies H<undefined, typeof outputsQuery, typeof idParams>,
  getOutput: (async ({ params }, req, res) => {
    noStore(res);
    sendOk(res, await s.getOutput(actorOf(req), params.id));
  }) satisfies H<undefined, undefined, typeof idParams>,
  reviewOutput: (async ({ params, body }, req, res) => {
    noStore(res);
    sendOk(res, await s.reviewOutput(actorOf(req), params.id, body));
  }) satisfies H<typeof reviewBody, undefined, typeof idParams>,
};
