import { z } from 'zod';

/** Sent in a POST body, never the URL: search terms are names and phrases from pleadings. */
export const searchBody = z
  .object({
    q: z.string().trim().min(2, 'Type at least 2 characters').max(200),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();
export type SearchBody = z.infer<typeof searchBody>;

export const askBody = z
  .object({
    question: z.string().trim().min(5, 'Ask a full question').max(1000),
    /** "hearing_brief" asks for a hearing preparation note built from the documents. */
    kind: z.enum(['question', 'hearing_brief']).default('question'),
  })
  .strict();
export type AskBody = z.infer<typeof askBody>;

export const reviewBody = z
  .object({
    decision: z.enum(['APPROVED', 'REJECTED']),
    note: z.string().trim().max(1000).optional(),
  })
  .strict()
  .refine((b) => b.decision === 'APPROVED' || !!b.note, { message: 'Say why it is rejected', path: ['note'] });
export type ReviewBody = z.infer<typeof reviewBody>;

export const outputsQuery = z
  .object({
    status: z.enum(['DRAFT', 'APPROVED', 'REJECTED']).optional(),
  })
  .strict();
export type OutputsQuery = z.infer<typeof outputsQuery>;
