import { EXPENSE_CATEGORIES } from '@lexflow/shared';
import { z } from 'zod';
import { booleanQuery, isoDate, money, optionalUuid, paginationQuery, text, uuid } from '../../shared/validation';

/** A day's work at most; the database enforces the same range. */
const minutes = () => z.number().int('Whole minutes').min(1, 'At least 1 minute').max(1440, 'At most 24 hours');
/** null clears the entry's own rate (the firm default applies). */
const optionalRate = () => z.union([money(), z.null()]).optional();

export const createTimeEntryBody = z
  .object({
    caseId: uuid(),
    workDate: isoDate(),
    minutes: minutes(),
    description: text(500),
    billable: z.boolean().default(true),
    hourlyRate: optionalRate(),
  })
  .strict();
export type CreateTimeEntryBody = z.infer<typeof createTimeEntryBody>;

export const updateTimeEntryBody = z
  .object({
    caseId: uuid().optional(),
    workDate: isoDate().optional(),
    minutes: minutes().optional(),
    description: text(500).optional(),
    billable: z.boolean().optional(),
    hourlyRate: optionalRate(),
  })
  .strict()
  .refine((b) => Object.values(b).some((v) => v !== undefined), { message: 'Nothing to change' });
export type UpdateTimeEntryBody = z.infer<typeof updateTimeEntryBody>;

const listFilters = {
  caseId: optionalUuid(),
  userId: optionalUuid(),
  from: isoDate().optional(),
  to: isoDate().optional(),
  billable: booleanQuery(),
  /** Not on any invoice yet. */
  unbilled: booleanQuery(),
  /** Only the caller's own rows (the default for members without billing:read). */
  mine: booleanQuery(),
};

export const listTimeQuery = paginationQuery(['workDate', 'createdAt', 'minutes'], 'workDate').extend(listFilters);
export type ListTimeQuery = z.infer<typeof listTimeQuery>;

export const createExpenseBody = z
  .object({
    caseId: uuid(),
    incurredOn: isoDate(),
    category: z.enum(EXPENSE_CATEGORIES),
    description: text(300),
    amount: money().refine((p) => p > 0, 'Must be more than zero'),
    billable: z.boolean().default(true),
  })
  .strict();
export type CreateExpenseBody = z.infer<typeof createExpenseBody>;

export const updateExpenseBody = z
  .object({
    caseId: uuid().optional(),
    incurredOn: isoDate().optional(),
    category: z.enum(EXPENSE_CATEGORIES).optional(),
    description: text(300).optional(),
    amount: money()
      .refine((p) => p > 0, 'Must be more than zero')
      .optional(),
    billable: z.boolean().optional(),
  })
  .strict()
  .refine((b) => Object.values(b).some((v) => v !== undefined), { message: 'Nothing to change' });
export type UpdateExpenseBody = z.infer<typeof updateExpenseBody>;

export const listExpensesQuery = paginationQuery(['incurredOn', 'createdAt', 'amount'], 'incurredOn').extend({
  ...listFilters,
  category: z.enum(EXPENSE_CATEGORIES).optional(),
});
export type ListExpensesQuery = z.infer<typeof listExpensesQuery>;
