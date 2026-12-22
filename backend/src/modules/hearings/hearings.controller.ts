import { actorOf } from '../../shared/http/context';
import { sendCreated, sendOk } from '../../shared/http/response';
import type { RouteHandler } from '../../shared/http/router';
import { attachmentDisposition } from '../../shared/security/file-validation';
import type { idParams } from '../../shared/validation';
import { hearingsService as s } from './hearings.service';
import type {
  attendanceBody,
  calendarExportQuery,
  calendarQuery,
  cancelBody,
  conflictsQuery,
  createHearingBody,
  listHearingsQuery,
  outcomeBody,
  participantBody,
  participantParams,
  updateHearingBody,
} from './hearings.validation';

type H<B = undefined, Q = undefined, P = undefined> = RouteHandler<B, Q, P>;
type Id = typeof idParams;
type PId = typeof participantParams;

export const hearingsController = {
  list: (async ({ query }, req, res) => {
    const r = await s.list(actorOf(req), query);
    sendOk(res, r.items, r.meta);
  }) satisfies H<undefined, typeof listHearingsQuery>,
  calendarIcs: (async ({ query }, req, res) => {
    const { filename, body } = await s.calendarIcs(actorOf(req), query);
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', attachmentDisposition(filename));
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(body);
  }) satisfies H<undefined, typeof calendarExportQuery>,
  calendar: (async ({ query }, req, res) => sendOk(res, await s.calendar(actorOf(req), query))) satisfies H<undefined, typeof calendarQuery>,
  conflicts: (async ({ query }, req, res) => sendOk(res, await s.conflicts(actorOf(req), query))) satisfies H<undefined, typeof conflictsQuery>,
  get: (async ({ params }, req, res) => sendOk(res, await s.get(actorOf(req), params.id))) satisfies H<undefined, undefined, Id>,
  create: (async ({ body }, req, res) => sendCreated(res, await s.create(actorOf(req), body))) satisfies H<typeof createHearingBody>,
  update: (async ({ params, body }, req, res) => sendOk(res, await s.update(actorOf(req), params.id, body))) satisfies H<
    typeof updateHearingBody,
    undefined,
    Id
  >,
  outcome: (async ({ params, body }, req, res) => sendOk(res, await s.recordOutcome(actorOf(req), params.id, body))) satisfies H<
    typeof outcomeBody,
    undefined,
    Id
  >,
  cancel: (async ({ params, body }, req, res) => sendOk(res, await s.cancel(actorOf(req), params.id, body.reason))) satisfies H<
    typeof cancelBody,
    undefined,
    Id
  >,
  addParticipant: (async ({ params, body }, req, res) =>
    sendCreated(res, await s.addParticipant(actorOf(req), params.id, body))) satisfies H<typeof participantBody, undefined, Id>,
  setAttendance: (async ({ params, body }, req, res) =>
    sendOk(res, await s.setAttendance(actorOf(req), params.id, params.participantId, body.attended))) satisfies H<
    typeof attendanceBody,
    undefined,
    PId
  >,
  removeParticipant: (async ({ params }, req, res) =>
    sendOk(res, await s.removeParticipant(actorOf(req), params.id, params.participantId))) satisfies H<undefined, undefined, PId>,
};
