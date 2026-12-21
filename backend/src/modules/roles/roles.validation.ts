import { z } from 'zod';
import { PERMISSION_KEYS, type PermissionKey } from '@lexflow/shared';
import { optionalText, text } from '../../shared/validation';

const permissionKey = z.enum(PERMISSION_KEYS as [PermissionKey, ...PermissionKey[]]);

export const createRoleBody = z.object({
  name: text(80, 2),
  description: optionalText(300),
  permissions: z.array(permissionKey).max(100).default([]),
});
export type CreateRoleBody = z.infer<typeof createRoleBody>;

export const setRolePermissionsBody = z.object({
  permissions: z.array(permissionKey).max(100),
});
export type SetRolePermissionsBody = z.infer<typeof setRolePermissionsBody>;
