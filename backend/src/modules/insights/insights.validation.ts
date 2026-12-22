import { z } from 'zod';
import { uuid } from '../../shared/validation';

export const insightsQuery = z
  .object({
    /** Limit the checks to one matter (case page). Omit for the whole firm (dashboard). */
    caseId: uuid().optional(),
  })
  .strict();
export type InsightsQuery = z.infer<typeof insightsQuery>;
