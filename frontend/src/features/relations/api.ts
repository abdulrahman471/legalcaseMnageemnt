import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CaseLinkKind, CaseStatus } from '@lexflow/shared';
import { api } from '@/lib/api';

/** Mirrors backend/src/modules/relations/relations.types.ts. */
export interface CaseLink {
  id: string;
  kind: CaseLinkKind;
  direction: 'OUTGOING' | 'INCOMING';
  label: string;
  note: string | null;
  createdAt: string;
  createdBy: { id: string; fullName: string } | null;
  case: { id: string; caseRef: string; title: string; status: CaseStatus } | null;
  restricted: boolean;
}

export type GraphNodeType =
  | 'MATTER'
  | 'LINKED_MATTER'
  | 'RELATED_MATTER'
  | 'PARTY'
  | 'ADVOCATE'
  | 'HEARING'
  | 'DOCUMENTS'
  | 'OBLIGATION';
export interface GraphNode {
  key: string;
  type: GraphNodeType;
  label: string;
  detail: string | null;
  href: string | null;
  restricted: boolean;
  ourSide?: boolean;
  status?: string;
  count?: number;
}
export interface GraphEdge {
  from: string;
  to: string;
  kind: 'LINK' | 'PARTY' | 'ADVOCATE' | 'HEARING' | 'DOCUMENTS' | 'OBLIGATION' | 'SHARED_PARTY';
  label: string;
}
export interface CaseGraph {
  center: string;
  nodes: GraphNode[];
  edges: GraphEdge[];
  limits: { hearings: number; obligations: number; relatedMatters: number; truncated: boolean };
}

export const relationKeys = {
  links: (caseId: string) => ['cases', caseId, 'links'] as const,
  graph: (caseId: string) => ['cases', caseId, 'graph'] as const,
};

export function useCaseLinks(caseId: string) {
  return useQuery({
    queryKey: relationKeys.links(caseId),
    queryFn: ({ signal }) => api.get<CaseLink[]>(`/cases/${caseId}/links`, undefined, signal),
  });
}

export function useCaseGraph(caseId: string) {
  return useQuery({
    queryKey: relationKeys.graph(caseId),
    queryFn: ({ signal }) => api.get<CaseGraph>(`/cases/${caseId}/graph`, undefined, signal),
    staleTime: 30_000,
  });
}

/** Adding or removing a link changes both matters' links, graphs and timelines. */
function useInvalidateLinks() {
  const qc = useQueryClient();
  return (...caseIds: (string | null | undefined)[]) => {
    for (const id of caseIds) if (id) void qc.invalidateQueries({ queryKey: ['cases', id] });
  };
}

export function useAddLink(caseId: string) {
  const invalidate = useInvalidateLinks();
  return useMutation({
    mutationFn: (body: { toCaseId: string; kind: CaseLinkKind; note?: string | null }) =>
      api.post<CaseLink>(`/cases/${caseId}/links`, body),
    onSuccess: (_d, v) => invalidate(caseId, v.toCaseId),
  });
}

export function useRemoveLink(caseId: string) {
  const invalidate = useInvalidateLinks();
  return useMutation({
    mutationFn: (link: CaseLink) => api.delete<{ id: string }>(`/cases/${caseId}/links/${link.id}`),
    onSuccess: (_d, link) => invalidate(caseId, link.case?.id),
  });
}
