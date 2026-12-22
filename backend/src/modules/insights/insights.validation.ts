import { z } from 'zod';
import { uuid } from '../../shared/validation';

export const insightsQuery = z
  .object({
    /** Limit the checks to one matter (case page). Omit for the whole firm (dashboard). */
    caseId: uuid().optional(),
  })
  .strict();
export type InsightsQuery = z.infer<typeof insightsQuery>;

export const workloadQuery = z
  .object({
    /** Look-ahead window for hearings, from now (IST days). */
    days: z.coerce.number().int().min(1).max(60).default(14),
  })
  .strict();
export type WorkloadQuery = z.infer<typeof workloadQuery>;
