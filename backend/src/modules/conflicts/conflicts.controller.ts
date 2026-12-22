import { actorOf } from '../../shared/http/context';
import { sendOk } from '../../shared/http/response';
import type { RouteHandler } from '../../shared/http/router';
import { conflictsService } from './conflicts.service';
import type { conflictCheckBody } from './conflicts.validation';

export const conflictsController = {
  check: (async ({ body }, req, res) => sendOk(res, await conflictsService.check(actorOf(req), body))) satisfies RouteHandler<
    typeof conflictCheckBody,
    undefined,
    undefined
  >,
};
