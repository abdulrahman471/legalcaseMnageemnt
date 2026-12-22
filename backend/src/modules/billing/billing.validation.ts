import { GSTIN_PATTERN, INVOICE_STATUSES, INVOICE_TAX_MODES, PAYMENT_METHODS } from '@lexflow/shared';
import { z } from 'zod';
import { booleanQuery, isoDate, money, optionalText, optionalUuid, paginationQuery, searchQuery, text, uuid } from '../../shared/validation';

const gstin = () =>
  optionalText(15)
    .transform((v) => (v ? v.toUpperCase() : v))
    .refine((v) => v === undefined || v === null || GSTIN_PATTERN.test(v), 'Not a valid GSTIN (15 characters, e.g. 27AAAPZ1234C1Z5)');
const sac = () => optionalText(8).refine((v) => v === undefined || v === null || /^\d{4,8}$/.test(v), 'SAC is 4 to 8 digits');
const gstRate = () => z.number().min(0, 'At least 0').max(28, 'At most 28').multipleOf(0.01, 'At most 2 decimals');
const ids = () => z.array(uuid()).max(500, 'At most 500 at a time').default([]);

export const billingSettingsBody = z
  .object({
    gstRegistered: z.boolean().optional(),
    gstin: gstin(),
    legalName: optionalText(200),
    sacCode: sac(),
    defaultGstRate: gstRate().optional(),
    defaultHourlyRate: z.union([money(), z.null()]).optional(),
    invoicePrefix: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{1,4}$/, '1 to 4 letters or digits (GST invoice numbers are at most 16 characters)')
      .optional(),
    paymentTermsDays: z.number().int().min(0).max(365).optional(),
    bankDetails: optionalText(500),
    invoiceFooter: optionalText(1000),
  })
  .strict()
  .refine((b) => Object.values(b).some((v) => v !== undefined), { message: 'Nothing to change' });
export type BillingSettingsBody = z.infer<typeof billingSettingsBody>;

export const listInvoicesQuery = paginationQuery(['createdAt', 'issueDate', 'dueDate', 'total'], 'createdAt').extend({
  status: z.enum(INVOICE_STATUSES).optional(),
  clientId: optionalUuid(),
  caseId: optionalUuid(),
  /** Issued, unpaid and past the due date. */
  overdue: booleanQuery(),
  /** Issued with a balance due (issued or part paid). */
  open: booleanQuery(),
  /** Invoice number or client name. */
  q: searchQuery(),
});
export type ListInvoicesQuery = z.infer<typeof listInvoicesQuery>;

export const exportInvoicesQuery = listInvoicesQuery.omit({ page: true, limit: true });
export type ExportInvoicesQuery = z.infer<typeof exportInvoicesQuery>;

export const createInvoiceBody = z
  .object({
    clientId: uuid(),
    caseId: optionalUuid(),
    taxMode: z.enum(INVOICE_TAX_MODES).optional(),
    notes: optionalText(2000),
    timeEntryIds: ids(),
    expenseIds: ids(),
    /** Add every unbilled billable time entry and expense on the matter (or on the client's matters). */
    includeUnbilled: z.boolean().default(false),
  })
  .strict();
export type CreateInvoiceBody = z.infer<typeof createInvoiceBody>;

export const updateInvoiceBody = z
  .object({
    taxMode: z.enum(INVOICE_TAX_MODES).optional(),
    clientGstin: gstin(),
    placeOfSupply: optionalText(80),
    notes: optionalText(2000),
  })
  .strict()
  .refine((b) => Object.values(b).some((v) => v !== undefined), { message: 'Nothing to change' });
export type UpdateInvoiceBody = z.infer<typeof updateInvoiceBody>;

/** Quantity in hundredths: "1.5" hours / appearances → 150. */
/** Hundredths of a unit; at most 99,999.99 units (hours, pages, appearances). */
const quantity = () =>
  money()
    .refine((q) => q > 0, 'Must be more than zero')
    .refine((q) => q <= 9_999_999, 'At most 99,999.99 units');

export const addLineBody = z
  .object({
    /** Professional fee, or a disbursement typed in by hand (recorded expenses are attached as items). */
    kind: z.enum(['FEE', 'EXPENSE']),
    description: text(500),
    quantity: quantity().default(100),
    unitPrice: money(),
    taxable: z.boolean().optional(),
    gstRate: gstRate().optional(),
    sacCode: sac(),
  })
  .strict();
export type AddLineBody = z.infer<typeof addLineBody>;

export const updateLineBody = z
  .object({
    description: text(500).optional(),
    quantity: quantity().optional(),
    unitPrice: money().optional(),
    taxable: z.boolean().optional(),
    gstRate: gstRate().optional(),
    sacCode: sac(),
  })
  .strict()
  .refine((b) => Object.values(b).some((v) => v !== undefined), { message: 'Nothing to change' });
export type UpdateLineBody = z.infer<typeof updateLineBody>;

export const lineParams = z.object({ id: uuid(), lineId: uuid() });

export const attachItemsBody = z
  .object({ timeEntryIds: ids(), expenseIds: ids() })
  .strict()
  .refine((b) => b.timeEntryIds.length + b.expenseIds.length > 0, { message: 'Choose at least one time entry or expense' });
export type AttachItemsBody = z.infer<typeof attachItemsBody>;

export const issueInvoiceBody = z
  .object({
    /** Defaults to today (IST). */
    issueDate: isoDate().optional(),
    /** Defaults to the issue date plus the firm's payment terms. */
    dueDate: isoDate().optional(),
  })
  .strict();
export type IssueInvoiceBody = z.infer<typeof issueInvoiceBody>;

export const reasonBody = z.object({ reason: text(500) }).strict();
export type ReasonBody = z.infer<typeof reasonBody>;

export const recordPaymentBody = z
  .object({
    amount: money().refine((p) => p > 0, 'Must be more than zero'),
    method: z.enum(PAYMENT_METHODS),
    /** UTR, cheque number, UPI reference. */
    reference: optionalText(100),
    receivedOn: isoDate(),
    note: optionalText(500),
  })
  .strict();
export type RecordPaymentBody = z.infer<typeof recordPaymentBody>;

export const clientParams = z.object({ clientId: uuid() });
