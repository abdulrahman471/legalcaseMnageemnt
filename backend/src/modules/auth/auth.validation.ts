import { z } from 'zod';
import { PASSWORD_POLICY } from '@lexflow/shared';
import { optionalPhone, text, uuid } from '../../shared/validation';

export const email = () => z.string().trim().toLowerCase().max(254).pipe(z.email({ message: 'Must be a valid email' }));

export const strongPassword = () =>
  z
    .string()
    .min(PASSWORD_POLICY.minLength, PASSWORD_POLICY.description)
    .max(PASSWORD_POLICY.maxLength)
    .regex(PASSWORD_POLICY.pattern, PASSWORD_POLICY.description);

export const registerBody = z.object({
  fullName: text(120, 2),
  email: email(),
  password: strongPassword(),
  organizationName: text(160, 2),
  phone: optionalPhone(),
});
export type RegisterBody = z.infer<typeof registerBody>;

export const loginBody = z.object({
  email: email(),
  password: z.string().min(1, 'Required').max(PASSWORD_POLICY.maxLength),
});
export type LoginBody = z.infer<typeof loginBody>;

export const tokenBody = z.object({ token: z.string().min(20).max(200) });

export const forgotPasswordBody = z.object({ email: email() });

export const resetPasswordBody = z.object({ token: z.string().min(20).max(200), password: strongPassword() });

export const changePasswordBody = z.object({
  currentPassword: z.string().min(1).max(PASSWORD_POLICY.maxLength),
  newPassword: strongPassword(),
});

export const updateProfileBody = z.object({
  fullName: text(120, 2).optional(),
  phone: optionalPhone(),
});
export type UpdateProfileBody = z.infer<typeof updateProfileBody>;

export const switchOrganizationBody = z.object({ organizationId: uuid() });

export const acceptInviteBody = z.object({
  token: z.string().min(20).max(200),
  fullName: text(120, 2).optional(),
  password: z.string().min(1).max(PASSWORD_POLICY.maxLength),
});
export type AcceptInviteBody = z.infer<typeof acceptInviteBody>;

export const inviteTokenParams = z.object({ token: z.string().min(20).max(200) });
