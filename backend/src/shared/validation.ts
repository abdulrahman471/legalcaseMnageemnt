import { z } from 'zod';
import type { PageMeta } from './http/response';

/**
 * Reusable Zod building blocks. Object schemas use Zod's default behaviour of STRIPPING unknown
 * keys, so privilege-escalation fields such as `organizationId`, `roleId` or `createdById` sent by
 * a browser are silently discarded and can never reach a service.
 */

export const uuid = () => z.uuid({ message: 'Must be a valid UUID' });

export const idParams = z.object({ id: uuid() });
export type IdParams = z.infer<typeof idParams>;

/** Required trimmed text. */
export const text = (max: number, min = 1) =>
  z
    .string()
    .trim()
    .min(min, min === 1 ? 'Required' : `Must be at least ${min} characters`)
    .max(max, `Must be at most ${max} characters`);

/** Optional text: '' and null become null (clears the value on update); undefined = "not provided". */
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Must be at most ${max} characters`)
    .nullish()
    .transform((v) => (v === '' || v === null ? null : v));

export const optionalEmail = () =>
  z
    .string()
    .trim()
    .toLowerCase()
    .max(254)
    .nullish()
    .transform((v) => (v === '' || v === null ? null : v))
    .refine((v) => v === undefined || v === null || z.email().safeParse(v).success, 'Must be a valid email');

/** Indian phone numbers: optional +91 / 0 prefix, 10 digits starting 6-9; landlines with STD code. */
/**
 * Indian mobile (optionally +91 / 0 prefixed) or STD landline. Spaces, hyphens and brackets are how
 * people actually write numbers ("+91 98765 43210", "(011) 2345-6789"), so they are ignored for the
 * check; the number is stored as entered.
 */
export const optionalPhone = () =>
  optionalText(20).refine(
    (v) =>
      v === undefined || v === null || /^(\+91|0)?[6-9]\d{9}$|^0\d{9,11}$/.test(v.replace(/[\s()-]/g, '')),
    'Must be a valid Indian phone number',
  );

export const optionalUuid = () =>
  z
    .union([uuid(), z.literal(''), z.null()])
    .optional()
    .transform((v) => (v === '' || v === null ? null : v));

/** Required date/time. null and '' are rejected (plain coercion would turn null into 1 Jan 1970). */
export const isoDateTime = () =>
  z.preprocess(
    (v) => (v === null || v === '' ? undefined : v),
    z.coerce.date({ message: 'Must be a valid date/time' }),
  );
/**
 * Optional date/time: '' or null clear the value. The literal branches MUST come before the
 * coercion: z.coerce.date() turns null into 1 Jan 1970 (new Date(null)), which silently stored
 * "no due date" as an overdue 1970 date.
 */
export const optionalDateTime = () =>
  z
    .union([z.literal(''), z.null(), z.coerce.date({ message: 'Must be a valid date/time' })])
    .optional()
    .transform((v) => (v === '' || v === null ? null : v));

export const booleanQuery = () =>
  z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true'));

export const searchQuery = () =>
  z
    .string()
    .trim()
    .max(100)
    .optional()
    .transform((v) => (v ? v : undefined));

/** Pagination + allow-listed sorting. Unknown sort columns are rejected (400), never interpolated. */
export const paginationQuery = <const T extends readonly [string, ...string[]]>(
  sortFields: T,
  defaultSort: T[number],
) =>
  z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    sortBy: z.enum(sortFields).default(defaultSort as never),
    sortOrder: z.enum(['asc', 'desc']).default('desc'),
  });

export const pageArgs = (q: { page: number; limit: number }) => ({
  skip: (q.page - 1) * q.limit,
  take: q.limit,
});

export const pageMeta = (q: { page: number; limit: number }, total: number): PageMeta => ({
  page: q.page,
  limit: q.limit,
  total,
  totalPages: Math.max(1, Math.ceil(total / q.limit)),
});
