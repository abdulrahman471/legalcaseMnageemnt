import { actorOf } from '../../shared/http/context';
import { sendOk } from '../../shared/http/response';
import { attachmentDisposition } from '../../shared/security/file-validation';
import type { RouteHandler } from '../../shared/http/router';
import { organizationsService } from './organizations.service';
import type { updateOrganizationBody } from './organizations.validation';

export const organizationsController = {
  access: (async (_i, req, res) =>
    sendOk(res, organizationsService.myAccess(actorOf(req)))) satisfies RouteHandler<
    undefined,
    undefined,
    undefined
  >,
  current: (async (_i, req, res) =>
    sendOk(res, await organizationsService.current(actorOf(req)))) satisfies RouteHandler<
    undefined,
    undefined,
    undefined
  >,
  integrations: (async (_i, req, res) =>
    sendOk(res, await organizationsService.integrations(actorOf(req)))) satisfies RouteHandler<
    undefined,
    undefined,
    undefined
  >,
  /** A file download, not the JSON envelope: attachment, never cached, never sniffed. */
  exportData: (async (_i, req, res) => {
    const { filename, body } = await organizationsService.exportData(actorOf(req));
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', attachmentDisposition(filename));
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(200).send(body);
  }) satisfies RouteHandler<undefined, undefined, undefined>,
  update: (async ({ body }, req, res) =>
    sendOk(res, await organizationsService.update(actorOf(req), body))) satisfies RouteHandler<
    typeof updateOrganizationBody,
    undefined,
    undefined
  >,
};
