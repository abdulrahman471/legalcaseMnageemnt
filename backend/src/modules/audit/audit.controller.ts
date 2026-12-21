import { actorOf } from '../../shared/http/context';
import { sendOk } from '../../shared/http/response';
import type { RouteHandler } from '../../shared/http/router';
import { auditService } from './audit.service';
import type { listAuditLogsQuery } from './audit.validation';

export const auditController = {
  list: (async ({ query }, req, res) => {
    const result = await auditService.list(actorOf(req), query);
    sendOk(res, result.items, result.meta);
  }) satisfies RouteHandler<undefined, typeof listAuditLogsQuery, undefined>,

  resourceTypes: (async (_input, req, res) => {
    sendOk(res, await auditService.resourceTypes(actorOf(req)));
  }) satisfies RouteHandler<undefined, undefined, undefined>,
};
