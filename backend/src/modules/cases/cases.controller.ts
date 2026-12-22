import { actorOf } from '../../shared/http/context';
import { sendCreated, sendOk } from '../../shared/http/response';
import type { RouteHandler } from '../../shared/http/router';
import type { idParams } from '../../shared/validation';
import { casesService as s } from './cases.service';
import type {
  assignLawyerBody,
  assignmentParams,
  changeStageBody,
  changeStatusBody,
  createCaseBody,
  duplicateCheckBody,
  eventsQuery,
  listCasesQuery,
  partyBody,
  partyParams,
  referenceBody,
  referenceParams,
  updateCaseBody,
} from './cases.validation';

type H<B = undefined, Q = undefined, P = undefined> = RouteHandler<B, Q, P>;
type Id = typeof idParams;

export const casesController = {
  list: (async ({ query }, req, res) => {
    const r = await s.list(actorOf(req), query);
    sendOk(res, r.items, r.meta);
  }) satisfies H<undefined, typeof listCasesQuery>,
  get: (async ({ params }, req, res) => sendOk(res, await s.get(actorOf(req), params.id))) satisfies H<undefined, undefined, Id>,
  duplicateCheck: (async ({ body }, req, res) => sendOk(res, await s.duplicateCheck(actorOf(req), body))) satisfies H<typeof duplicateCheckBody>,
  create: (async ({ body }, req, res) => sendCreated(res, await s.create(actorOf(req), body))) satisfies H<typeof createCaseBody>,
  update: (async ({ params, body }, req, res) => sendOk(res, await s.update(actorOf(req), params.id, body))) satisfies H<
    typeof updateCaseBody,
    undefined,
    Id
  >,
  closureCheck: (async ({ params }, req, res) => sendOk(res, await s.closureCheck(actorOf(req), params.id))) satisfies H<undefined, undefined, Id>,
  changeStatus: (async ({ params, body }, req, res) => sendOk(res, await s.changeStatus(actorOf(req), params.id, body))) satisfies H<
    typeof changeStatusBody,
    undefined,
    Id
  >,
  changeStage: (async ({ params, body }, req, res) => sendOk(res, await s.changeStage(actorOf(req), params.id, body.stage))) satisfies H<
    typeof changeStageBody,
    undefined,
    Id
  >,
  archive: (async ({ params }, req, res) => sendOk(res, await s.archive(actorOf(req), params.id))) satisfies H<undefined, undefined, Id>,
  restore: (async ({ params }, req, res) => sendOk(res, await s.restore(actorOf(req), params.id))) satisfies H<undefined, undefined, Id>,

  listParties: (async ({ params }, req, res) => sendOk(res, await s.listParties(actorOf(req), params.id))) satisfies H<undefined, undefined, Id>,
  addParty: (async ({ params, body }, req, res) => sendCreated(res, await s.addParty(actorOf(req), params.id, body))) satisfies H<
    typeof partyBody,
    undefined,
    Id
  >,
  updateParty: (async ({ params, body }, req, res) =>
    sendOk(res, await s.updateParty(actorOf(req), params.id, params.partyId, body))) satisfies H<typeof partyBody, undefined, typeof partyParams>,
  removeParty: (async ({ params }, req, res) => sendOk(res, await s.removeParty(actorOf(req), params.id, params.partyId))) satisfies H<
    undefined,
    undefined,
    typeof partyParams
  >,

  listAssignments: (async ({ params }, req, res) => sendOk(res, await s.listAssignments(actorOf(req), params.id))) satisfies H<
    undefined,
    undefined,
    Id
  >,
  assignLawyer: (async ({ params, body }, req, res) => sendCreated(res, await s.assignLawyer(actorOf(req), params.id, body))) satisfies H<
    typeof assignLawyerBody,
    undefined,
    Id
  >,
  unassignLawyer: (async ({ params }, req, res) =>
    sendOk(res, await s.unassignLawyer(actorOf(req), params.id, params.assignmentId))) satisfies H<undefined, undefined, typeof assignmentParams>,

  listReferences: (async ({ params }, req, res) => sendOk(res, await s.listReferences(actorOf(req), params.id))) satisfies H<
    undefined,
    undefined,
    Id
  >,
  addReference: (async ({ params, body }, req, res) => sendCreated(res, await s.addReference(actorOf(req), params.id, body))) satisfies H<
    typeof referenceBody,
    undefined,
    Id
  >,
  removeReference: (async ({ params }, req, res) =>
    sendOk(res, await s.removeReference(actorOf(req), params.id, params.referenceId))) satisfies H<undefined, undefined, typeof referenceParams>,

  events: (async ({ params, query }, req, res) => {
    const r = await s.events(actorOf(req), params.id, query);
    sendOk(res, r.items, r.meta);
  }) satisfies H<undefined, typeof eventsQuery, Id>,
};
