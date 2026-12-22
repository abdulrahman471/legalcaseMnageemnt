import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

/** Mirrors backend `modules/ai/ai.types.ts`. Drafts are returned by the server and never stored. */
export type DraftKind = 'case_brief' | 'hearing_prep' | 'client_update' | 'next_steps';
export type DraftSourceType = 'case' | 'party' | 'hearing' | 'task' | 'note' | 'document' | 'event' | 'excerpt';

export interface DraftSource {
  key: string;
  type: DraftSourceType;
  id: string;
  label: string;
  date: string | null;
  /** Excerpts (matter intelligence answers): the page or section the text came from. */
  page?: number;
  pageIsSection?: boolean;
  versionNumber?: number;
}

export interface DraftPoint {
  text: string;
  sources: DraftSource[];
  uncertain: boolean;
  unsupported: boolean;
}

export interface AiDraft {
  status: 'DRAFT';
  kind: DraftKind;
  caseId: string;
  caseRef: string;
  hearingId: string | null;
  generatedAt: string;
  provider: string;
  model: string;
  summary: string;
  sections: { heading: string; points: DraftPoint[] }[];
  openQuestions: string[];
  warnings: string[];
  sources: DraftSource[];
  dataSent: { records: number; notesIncluded: boolean; partyNamesMasked: boolean; documentContents: false };
  disclaimer: string;
}

export interface AiStatus {
  serverConfigured: boolean;
  firmEnabled: boolean;
  includePartyNames: boolean;
  /** Excerpts of extracted document text may be sent (matter intelligence questions). */
  documentTextEnabled: boolean;
  canUse: boolean;
  canManage: boolean;
  provider: string;
  model: string | null;
  reason: string | null;
  settingsUpdatedAt: string | null;
}

export interface AiSettings {
  enabled: boolean;
  includePartyNames: boolean;
  documentTextEnabled: boolean;
  updatedAt: string | null;
}

export const aiKeys = { status: ['ai', 'status'] as const };

export function useAiStatus(enabled = true) {
  return useQuery({
    queryKey: aiKeys.status,
    queryFn: ({ signal }) => api.get<AiStatus>('/ai/status', undefined, signal),
    enabled,
    staleTime: 60_000,
  });
}

export function useUpdateAiSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { enabled: boolean; includePartyNames?: boolean; documentTextEnabled?: boolean }) => api.patch<AiSettings>('/ai/settings', body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: aiKeys.status }),
  });
}

export function useDraft(caseId: string) {
  return useMutation({
    mutationFn: (body: { kind: DraftKind; hearingId?: string; includeNotes: boolean }) => api.post<AiDraft>(`/ai/cases/${caseId}/drafts`, body),
  });
}

const KIND_TITLE: Record<DraftKind, string> = {
  case_brief: 'Case brief',
  hearing_prep: 'Hearing preparation',
  client_update: 'Client update (draft)',
  next_steps: 'Suggested next steps',
};
export const draftTitle = (kind: DraftKind) => KIND_TITLE[kind];

/** Plain-text form of a draft, used for Copy and for "Save as note". Fits the 10,000-character note limit. */
export function draftToText(d: AiDraft, header: string): string {
  const cite = (p: DraftPoint) => {
    const keys = p.sources.map((s) => s.key).join(', ');
    const flags = [p.uncertain ? 'uncertain' : null, p.unsupported ? 'no source, check' : null].filter(Boolean).join('; ');
    return [keys ? `(${keys})` : null, flags ? `[${flags}]` : null].filter(Boolean).join(' ');
  };
  const lines: string[] = [header, '', `${draftTitle(d.kind)} · ${d.caseRef}`, '', d.summary];
  for (const s of d.sections) {
    lines.push('', s.heading);
    for (const p of s.points) lines.push(`- ${p.text} ${cite(p)}`.trimEnd());
  }
  if (d.openQuestions.length) {
    lines.push('', 'Open questions');
    for (const q of d.openQuestions) lines.push(`- ${q}`);
  }
  const cited = new Set(d.sections.flatMap((s) => s.points.flatMap((p) => p.sources.map((x) => x.key))));
  const keyList = d.sources.filter((s) => cited.has(s.key)).map((s) => `${s.key}: ${s.label}`);
  if (keyList.length) lines.push('', 'Records cited', ...keyList);
  const text = lines.join('\n');
  return text.length > 9_900 ? `${text.slice(0, 9_880)}\n[shortened]` : text;
}
