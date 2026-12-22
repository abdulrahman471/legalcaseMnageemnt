import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ExpenseCategory, InvoiceLineKind, InvoiceStatus, InvoiceTaxMode, PaymentMethod } from '@lexflow/shared';
import type { OptionsHook } from '@/components/EntityPicker';
import { useCases } from '@/features/cases/api';
import { api, buildQuery, downloadFile } from '@/lib/api';

/** Mirrors backend/src/modules/billing/billing.types.ts. Money is a rupee string ("1234.50"); days are YYYY-MM-DD. */

interface PersonBrief {
  id: string;
  fullName: string;
}

export interface BillingSettings {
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
  firm: { name: string; address: string | null; city: string | null; state: string | null };
}

export interface BillingSettingsInput {
  gstRegistered?: boolean;
  gstin?: string | null;
  legalName?: string | null;
  sacCode?: string | null;
  defaultGstRate?: number;
  defaultHourlyRate?: string | null;
  invoicePrefix?: string;
  paymentTermsDays?: number;
  bankDetails?: string | null;
  invoiceFooter?: string | null;
}

export interface Seller {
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

export interface InvoiceSummary {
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
  daysOverdue: number;
  createdAt: string;
}

export interface InvoiceLine {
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

export interface Payment {
  id: string;
  invoiceId: string;
  receiptNumber: string;
  amount: string;
  method: PaymentMethod;
  reference: string | null;
  receivedOn: string;
  note: string | null;
  recordedBy: PersonBrief;
  createdAt: string;
  voidedAt: string | null;
  voidedBy: PersonBrief | null;
  voidReason: string | null;
}

export interface Invoice extends Omit<InvoiceSummary, 'client'> {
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
  reverseChargeTax: string;
  lines: InvoiceLine[];
  payments: Payment[];
  seller: Seller;
  suggestedTaxMode: InvoiceTaxMode;
  createdBy: PersonBrief;
  issuedBy: PersonBrief | null;
  issuedAt: string | null;
  cancelledBy: PersonBrief | null;
  cancelledAt: string | null;
  cancelReason: string | null;
}

export interface BillingSummary {
  financialYear: string;
  outstanding: string;
  openInvoices: number;
  overdue: string;
  overdueInvoices: number;
  aging: { notYetDue: string; days1to30: string; days31to60: string; days61to90: string; over90: string };
  invoicedThisYear: string;
  collectedThisYear: string;
  collectedThisMonth: string;
  unbilledTime: string;
  unbilledTimeMinutes: number;
  unbilledExpenses: string;
  draftInvoices: number;
  topDebtors: { clientId: string; name: string; outstanding: string; overdue: string }[];
  monthlyCollections: { month: string; amount: string }[];
}

export interface StatementLine {
  date: string;
  kind: 'INVOICE' | 'PAYMENT';
  reference: string;
  invoiceId: string;
  description: string;
  debit: string;
  credit: string;
  balance: string;
}

export interface ClientStatement {
  client: { id: string; name: string; gstin: string | null };
  lines: StatementLine[];
  invoiced: string;
  received: string;
  balance: string;
}

/** GET /invoices/:id/unbilled */
export interface UnbilledWork {
  time: { id: string; caseId: string; workDate: string; minutes: number; description: string; user: string; amount: string | null }[];
  expenses: { id: string; caseId: string; incurredOn: string; category: ExpenseCategory; description: string; amount: string }[];
}

export interface InvoiceListParams {
  page?: number;
  limit?: number;
  status?: InvoiceStatus | '';
  clientId?: string;
  caseId?: string;
  overdue?: boolean;
  open?: boolean;
  q?: string;
  sortBy?: 'createdAt' | 'issueDate' | 'dueDate' | 'total';
  sortOrder?: 'asc' | 'desc';
}

export interface CreateInvoiceInput {
  clientId: string;
  caseId?: string;
  taxMode?: InvoiceTaxMode;
  notes?: string | null;
  includeUnbilled?: boolean;
}

export interface UpdateInvoiceInput {
  taxMode?: InvoiceTaxMode;
  clientGstin?: string | null;
  placeOfSupply?: string | null;
  notes?: string | null;
}

export interface LineInput {
  kind?: 'FEE' | 'EXPENSE';
  description?: string;
  quantity?: string;
  unitPrice?: string;
  taxable?: boolean;
  gstRate?: number;
  sacCode?: string | null;
}

export interface PaymentInput {
  amount: string;
  method: PaymentMethod;
  reference?: string | null;
  receivedOn: string;
  note?: string | null;
}

export const billingKeys = {
  all: ['billing'] as const,
  settings: ['billing', 'settings'] as const,
  summary: ['billing', 'summary'] as const,
  invoices: (params: InvoiceListParams) => ['billing', 'invoices', params] as const,
  invoice: (id: string) => ['billing', 'invoice', id] as const,
  unbilled: (id: string) => ['billing', 'invoice', id, 'unbilled'] as const,
  statement: (clientId: string) => ['billing', 'statement', clientId] as const,
};

const listQuery = (p: InvoiceListParams) => ({ ...p, status: p.status || undefined, overdue: p.overdue || undefined, open: p.open || undefined, q: p.q || undefined });

export function useBillingSettings(enabled = true) {
  return useQuery({
    queryKey: billingKeys.settings,
    queryFn: ({ signal }) => api.get<BillingSettings>('/billing/settings', undefined, signal),
    enabled,
    staleTime: 60_000,
  });
}

export function useUpdateBillingSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: BillingSettingsInput) => api.put<BillingSettings>('/billing/settings', body),
    onSuccess: (s) => {
      qc.setQueryData(billingKeys.settings, s);
      // Rates feed the value of unbilled time and the live seller preview on drafts.
      void qc.invalidateQueries({ queryKey: billingKeys.all });
      void qc.invalidateQueries({ queryKey: ['time'] });
    },
  });
}

