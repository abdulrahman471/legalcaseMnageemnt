import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ExpenseCategory } from '@lexflow/shared';
import { api, type PageMeta } from '@/lib/api';

/** Mirrors backend/src/modules/time/time.types.ts. Money is a rupee string ("2500.00"); days are YYYY-MM-DD. */

interface CaseBrief {
  id: string;
  caseRef: string;
  title: string;
}

interface PersonBrief {
  id: string;
  fullName: string;
}

export interface BilledOn {
  id: string;
  number: string | null;
  status: string;
}

export interface TimeEntry {
  id: string;
  caseId: string;
  case: CaseBrief;
  user: PersonBrief;
  workDate: string;
  minutes: number;
  description: string;
  billable: boolean;
  hourlyRate: string | null;
  effectiveRate: string | null;
  amount: string | null;
  invoice: BilledOn | null;
  canEdit: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Expense {
  id: string;
  caseId: string;
  case: CaseBrief;
  incurredBy: PersonBrief;
  incurredOn: string;
  category: ExpenseCategory;
  description: string;
  amount: string;
  billable: boolean;
  invoice: BilledOn | null;
  canEdit: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TimeTotals {
  minutes: number;
  billableMinutes: number;
  billableAmount: string;
  unbilledAmount: string;
}

export interface ExpenseTotals {
  amount: string;
  billableAmount: string;
  unbilledAmount: string;
}

export type TimeMeta = PageMeta & { totals: TimeTotals };
export type ExpenseMeta = PageMeta & { totals: ExpenseTotals };

export interface TimeListParams {
  page?: number;
  limit?: number;
  caseId?: string;
  from?: string;
  to?: string;
  billable?: boolean;
  unbilled?: boolean;
  mine?: boolean;
  category?: ExpenseCategory | '';
}

export interface TimeEntryInput {
  caseId?: string;
  workDate?: string;
  minutes?: number;
  description?: string;
  billable?: boolean;
  hourlyRate?: string | null;
}

export interface ExpenseInput {
  caseId?: string;
  incurredOn?: string;
  category?: ExpenseCategory;
  description?: string;
  amount?: string;
  billable?: boolean;
}

const query = (p: TimeListParams) => ({
  ...p,
  caseId: p.caseId || undefined,
  from: p.from || undefined,
  to: p.to || undefined,
  unbilled: p.unbilled || undefined,
  mine: p.mine || undefined,
  category: p.category || undefined,
});

export function useTimeEntries(params: TimeListParams, enabled = true) {
  const { category: _c, ...rest } = params;
  return useQuery({
    queryKey: ['time', 'entries', rest],
    queryFn: ({ signal }) => api.list<TimeEntry, TimeMeta>('/time-entries', query(rest), signal),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useExpenses(params: TimeListParams, enabled = true) {
  return useQuery({
    queryKey: ['time', 'expenses', params],
    queryFn: ({ signal }) => api.list<Expense, ExpenseMeta>('/expenses', query(params), signal),
    placeholderData: keepPreviousData,
    enabled,
  });
}

/** Logged work changes the billing dashboard's unbilled figures and the matter's billing tab. */
function useInvalidate() {
  const qc = useQueryClient();
  return () => Promise.all(['time', 'billing'].map((k) => qc.invalidateQueries({ queryKey: [k] })));
}

export function useSaveTimeEntry() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: TimeEntryInput }) => (id ? api.patch<TimeEntry>(`/time-entries/${id}`, body) : api.post<TimeEntry>('/time-entries', body)),
    onSuccess: invalidate,
  });
}

export function useDeleteTimeEntry() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => api.delete(`/time-entries/${id}`), onSuccess: invalidate });
}

export function useSaveExpense() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: ExpenseInput }) => (id ? api.patch<Expense>(`/expenses/${id}`, body) : api.post<Expense>('/expenses', body)),
    onSuccess: invalidate,
  });
}

export function useDeleteExpense() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => api.delete(`/expenses/${id}`), onSuccess: invalidate });
}
