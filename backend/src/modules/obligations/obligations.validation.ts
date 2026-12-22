import { OBLIGATION_KINDS, OBLIGATION_STATUSES } from '@lexflow/shared';
import { z } from 'zod';
import { booleanQuery, optionalText, optionalUuid, paginationQuery, text } from '../../shared/validation';

/** Court dates are calendar days: YYYY-MM-DD, stored as DATE. */
const isoDate = () =>
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
    .refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s), 'Not a real date')
    .transform((s) => new Date(`${s}T00:00:00Z`));
const optionalDate = () => isoDate().nullable().optional();

export const createObligationBody = z
  .object({
    kind: z.enum(OBLIGATION_KINDS),
    title: text(300),
    details: optionalText(4000),
    reference: optionalText(100),
    hearingId: optionalUuid(),
    directedOn: optionalDate(),
    dueDate: optionalDate(),
    ownerId: optionalUuid(),
  })
  .strict();
export type CreateObligationBody = z.infer<typeof createObligationBody>;

export const updateObligationBody = z
  .object({
    kind: z.enum(OBLIGATION_KINDS).optional(),
    title: text(300).optional(),
    details: optionalText(4000),
    reference: optionalText(100),
    hearingId: optionalUuid(),
    directedOn: optionalDate(),
    dueDate: optionalDate(),
    ownerId: optionalUuid(),
    status: z.enum(OBLIGATION_STATUSES).optional(),
    resolutionNote: optionalText(2000),
    evidenceDocumentId: optionalUuid(),
  })
  .strict()
  .refine((b) => Object.values(b).some((v) => v !== undefined), { message: 'Nothing to change' });
export type UpdateObligationBody = z.infer<typeof updateObligationBody>;

export const listObligationsQuery = paginationQuery(['dueDate', 'createdAt', 'updatedAt'], 'dueDate').extend({
  status: z.enum(OBLIGATION_STATUSES).optional(),
  kind: z.enum(OBLIGATION_KINDS).optional(),
  /** Open or in progress (the default register view). */
  open: booleanQuery(),
  overdue: booleanQuery(),
  mine: booleanQuery(),
  caseId: optionalUuid(),
  /** The register reads soonest-due first. */
  sortOrder: z.enum(['asc', 'desc']).default('asc'),
});
export type ListObligationsQuery = z.infer<typeof listObligationsQuery>;
