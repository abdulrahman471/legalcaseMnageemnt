import { z } from 'zod';
import { optionalDateTime, optionalUuid, paginationQuery, searchQuery } from '../../shared/validation';

export const listAuditLogsQuery = paginationQuery(['createdAt'], 'createdAt').extend({
  actorUserId: optionalUuid(),
  resourceType: z.string().trim().max(60).optional(),
  resourceId: optionalUuid(),
  action: searchQuery(),
  from: optionalDateTime(),
  to: optionalDateTime(),
});
export type ListAuditLogsQuery = z.infer<typeof listAuditLogsQuery>;
