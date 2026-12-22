import { z } from 'zod';
import { CLIENT_STATUSES, CLIENT_TYPES } from '@lexflow/shared';
import {
  booleanQuery,
  optionalEmail,
  optionalPhone,
  optionalText,
  paginationQuery,
  searchQuery,
  text,
  uuid,
} from '../../shared/validation';

const pan = () =>
  optionalText(10)
    .transform((v) => (v ? v.toUpperCase() : v))
    .refine((v) => !v || /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(v), 'PAN must look like ABCDE1234F');

const gstin = () =>
  optionalText(15)
    .transform((v) => (v ? v.toUpperCase() : v))
    .refine(
      (v) => !v || /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v),
      'GSTIN must be a valid 15-character GST number',
    );

const pincode = () =>
  optionalText(6).refine((v) => !v || /^[1-9]\d{5}$/.test(v), 'PIN code must be 6 digits');

const clientFields = {
  clientType: z.enum(CLIENT_TYPES),
  name: text(200, 2),
  email: optionalEmail(),
  phone: optionalPhone(),
  alternatePhone: optionalPhone(),
  address: optionalText(400),
  city: optionalText(80),
  state: optionalText(80),
  pincode: pincode(),
  pan: pan(),
  gstin: gstin(),
  occupation: optionalText(120),
  notes: optionalText(2000),
  consentRecorded: z.boolean().optional(),
};

export const createClientBody = z.object({
  ...clientFields,
  contacts: z
    .array(
      z.object({
        name: text(160, 2),
        designation: optionalText(120),
        email: optionalEmail(),
        phone: optionalPhone(),
        isPrimary: z.boolean().default(false),
      }),
    )
    .max(20)
    .default([]),
});
export type CreateClientBody = z.infer<typeof createClientBody>;

export const updateClientBody = z.object({
  ...clientFields,
  clientType: clientFields.clientType.optional(),
  name: clientFields.name.optional(),
  status: z.enum(CLIENT_STATUSES).optional(),
});
export type UpdateClientBody = z.infer<typeof updateClientBody>;

export const listClientsQuery = paginationQuery(['name', 'createdAt', 'updatedAt'], 'createdAt').extend({
  search: searchQuery(),
  clientType: z.enum(CLIENT_TYPES).optional(),
  status: z.enum(CLIENT_STATUSES).optional(),
  archived: booleanQuery(),
});
export type ListClientsQuery = z.infer<typeof listClientsQuery>;

export const contactBody = z.object({
  name: text(160, 2),
  designation: optionalText(120),
  email: optionalEmail(),
  phone: optionalPhone(),
  isPrimary: z.boolean().default(false),
});
export type ContactBody = z.infer<typeof contactBody>;

export const contactParams = z.object({ id: uuid(), contactId: uuid() });

/**
 * BL-R1-01 soft duplicate check, run while a client is being created or edited. POST (not GET) so a
 * PAN never appears in a URL, a proxy log or browser history.
 */
export const duplicateCheckBody = z
  .object({
    name: optionalText(200),
    email: optionalEmail(),
    phone: optionalPhone(),
    pan: pan(),
    excludeId: uuid().optional(),
  })
  .refine((b) => !!(b.name || b.email || b.phone || b.pan), {
    message: 'Give at least one of name, email, phone or PAN',
  });
export type DuplicateCheckBody = z.infer<typeof duplicateCheckBody>;
