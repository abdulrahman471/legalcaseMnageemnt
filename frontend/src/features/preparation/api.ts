import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

/** Mirrors backend/src/modules/preparation/preparation.types.ts. */
export type CheckStatus = 'pass' | 'warn' | 'fail';
export type ReadinessLevel = 'READY' | 'NEEDS_WORK' | 'AT_RISK';

export interface ReadinessCheck {
  key: 'advocate' | 'clash' | 'directions' | 'tasks' | 'previousOutcome' | 'courtroom' | 'parties' | 'documents' | 'purpose' | 'clientContact';
  label: string;
  status: CheckStatus;
  weight: number;
  critical: boolean;
  detail: string;
}

export interface HearingReadiness {
  hearing: {
    id: string;
    startAt: string;
    endAt: string;
    hearingType: string;
    purpose: string | null;
    case: { id: string; caseRef: string; title: string };
    advocate: string | null;
    courtroom: string | null;
  };
  score: number;
  level: ReadinessLevel;
  checks: ReadinessCheck[];
}

export interface ReadinessMeta {
  days: number;
  counts: Record<ReadinessLevel, number>;
}

// Keys sit under 'hearings' so any hearing change (edit, outcome, reschedule) refreshes the scores.
export function useReadinessList(params: { days: number; caseId?: string; mine?: boolean }, enabled = true) {
  return useQuery({
    queryKey: ['hearings', 'preparation', 'list', params],
    queryFn: ({ signal }) => api.list<HearingReadiness, ReadinessMeta>('/preparation/hearings', { days: params.days, caseId: params.caseId, mine: params.mine || undefined }, signal),
    enabled,
    staleTime: 30_000,
  });
}

export function useHearingReadiness(id: string, enabled = true) {
  return useQuery({
    queryKey: ['hearings', 'preparation', id],
    queryFn: ({ signal }) => api.get<HearingReadiness>(`/preparation/hearings/${id}`, undefined, signal),
    enabled,
  });
}
