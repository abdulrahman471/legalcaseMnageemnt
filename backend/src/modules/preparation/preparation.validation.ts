import { z } from 'zod';
import { booleanQuery, uuid } from '../../shared/validation';

export const readinessListQuery = z
  .object({
    /** Hearings starting from now up to this many days ahead. */
    days: z.coerce.number().int().min(1).max(30).default(7),
    caseId: uuid().optional(),
    /** Only hearings where I am the assigned advocate. */
    mine: booleanQuery().optional(),
  })
  .strict();
export type ReadinessListQuery = z.infer<typeof readinessListQuery>;

export const hearingIdParams = z.object({ id: uuid() }).strict();
