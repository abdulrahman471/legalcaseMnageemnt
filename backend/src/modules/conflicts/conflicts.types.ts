import type { CaseStatus, ClientStatus, PartyRole } from '@prisma/client';

/** How a searched name relates to the new matter. */
export type ConflictSide = 'CLIENT' | 'OPPOSING' | 'OTHER';
/** How closely two names agree after normalisation. */
export type MatchLevel = 'EXACT' | 'STRONG' | 'POSSIBLE';
/** CONFLICT: likely adverse interest; REVIEW: a relationship an advocate should look at; CLEAR: nothing found. */
export type ConflictRisk = 'CONFLICT' | 'REVIEW' | 'CLEAR';

export interface ConflictMatchDto {
  source: 'CLIENT' | 'CLIENT_CONTACT' | 'CASE_PARTY';
  matchedName: string;
  level: MatchLevel;
  /** 0–100, how much of the two names agree. */
  score: number;
  risk: Exclude<ConflictRisk, 'CLEAR'>;
  reason: string;
  client: { id: string; name: string; status: ClientStatus } | null;
  /** Null when the match is on a client record, or when `restricted`. */
  case: { id: string; caseRef: string; title: string; status: CaseStatus } | null;
  /** The matter exists but the caller is not assigned to it: no detail is shown. */
  restricted: boolean;
  partyRole: PartyRole | null;
  /** On the matched matter, was this person the firm's client? */
  ourSide: boolean | null;
}

export interface ConflictNameResultDto {
  name: string;
  side: ConflictSide;
  risk: ConflictRisk;
  matches: ConflictMatchDto[];
}

export interface ConflictCheckDto {
  risk: ConflictRisk;
  checkedAt: string;
  results: ConflictNameResultDto[];
  /** Always shown: the result is a search aid, not a legal opinion. */
  disclaimer: string;
}
