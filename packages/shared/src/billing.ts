/**
 * Billing vocabulary and arithmetic shared by the API (authoritative) and the web app (preview only).
 * Money is handled as integer paise so totals never drift; the database stores NUMERIC(14,2).
 */

export const INVOICE_STATUSES = ['DRAFT', 'ISSUED', 'PARTIALLY_PAID', 'PAID', 'CANCELLED'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];
export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = {
  DRAFT: 'Draft',
  ISSUED: 'Issued',
  PARTIALLY_PAID: 'Part paid',
  PAID: 'Paid',
  CANCELLED: 'Cancelled',
};

export const INVOICE_TAX_MODES = ['NONE', 'INTRA_STATE', 'INTER_STATE', 'REVERSE_CHARGE'] as const;
export type InvoiceTaxMode = (typeof INVOICE_TAX_MODES)[number];
export const INVOICE_TAX_MODE_LABELS: Record<InvoiceTaxMode, string> = {
  NONE: 'No GST (firm not registered)',
  INTRA_STATE: 'CGST + SGST (same state)',
  INTER_STATE: 'IGST (other state)',
  REVERSE_CHARGE: 'GST payable by the client (reverse charge)',
};

export const INVOICE_LINE_KINDS = ['FEE', 'TIME', 'EXPENSE'] as const;
export type InvoiceLineKind = (typeof INVOICE_LINE_KINDS)[number];

export const PAYMENT_METHODS = ['UPI', 'BANK_TRANSFER', 'CHEQUE', 'CASH', 'CARD', 'OTHER'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  UPI: 'UPI',
  BANK_TRANSFER: 'Bank transfer (NEFT/RTGS/IMPS)',
  CHEQUE: 'Cheque / DD',
  CASH: 'Cash',
  CARD: 'Card',
  OTHER: 'Other',
};

export const EXPENSE_CATEGORIES = [
  'COURT_FEE',
  'STAMP_PAPER',
  'FILING_CHARGES',
  'CERTIFIED_COPY',
  'PROCESS_FEE',
  'TRAVEL',
  'PHOTOCOPY',
  'CLERKAGE',
  'NOTARY',
  'COURIER',
  'OTHER',
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  COURT_FEE: 'Court fee',
  STAMP_PAPER: 'Stamp paper',
  FILING_CHARGES: 'Filing charges',
  CERTIFIED_COPY: 'Certified copy charges',
  PROCESS_FEE: 'Process fee',
  TRAVEL: 'Travel',
  PHOTOCOPY: 'Photocopies and printing',
  CLERKAGE: 'Clerkage',
  NOTARY: 'Notary / oath commissioner',
  COURIER: 'Courier and postage',
  OTHER: 'Other',
};

/** Largest single amount accepted anywhere (₹99,99,99,999.99), well inside NUMERIC(14,2). */
export const MAX_AMOUNT_PAISE = 99_999_999_999;

const MONEY_RE = /^\d{1,10}(\.\d{1,2})?$/;

/** "1234.5" | 1234.5 → 123450 paise. Throws on negatives, more than 2 decimals or junk. */
export function toPaise(value: string | number): number {
  const s = typeof value === 'number' ? value.toFixed(2) : value.trim();
  if (!MONEY_RE.test(s)) throw new Error(`Not an amount: ${s}`);
  const [whole, frac = ''] = s.split('.');
  return Number(whole) * 100 + Number(frac.padEnd(2, '0'));
}

/** True if the text is a valid non-negative amount with at most 2 decimals. */
export const isMoney = (s: string): boolean => MONEY_RE.test(s.trim());

/** 123450 → "1234.50" (the API's wire format). */
export function fromPaise(paise: number): string {
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(Math.round(paise));
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2 });
/** 12345678 paise → "₹1,23,456.78" (Indian digit grouping). */
export const formatINR = (paise: number): string => inr.format(paise / 100);

/** Hundredths of a unit: "1.5" → 150. Used for quantities (hours, pages, appearances). */
export const toHundredths = (value: string | number): number => toPaise(value);

/** Fee for logged time: minutes × hourly rate, rounded to the paisa. */
export const timeAmountPaise = (minutes: number, hourlyRatePaise: number): number => Math.round((minutes * hourlyRatePaise) / 60);

/** Quantity × unit price, both from the line (quantity in hundredths). */
export const lineAmountPaise = (quantityHundredths: number, unitPricePaise: number): number =>
  Math.round((quantityHundredths * unitPricePaise) / 100);

export interface TaxableLine {
  amountPaise: number;
  taxable: boolean;
  /** Percent, e.g. 18 or 12.5 */
  gstRate: number;
}

export interface InvoiceTotals {
  subtotal: number;
  taxableAmount: number;
  cgst: number;
  sgst: number;
  igst: number;
  /** Shown on a reverse-charge invoice; not added to the total. */
  reverseChargeTax: number;
  taxTotal: number;
  total: number;
}

/**
 * GST per rate: tax on the sum of taxable lines at that rate, rounded to the paisa. Same state:
 * CGST and SGST are each half, rounded separately. Disbursements (non-taxable lines) carry no tax.
 */
export function computeInvoiceTotals(lines: TaxableLine[], mode: InvoiceTaxMode): InvoiceTotals {
  const byRate = new Map<number, number>();
  let subtotal = 0;
  let taxableAmount = 0;
  for (const l of lines) {
    subtotal += l.amountPaise;
    if (!l.taxable || l.gstRate <= 0) continue;
    taxableAmount += l.amountPaise;
    const bp = Math.round(l.gstRate * 100);
    byRate.set(bp, (byRate.get(bp) ?? 0) + l.amountPaise);
  }
  let cgst = 0;
  let sgst = 0;
  let igst = 0;
  let reverseChargeTax = 0;
  for (const [bp, base] of byRate) {
    if (mode === 'INTRA_STATE') {
      const half = Math.round((base * bp) / 20_000);
      cgst += half;
      sgst += half;
    } else if (mode === 'INTER_STATE') {
      igst += Math.round((base * bp) / 10_000);
    } else if (mode === 'REVERSE_CHARGE') {
      reverseChargeTax += Math.round((base * bp) / 10_000);
    }
  }
  if (mode === 'NONE') taxableAmount = 0;
  const taxTotal = cgst + sgst + igst;
  return { subtotal, taxableAmount, cgst, sgst, igst, reverseChargeTax, taxTotal, total: subtotal + taxTotal };
}

/** First two digits of a GSTIN are the state code ("27" Maharashtra, "07" Delhi). */
export const GSTIN_PATTERN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const gstinStateCode = (gstin: string | null | undefined): string | null =>
  gstin && GSTIN_PATTERN.test(gstin.toUpperCase()) ? gstin.slice(0, 2) : null;

/** Indian financial year (April–March) of a date, short form "26-27". */
export function financialYear(d: Date): string {
  const y = d.getUTCFullYear();
  const start = d.getUTCMonth() >= 3 ? y : y - 1;
  return `${String(start % 100).padStart(2, '0')}-${String((start + 1) % 100).padStart(2, '0')}`;
}

/** "INV", "26-27", 7 → "INV/26-27/0007" (at most 16 characters for a 5-character prefix). */
export const formatDocNumber = (prefix: string, fy: string, n: number): string => `${prefix}/${fy}/${String(n).padStart(4, '0')}`;
