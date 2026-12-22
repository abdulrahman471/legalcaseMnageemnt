import { OBLIGATION_KINDS, ORDER_PROPOSAL_KINDS } from '@lexflow/shared';
import { z } from 'zod';
import { isoDate, optionalText, text, uuid } from '../../shared/validation';

/** A calendar day kept as text (YYYY-MM-DD); rejects 2027-02-30. */
const dayString = () =>
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
    .refine(
      (s) =>
        !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s),
      'Not a real date',
    );

export const proposalsQuery = z
  .object({
    /** The date of the order, when the order text does not say "dated …" (used to count "within N days"). */
    orderDate: dayString().optional(),
  })
  .strict();
export type ProposalsQuery = z.infer<typeof proposalsQuery>;

/** Most duties created in one go from one order. */
export const MAX_ITEMS = 30;

export const fromProposalsBody = z
  .object({
    documentId: uuid(),
    /** Date of the order; recorded as the duty's "directed on" (a due date before it is refused). */
    orderDate: isoDate().nullable().optional(),
    items: z
      .array(
        z
          .object({
            title: text(300),
            kind: z.enum(OBLIGATION_KINDS),
            dueDate: isoDate().nullable(),
            pageNumber: z.number().int().min(1).max(100_000),
            proposalKind: z.enum(ORDER_PROPOSAL_KINDS).optional(),
            sourceSentence: optionalText(600),
          })
          .strict(),
      )
      .min(1, 'Select at least one direction')
      .max(MAX_ITEMS, `At most ${MAX_ITEMS} at a time`),
  })
  .strict();
export type FromProposalsBody = z.infer<typeof fromProposalsBody>;
