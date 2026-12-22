import type { InvoiceLineKind, InvoiceStatus, InvoiceTaxMode, PaymentMethod } from '@lexflow/shared';

interface PersonBrief {
  id: string;
  fullName: string;
}

export interface BillingSettingsDto {
  gstRegistered: boolean;
  gstin: string | null;
  legalName: string | null;
  sacCode: string | null;
  defaultGstRate: number;
  defaultHourlyRate: string | null;
  invoicePrefix: string;
  paymentTermsDays: number;
  bankDetails: string | null;
  invoiceFooter: string | null;
  /** The firm's own name and address (Settings → Organization), printed on invoices. */
  firm: { name: string; address: string | null; city: string | null; state: string | null };
}

/** Seller details as printed. Frozen on the invoice when it is issued; a live preview on drafts. */
export interface SellerDto {
  name: string;
  legalName: string | null;
  gstRegistered: boolean;
  gstin: string | null;
  sacCode: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  bankDetails: string | null;
  footer: string | null;
}

export interface InvoiceSummaryDto {
  id: string;
  number: string | null;
  status: InvoiceStatus;
  client: { id: string; name: string };
  case: { id: string; caseRef: string; title: string } | null;
  issueDate: string | null;
  dueDate: string | null;
  taxMode: InvoiceTaxMode;
  subtotal: string;
  taxTotal: string;
  total: string;
  amountPaid: string;
  balance: string;
  isOverdue: boolean;
  /** Days past the due date for an unpaid issued invoice, else 0. */
  daysOverdue: number;
  createdAt: Date;
}

export interface InvoiceLineDto {
  id: string;
  position: number;
  kind: InvoiceLineKind;
  description: string;
  sacCode: string | null;
  quantity: string;
  unitPrice: string;
  amount: string;
  taxable: boolean;
  gstRate: number;
  timeEntryId: string | null;
  expenseId: string | null;
}

export interface PaymentDto {
  id: string;
  invoiceId: string;
  receiptNumber: string;
  amount: string;
  method: PaymentMethod;
  reference: string | null;
  receivedOn: string;
  note: string | null;
  recordedBy: PersonBrief;
  createdAt: Date;
  voidedAt: Date | null;
  voidedBy: PersonBrief | null;
  voidReason: string | null;
}

export interface InvoiceDto extends InvoiceSummaryDto {
  client: {
    id: string;
    name: string;
    clientType: string;
    gstin: string | null;
    email: string | null;
    address: string | null;
    city: string | null;
    state: string | null;
    pincode: string | null;
  };
  clientGstin: string | null;
  placeOfSupply: string | null;
  notes: string | null;
  taxableAmount: string;
  cgst: string;
  sgst: string;
  igst: string;
  /** Reverse charge: the GST the client pays to the government; not part of the total. */
  reverseChargeTax: string;
  lines: InvoiceLineDto[];
  payments: PaymentDto[];
  seller: SellerDto;
  /** What the app would choose for this client (a suggestion; the firm decides). */
  suggestedTaxMode: InvoiceTaxMode;
  createdBy: PersonBrief;
  issuedBy: PersonBrief | null;
  issuedAt: Date | null;
  cancelledBy: PersonBrief | null;
  cancelledAt: Date | null;
  cancelReason: string | null;
}

export interface AgingDto {
  notYetDue: string;
  days1to30: string;
  days31to60: string;
  days61to90: string;
  over90: string;
}

export interface BillingSummaryDto {
  financialYear: string;
  outstanding: string;
  openInvoices: number;
  overdue: string;
  overdueInvoices: number;
  aging: AgingDto;
  invoicedThisYear: string;
  collectedThisYear: string;
  collectedThisMonth: string;
  unbilledTime: string;
  unbilledTimeMinutes: number;
  unbilledExpenses: string;
  draftInvoices: number;
  topDebtors: { clientId: string; name: string; outstanding: string; overdue: string }[];
  /** Collections per month of this financial year, April first. */
  monthlyCollections: { month: string; amount: string }[];
}

export interface StatementLineDto {
  date: string;
  kind: 'INVOICE' | 'PAYMENT';
  reference: string;
  invoiceId: string;
  description: string;
  debit: string;
  credit: string;
  balance: string;
}

export interface ClientStatementDto {
  client: { id: string; name: string; gstin: string | null };
  lines: StatementLineDto[];
  invoiced: string;
  received: string;
  balance: string;
  /** True when invoices on matters the caller cannot open were left out (no cases:read_all). */
  partial: boolean;
}
