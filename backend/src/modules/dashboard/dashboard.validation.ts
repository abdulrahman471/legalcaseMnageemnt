import { z } from 'zod';

export const searchParamsQuery = z.object({
  q: z.string().trim().min(2, 'Type at least 2 characters').max(100),
  limit: z.coerce.number().int().min(1).max(10).default(5),
});
export type SearchParamsQuery = z.infer<typeof searchParamsQuery>;
