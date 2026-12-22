import { z } from 'zod';
import { uuid } from '../../shared/validation';
import { DRAFT_KINDS } from './ai.types';

export const draftBody = z
  .object({
    kind: z.enum(DRAFT_KINDS),
    hearingId: uuid().optional(),
    /**
     * Internal notes are included only when the user can read notes and leaves this on. A client
     * update never includes them: it is written to be shared outside the firm.
     */
    includeNotes: z.boolean().default(true),
  })
  .strict()
  .refine((b) => b.kind !== 'hearing_prep' || !!b.hearingId, {
    message: 'Choose the hearing to prepare for',
    path: ['hearingId'],
  })
  .refine((b) => b.kind === 'hearing_prep' || !b.hearingId, {
    message: 'Only hearing preparation is tied to one hearing',
    path: ['hearingId'],
  });
export type DraftBody = z.infer<typeof draftBody>;

export const aiSettingsBody = z
  .object({
    enabled: z.boolean(),
    /** Send real party names instead of placeholders. Off by default. */
    includePartyNames: z.boolean().optional(),
    /** Send excerpts of extracted document text for matter intelligence questions. Off by default. */
    documentTextEnabled: z.boolean().optional(),
  })
  .strict();
export type AiSettingsBody = z.infer<typeof aiSettingsBody>;
