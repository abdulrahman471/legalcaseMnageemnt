import { z } from 'zod';
import { uuid } from '../../shared/validation';

export const conflictCheckBody = z
  .object({
    names: z
      .array(
        z
          .object({
            name: z.string().trim().min(2).max(200),
            side: z.enum(['CLIENT', 'OPPOSING', 'OTHER']).default('OTHER'),
          })
          .strict(),
      )
      .min(1)
      .max(20),
    /** Ignore this matter's own parties (checking a party being added to it). */
    excludeCaseId: uuid().optional(),
    /** Ignore this client's own record (checking an existing client again). */
    excludeClientId: uuid().optional(),
  })
  .strict();
export type ConflictCheckBody = z.infer<typeof conflictCheckBody>;
