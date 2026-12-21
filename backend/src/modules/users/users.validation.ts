import { z } from 'zod';
import { MEMBERSHIP_STATUSES } from '@lexflow/shared';
import { paginationQuery, searchQuery, text, uuid } from '../../shared/validation';
import { email } from '../auth/auth.validation';

export const listMembersQuery = paginationQuery(['fullName', 'createdAt', 'joinedAt'], 'fullName').extend({
  search: searchQuery(),
  status: z.enum(MEMBERSHIP_STATUSES).optional(),
  roleKey: z.string().trim().max(40).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  sortOrder: z.enum(['asc', 'desc']).default('asc'),
});
export type ListMembersQuery = z.infer<typeof listMembersQuery>;

export const inviteMemberBody = z.object({
  email: email(),
  fullName: text(120, 2).optional(),
  roleId: uuid(),
});
export type InviteMemberBody = z.infer<typeof inviteMemberBody>;

export const changeRoleBody = z.object({ roleId: uuid() });
export const changeStatusBody = z.object({ status: z.enum(['ACTIVE', 'SUSPENDED']) });
