import { withTenant, type TenantScope } from '../../shared/db/prisma';
import { notFound } from '../../shared/errors';
import type { Actor } from '../../shared/http/context';
import { notificationsRepository } from './notifications.repository';
import type { NotificationInput } from './notifications.types';
import type { ListNotificationsQuery } from './notifications.validation';

/**
 * In-app notifications. Release 1 writes them synchronously inside the triggering transaction;
 * Release 2 adds BullMQ reminders and email delivery preferences.
 */
export const notificationsService = {
  /** Notifies a member about something another member did (never notifies the actor themself). */
  async notify(scope: TenantScope, actorUserId: string, input: NotificationInput): Promise<void> {
    if (input.userId === actorUserId) return;
    await notificationsRepository.create(scope, input);
  },

  list: (actor: Actor, q: ListNotificationsQuery) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const [items, unread] = await Promise.all([
        notificationsRepository.listForUser(scope, actor.auth.userId, q.unreadOnly, q.limit),
        notificationsRepository.unreadCount(scope, actor.auth.userId),
      ]);
      return { items, unread };
    }),

  markRead: (actor: Actor, id: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      // Only the recipient can see or mark their notification; anything else is 404.
      if (!(await notificationsRepository.exists(scope, actor.auth.userId, id))) throw notFound('Notification');
      await notificationsRepository.markRead(scope, actor.auth.userId, id);
      return { id };
    }),

  markAllRead: (actor: Actor) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const result = await notificationsRepository.markAllRead(scope, actor.auth.userId);
      return { updated: result.count };
    }),
};
