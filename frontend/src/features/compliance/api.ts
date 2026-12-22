import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ObligationKind, ObligationStatus } from '@lexflow/shared';
import { api } from '@/lib/api';

/** Mirrors backend `modules/obligations/obligations.types.ts`. */
export interface Obligation {
  id: string;
  caseId: string;
  case: { id: string; caseRef: string; title: string };
  hearingId: string | null;
  kind: ObligationKind;
  title: string;
  details: string | null;
  reference: string | null;
  directedOn: string | null;
  dueDate: string | null;
  status: ObligationStatus;
  isOverdue: boolean;
  owner: { id: string; fullName: string } | null;
  resolutionNote: string | null;
  evidenceDocument: { id: string; title: string } | null;
  /** Proof exists but the viewer may not open it. */
  evidenceRestricted: boolean;
  resolvedAt: string | null;
  resolvedBy: { id: string; fullName: string } | null;
  createdBy: { id: string; fullName: string };
  createdAt: string;
}

export interface ObligationInput {
  kind?: ObligationKind;
  title?: string;
  details?: string | null;
  reference?: string | null;
  directedOn?: string | null;
  dueDate?: string | null;
  ownerId?: string | null;
  status?: ObligationStatus;
  resolutionNote?: string | null;
  evidenceDocumentId?: string | null;
}

export interface RegisterParams {
  page?: number;
  limit?: number;
  open?: boolean;
  overdue?: boolean;
  mine?: boolean;
  kind?: ObligationKind | '';
}

export const obligationKeys = {
  all: ['obligations'] as const,
  forCase: (caseId: string) => ['obligations', 'case', caseId] as const,
};

export function useCaseObligations(caseId: string) {
  return useQuery({
    queryKey: obligationKeys.forCase(caseId),
    queryFn: ({ signal }) => api.get<Obligation[]>(`/cases/${caseId}/obligations`, undefined, signal),
  });
}

export function useObligationRegister(params: RegisterParams) {
  return useQuery({
    queryKey: ['obligations', 'register', params],
    queryFn: ({ signal }) => api.list<Obligation>('/obligations', { ...params, kind: params.kind || undefined }, signal),
    placeholderData: keepPreviousData,
  });
}

export function useObligationSummary() {
  return useQuery({
    queryKey: ['obligations', 'summary'],
    queryFn: ({ signal }) => api.get<{ open: number; overdue: number; dueThisWeek: number }>('/obligations/summary', undefined, signal),
  });
}

/** Saving touches the matter timeline and "Needs attention", so those refresh too. */
function useInvalidate() {
  const qc = useQueryClient();
  return () => Promise.all(['obligations', 'insights', 'cases'].map((k) => qc.invalidateQueries({ queryKey: [k] })));
}

export function useCreateObligation(caseId: string) {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (body: ObligationInput) => api.post<Obligation>(`/cases/${caseId}/obligations`, body), onSuccess: invalidate });
}

export function useUpdateObligation() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, body }: { id: string; body: ObligationInput }) => api.patch<Obligation>(`/obligations/${id}`, body), onSuccess: invalidate });
}
