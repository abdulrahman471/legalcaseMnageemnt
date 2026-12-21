import { createModuleRouter } from '../../shared/http/router';
import { idParams } from '../../shared/validation';
import { notificationsController } from './notifications.controller';
import { listNotificationsQuery } from './notifications.validation';

const r = createModuleRouter('/notifications', 'Notifications');

// Scoped to the signed-in member: no extra permission needed, never exposes others' notifications.
r.get('/', { summary: 'List my notifications', query: listNotificationsQuery }, notificationsController.list);
r.patch('/read-all', { summary: 'Mark all my notifications read' }, notificationsController.markAllRead);
r.patch('/:id/read', { summary: 'Mark one notification read', params: idParams }, notificationsController.markRead);

export const notificationsRouter = r.router;
