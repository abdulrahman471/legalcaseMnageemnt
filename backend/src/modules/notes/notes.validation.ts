import { z } from 'zod';
import { optionalUuid } from '../../shared/validation';

/** Notes are stored and rendered as plain text (React escapes output) — no HTML is ever interpreted. */
const noteText = () => z.string().trim().min(1, 'Note cannot be empty').max(10000, 'Note is too long (10,000 characters max)');

export const createNoteBody = z.object({
  body: noteText(),
  parentNoteId: optionalUuid(),
  isClientVisible: z.boolean().default(false),
});
export type CreateNoteBody = z.infer<typeof createNoteBody>;

export const updateNoteBody = z.object({
  body: noteText().optional(),
  isClientVisible: z.boolean().optional(),
  isPinned: z.boolean().optional(),
});
export type UpdateNoteBody = z.infer<typeof updateNoteBody>;
