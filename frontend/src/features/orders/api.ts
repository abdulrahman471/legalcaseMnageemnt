import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ObligationKind, OrderProposalKind } from '@lexflow/shared';
import { api } from '@/lib/api';

/** Mirrors backend/src/modules/orders/orders.types.ts and shared/extraction/directions.ts. */
export interface OrderProposal {
  key: string;
  kind: OrderProposalKind;
  title: string;
  dueDate: string | null;
  dueDateReason: string | null;
  basis: 'EXPLICIT_DATE' | 'COMPUTED' | 'NONE';
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  source: { pageNumber: number; pageIsSection: boolean; start: number; end: number; sentence: string };
  obligationKind: ObligationKind;
  alreadyRecorded: boolean;
}
export interface OrderProposals {
  document: { id: string; title: string; category: string; caseId: string; versionNumber: number };
  extraction: { status: string; pageCount: number | null };
  orderDate: { iso: string | null; source: 'TEXT' | 'USER' | 'NONE'; pageNumber: number | null };
  proposals: OrderProposal[];
  disclaimer: string;
}
export interface ProposalItem {
  title: string;
  kind: ObligationKind;
  dueDate: string | null;
  pageNumber: number;
  proposalKind?: OrderProposalKind;
  sourceSentence?: string | null;
}
export interface CreatedFromProposals {
  created: { id: string; title: string }[];
  skipped: { title: string; dueDate: string | null; reason: 'ALREADY_RECORDED' | 'REPEATED_IN_REQUEST' }[];
}

/** Runs only when asked ("Extract directions"); the order date, when given, recomputes "within N days". */
export function useOrderProposals(documentId: string, orderDate: string | null, enabled: boolean) {
  return useQuery({
    queryKey: ['documents', documentId, 'order-proposals', orderDate],
    queryFn: ({ signal }) =>
      api.get<OrderProposals>(
        `/documents/${documentId}/order-proposals`,
        orderDate ? { orderDate } : undefined,
        signal,
      ),
    enabled,
    retry: false,
  });
}

export function useCreateFromProposals(caseId: string, documentId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { orderDate: string | null; items: ProposalItem[] }) =>
      api.post<CreatedFromProposals>(`/cases/${caseId}/obligations/from-proposals`, { documentId, ...body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['cases', caseId] });
      void qc.invalidateQueries({ queryKey: ['obligations'] });
      void qc.invalidateQueries({ queryKey: ['documents', documentId, 'order-proposals'] });
    },
  });
}
