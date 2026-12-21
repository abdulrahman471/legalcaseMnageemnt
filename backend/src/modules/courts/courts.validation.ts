import { z } from 'zod';
import { optionalText, paginationQuery, searchQuery, text, uuid } from '../../shared/validation';

export const listCourtsQuery = paginationQuery(['name', 'createdAt'], 'name').extend({
  search: searchQuery(),
  courtTypeCode: z.string().trim().max(20).optional(),
  state: z.string().trim().max(80).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  sortOrder: z.enum(['asc', 'desc']).default('asc'),
});
export type ListCourtsQuery = z.infer<typeof listCourtsQuery>;

export const createCourtBody = z.object({
  courtTypeId: uuid(),
  name: text(200, 3),
  shortName: optionalText(40),
  state: optionalText(80),
  district: optionalText(80),
  city: optionalText(80),
  jurisdiction: optionalText(200),
});
export type CreateCourtBody = z.infer<typeof createCourtBody>;

export const updateCourtBody = createCourtBody.partial();
export type UpdateCourtBody = z.infer<typeof updateCourtBody>;

export const createLocationBody = z.object({
  benchName: text(160, 2),
  city: text(80, 2),
  complexName: optionalText(160),
  address: optionalText(400),
});
export type CreateLocationBody = z.infer<typeof createLocationBody>;

export const createCourtroomBody = z.object({
  roomNumber: text(40),
  floor: optionalText(40),
  presidingJudge: optionalText(160),
  notes: optionalText(400),
});
export type CreateCourtroomBody = z.infer<typeof createCourtroomBody>;

export const locationParams = z.object({ locationId: uuid() });
