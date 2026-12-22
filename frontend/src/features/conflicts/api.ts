import { useMutation } from '@tanstack/react-query';
import type { CaseStatus, ClientStatus, PartyRole } from '@lexflow/shared';
import { api } from '@/lib/api';

/** Mirrors backend/src/modules/conflicts/conflicts.types.ts. */
export type ConflictSide = 'CLIENT' | 'OPPOSING' | 'OTHER';
export type MatchLevel = 'EXACT' | 'STRONG' | 'POSSIBLE';
export type ConflictRisk = 'CONFLICT' | 'REVIEW' | 'CLEAR';

export interface ConflictMatch {
  source: 'CLIENT' | 'CLIENT_CONTACT' | 'CASE_PARTY';
  matchedName: string;
  level: MatchLevel;
  score: number;
  risk: Exclude<ConflictRisk, 'CLEAR'>;
  reason: string;
  client: { id: string; name: string; status: ClientStatus } | null;
  case: { id: string; caseRef: string; title: string; status: CaseStatus } | null;
  /** The matter exists but the caller is not assigned to it: no detail is given. */
  restricted: boolean;
  partyRole: PartyRole | null;
  ourSide: boolean | null;
}

export interface ConflictNameResult {
  name: string;
  side: ConflictSide;
  risk: ConflictRisk;
  matches: ConflictMatch[];
}

export interface ConflictCheck {
  risk: ConflictRisk;
  checkedAt: string;
  results: ConflictNameResult[];
  disclaimer: string;
}

export interface ConflictCheckInput {
  names: { name: string; side: ConflictSide }[];
  excludeCaseId?: string;
  excludeClientId?: string;
}

export const SIDE_LABELS: Record<ConflictSide, string> = {
  CLIENT: 'Our client',
  OPPOSING: 'Other side',
  OTHER: 'Other (witness, related party)',
};

/** POST, so names never appear in URLs or access logs. Each check is audited by the API. */
export function useConflictCheck() {
  return useMutation({ mutationFn: (body: ConflictCheckInput) => api.post<ConflictCheck>('/conflicts/check', body) });
}
