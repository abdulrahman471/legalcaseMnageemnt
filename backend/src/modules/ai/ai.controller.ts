import { actorOf } from '../../shared/http/context';
import { sendOk } from '../../shared/http/response';
import type { RouteHandler } from '../../shared/http/router';
import type { idParams } from '../../shared/validation';
import { aiService } from './ai.service';
import type { aiSettingsBody, draftBody } from './ai.validation';

type H<B = undefined, Q = undefined, P = undefined> = RouteHandler<B, Q, P>;

export const aiController = {
  status: (async (_input, req, res) => sendOk(res, await aiService.status(actorOf(req)))) satisfies H,
  updateSettings: (async ({ body }, req, res) => sendOk(res, await aiService.updateSettings(actorOf(req), body))) satisfies H<typeof aiSettingsBody>,
  draft: (async ({ params, body }, req, res) => {
    // Drafts are confidential and short-lived: never cache them anywhere.
    res.setHeader('Cache-Control', 'no-store');
    sendOk(res, await aiService.draft(actorOf(req), params.id, body));
  }) satisfies H<typeof draftBody, undefined, typeof idParams>,
};
