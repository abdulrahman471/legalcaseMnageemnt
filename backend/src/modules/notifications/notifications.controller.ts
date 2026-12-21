import { actorOf } from '../../shared/http/context';
import { sendOk } from '../../shared/http/response';
import type { RouteHandler } from '../../shared/http/router';
import type { idParams } from '../../shared/validation';
import { notificationsService } from './notifications.service';
import type { listNotificationsQuery } from './notifications.validation';

export const notificationsController = {
  list: (async ({ query }, req, res) => {
    const { items, unread } = await notificationsService.list(actorOf(req), query);
    sendOk(res, items, { unread });
  }) satisfies RouteHandler<undefined, typeof listNotificationsQuery, undefined>,

  markRead: (async ({ params }, req, res) => {
    sendOk(res, await notificationsService.markRead(actorOf(req), params.id));
  }) satisfies RouteHandler<undefined, undefined, typeof idParams>,

  markAllRead: (async (_input, req, res) => {
    sendOk(res, await notificationsService.markAllRead(actorOf(req)));
  }) satisfies RouteHandler<undefined, undefined, undefined>,
};
