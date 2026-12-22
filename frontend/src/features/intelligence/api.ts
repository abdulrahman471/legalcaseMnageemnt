import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { DraftSource } from '@/features/ai/api';

/** Mirrors backend `modules/intelligence/intelligence.types.ts`. */
export type ExtractionStatusName = 'NOT_QUEUED' | 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'UNSUPPORTED';

export interface DocumentExtraction {
  documentId: string;
  title: string;
  category: string;
  versionNumber: number;
  status: ExtractionStatusName;
  method: string | null;
  pageCount: number | null;
  pagesAreSections: boolean;
  charCount: number | null;
  errorCode: string | null;
  message: string | null;
  completedAt: string | null;
}

export interface ExtractionSummary {
  documents: DocumentExtraction[];
  counts: Record<ExtractionStatusName, number>;
  readableFormats: string[];
  pendingFormats: string[];
}

export interface SearchHit {
  chunkId: string;
  document: { id: string; title: string };
  versionNumber: number;
  page: number;
  pageIsSection: boolean;
  snippet: string;
}

export interface SearchResult {
  query: string;
  hits: SearchHit[];
  documentsSearched: number;
}

export interface ChronologyEntry {
  date: string;
  text: string;
  origin: 'record' | 'document';
  source: { type: 'case' | 'hearing' | 'document'; id: string; label: string; page?: number; pageIsSection?: boolean };
  dayFirstAssumed: boolean;
}

export interface Chronology {
  caseId: string;
  entries: ChronologyEntry[];
  documentsRead: number;
  truncated: boolean;
}

export type GapSeverity = 'high' | 'medium' | 'low';
export interface GapItem {
  key: string;
  severity: GapSeverity;
  area: 'overview' | 'parties' | 'lawyers' | 'hearings' | 'tasks' | 'documents';
  title: string;
  detail: string;
}

export type AiOutputKind = 'question' | 'hearing_brief';
export type AiOutputStatus = 'DRAFT' | 'APPROVED' | 'REJECTED';

export interface AiOutput {
  id: string;
  caseId: string;
  kind: AiOutputKind;
  status: AiOutputStatus;
  question: string | null;
  title: string;
  content: {
    summary: string;
    sections: { heading: string; points: { text: string; sources: DraftSource[]; uncertain: boolean; unsupported: boolean }[] }[];
    openQuestions: string[];
    warnings: string[];
    sources: DraftSource[];
    dataSent: { excerpts: number; partyNamesMasked: boolean; documentContents: true };
  };
  provider: string;
  model: string;
  createdAt: string;
  createdBy: { id: string; fullName: string } | null;
  reviewedBy: { id: string; fullName: string } | null;
  reviewedAt: string | null;
  /** A cited document has a newer version than the one this answer was built from. */
  stale: boolean;
  reviewNote: string | null;
  disclaimer: string;
}

export const intelligenceKeys = {
  all: (caseId: string) => ['intelligence', caseId] as const,
  extraction: (caseId: string) => ['intelligence', caseId, 'extraction'] as const,
  search: (caseId: string, q: string) => ['intelligence', caseId, 'search', q] as const,
  chronology: (caseId: string) => ['intelligence', caseId, 'chronology'] as const,
  gaps: (caseId: string) => ['intelligence', caseId, 'gaps'] as const,
  outputs: (caseId: string) => ['intelligence', caseId, 'outputs'] as const,
};

/** Polls while documents are still waiting to be read, then stops. */
export function useExtractionStatus(caseId: string, enabled = true) {
  return useQuery({
    queryKey: intelligenceKeys.extraction(caseId),
    queryFn: ({ signal }) => api.get<ExtractionSummary>(`/intelligence/cases/${caseId}/extraction`, undefined, signal),
    enabled,
    refetchInterval: (q) => {
      const c = q.state.data?.counts;
      return c && c.QUEUED + c.PROCESSING > 0 ? 4000 : false;
    },
  });
}

export function useRequestExtraction(caseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (documentId: string) => api.post<DocumentExtraction>(`/intelligence/documents/${documentId}/extract`),
    onSuccess: () => void qc.invalidateQueries({ queryKey: intelligenceKeys.extraction(caseId) }),
  });
}

export function useDocumentSearch(caseId: string, q: string) {
  return useQuery({
    queryKey: intelligenceKeys.search(caseId, q),
    // POST: search terms are names and phrases from pleadings, so they stay out of URLs and logs.
    queryFn: () => api.post<SearchResult>(`/intelligence/cases/${caseId}/search`, { q, limit: 30 }),
    enabled: q.trim().length >= 2,
    placeholderData: keepPreviousData,
  });
}

export function useChronology(caseId: string, enabled = true) {
  return useQuery({
    queryKey: intelligenceKeys.chronology(caseId),
    queryFn: ({ signal }) => api.get<Chronology>(`/intelligence/cases/${caseId}/chronology`, undefined, signal),
    enabled,
  });
}

export function useGaps(caseId: string, enabled = true) {
  return useQuery({
    queryKey: intelligenceKeys.gaps(caseId),
    queryFn: ({ signal }) => api.get<{ caseId: string; items: GapItem[]; checkedAt: string }>(`/intelligence/cases/${caseId}/gaps`, undefined, signal),
    enabled,
  });
}

export function useAiOutputs(caseId: string, enabled = true) {
  return useQuery({
    queryKey: intelligenceKeys.outputs(caseId),
    queryFn: ({ signal }) => api.get<AiOutput[]>(`/intelligence/cases/${caseId}/outputs`, undefined, signal),
    enabled,
  });
}

export function useAsk(caseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { question: string; kind: AiOutputKind }) => api.post<AiOutput>(`/intelligence/cases/${caseId}/ask`, body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: intelligenceKeys.outputs(caseId) }),
  });
}

export function useReviewOutput(caseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; decision: 'APPROVED' | 'REJECTED'; note?: string }) => api.post<AiOutput>(`/intelligence/outputs/${id}/review`, body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: intelligenceKeys.outputs(caseId) }),
  });
}

/** Splits a snippet on the server's match markers (⟦ ⟧) into plain and highlighted parts. */
export function snippetParts(snippet: string): { text: string; hit: boolean }[] {
  const parts: { text: string; hit: boolean }[] = [];
  for (const piece of snippet.split(/(⟦[^⟧]*⟧)/)) {
    if (!piece) continue;
    parts.push(piece.startsWith('⟦') && piece.endsWith('⟧') ? { text: piece.slice(1, -1), hit: true } : { text: piece, hit: false });
  }
  return parts;
}

export const pageLabel = (page: number, isSection?: boolean) => (isSection ? `Section ${page}` : `Page ${page}`);
