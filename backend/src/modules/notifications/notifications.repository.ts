import type { TenantScope } from '../../shared/db/prisma';
import type { NotificationInput } from './notifications.types';

export const notificationsRepository = {
  create: (scope: TenantScope, input: NotificationInput) =>
    scope.db.notification.create({ data: { ...input, organizationId: scope.organizationId } }),

  listForUser: (scope: TenantScope, userId: string, unreadOnly: boolean | undefined, limit: number) =>
    scope.db.notification.findMany({
      where: { organizationId: scope.organizationId, userId, ...(unreadOnly ? { readAt: null } : {}) },
      orderBy: { createdAt: 'desc' },
      take: limit,
    }),

  unreadCount: (scope: TenantScope, userId: string) =>
    scope.db.notification.count({ where: { organizationId: scope.organizationId, userId, readAt: null } }),

  markRead: (scope: TenantScope, userId: string, id: string) =>
    scope.db.notification.updateMany({
      where: { id, organizationId: scope.organizationId, userId, readAt: null },
      data: { readAt: new Date() },
    }),

  exists: (scope: TenantScope, userId: string, id: string) =>
    scope.db.notification.findFirst({ where: { id, organizationId: scope.organizationId, userId }, select: { id: true } }),

  markAllRead: (scope: TenantScope, userId: string) =>
    scope.db.notification.updateMany({
      where: { organizationId: scope.organizationId, userId, readAt: null },
      data: { readAt: new Date() },
    }),
};