export function useBillingSummary() {
  return useQuery({
    queryKey: billingKeys.summary,
    queryFn: ({ signal }) => api.get<BillingSummary>('/billing/summary', undefined, signal),
  });
}

export function useInvoices(params: InvoiceListParams, enabled = true) {
  return useQuery({
    queryKey: billingKeys.invoices(params),
    queryFn: ({ signal }) => api.list<InvoiceSummary>('/invoices', listQuery(params), signal),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useInvoice(id: string | undefined) {
  return useQuery({
    queryKey: billingKeys.invoice(id ?? ''),
    queryFn: ({ signal }) => api.get<Invoice>(`/invoices/${id}`, undefined, signal),
    enabled: !!id,
  });
}

export function useUnbilledWork(id: string, enabled: boolean) {
  return useQuery({
    queryKey: billingKeys.unbilled(id),
    queryFn: ({ signal }) => api.get<UnbilledWork>(`/invoices/${id}/unbilled`, undefined, signal),
    enabled,
  });
}

export function useClientStatement(clientId: string, enabled = true) {
  return useQuery({
    queryKey: billingKeys.statement(clientId),
    queryFn: ({ signal }) => api.get<ClientStatement>(`/billing/clients/${clientId}/statement`, undefined, signal),
    enabled,
  });
}

/** The invoice register as CSV, with the same filters as the list (no paging). */
export function exportInvoices(params: Omit<InvoiceListParams, 'page' | 'limit'>) {
  return downloadFile(`/invoices/export${buildQuery(listQuery(params))}`, 'invoices.csv');
}

/**
 * Every invoice change returns the whole invoice. Billing a time entry or expense (or releasing it)
 * changes the timesheet and the matter timeline too, so those refresh as well.
 */
function useInvoiceMutation<V>(fn: (v: V) => Promise<Invoice>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (inv) => {
      qc.setQueryData(billingKeys.invoice(inv.id), inv);
      void qc.invalidateQueries({ queryKey: billingKeys.all, predicate: (q) => !(q.queryKey[1] === 'invoice' && q.queryKey[2] === inv.id && q.queryKey.length === 3) });
      void qc.invalidateQueries({ queryKey: ['time'] });
      void qc.invalidateQueries({ queryKey: ['cases'] });
    },
  });
}

export const useCreateInvoice = () => useInvoiceMutation((body: CreateInvoiceInput) => api.post<Invoice>('/invoices', body));
export const useUpdateInvoice = (id: string) => useInvoiceMutation((body: UpdateInvoiceInput) => api.patch<Invoice>(`/invoices/${id}`, body));
export const useAddLine = (id: string) => useInvoiceMutation((body: LineInput) => api.post<Invoice>(`/invoices/${id}/lines`, body));
export const useUpdateLine = (id: string) =>
  useInvoiceMutation(({ lineId, body }: { lineId: string; body: LineInput }) => api.patch<Invoice>(`/invoices/${id}/lines/${lineId}`, body));
export const useRemoveLine = (id: string) => useInvoiceMutation((lineId: string) => api.delete<Invoice>(`/invoices/${id}/lines/${lineId}`));
export const useAttachItems = (id: string) =>
  useInvoiceMutation((body: { timeEntryIds: string[]; expenseIds: string[] }) => api.post<Invoice>(`/invoices/${id}/items`, body));
export const useIssueInvoice = (id: string) =>
  useInvoiceMutation((body: { issueDate?: string; dueDate?: string }) => api.post<Invoice>(`/invoices/${id}/issue`, body));
export const useCancelInvoice = (id: string) => useInvoiceMutation((reason: string) => api.post<Invoice>(`/invoices/${id}/cancel`, { reason }));
export const useRecordPayment = (id: string) => useInvoiceMutation((body: PaymentInput) => api.post<Invoice>(`/invoices/${id}/payments`, body));
export const useVoidPayment = () =>
  useInvoiceMutation(({ paymentId, reason }: { paymentId: string; reason: string }) => api.post<Invoice>(`/payments/${paymentId}/void`, { reason }));

/** Matter picker limited to one client's matters. A factory, not a hook: memoise it per client. */
export function makeClientCaseOptions(clientId: string | null): OptionsHook {
  return (search, enabled) => {
    const q = useCases({ clientId: clientId ?? undefined, search: search || undefined, limit: 20, sortBy: 'updatedAt' }, enabled && !!clientId);
    return {
      data: q.data?.data.map((c) => ({ id: c.id, label: `${c.caseRef} · ${c.title}`, sub: c.court?.shortName ?? c.court?.name ?? null })),
      isFetching: q.isFetching,
      isError: q.isError,
    };
  };
}
