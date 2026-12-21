import { z } from 'zod';
import { booleanQuery } from '../../shared/validation';

export const listNotificationsQuery = z.object({
  unreadOnly: booleanQuery(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type ListNotificationsQuery = z.infer<typeof listNotificationsQuery>;
