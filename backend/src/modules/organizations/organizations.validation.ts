import { z } from 'zod';
import { optionalEmail, optionalPhone, optionalText, text } from '../../shared/validation';

export const updateOrganizationBody = z.object({
  name: text(160, 2).optional(),
  email: optionalEmail(),
  phone: optionalPhone(),
  address: optionalText(400),
  city: optionalText(80),
  state: optionalText(80),
  caseRefPrefix: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{1,10}$/, 'Use 1-10 letters or digits')
    .optional(),
});
export type UpdateOrganizationBody = z.infer<typeof updateOrganizationBody>;
