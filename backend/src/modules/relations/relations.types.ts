import type { CaseLinkKind, CaseStatus, HearingStatus, ObligationStatus } from '@prisma/client';

export interface LinkedCaseDto {
  id: string;
  caseRef: string;
  title: string;
  status: CaseStatus;
}

/** A link seen from one matter: `direction` says whether this matter is the "from" end. */
export interface CaseLinkDto {
  id: string;
  kind: CaseLinkKind;
  direction: 'OUTGOING' | 'INCOMING';
  /** "Appeal of", or the inverse ("Appealed in") when the link points at this matter. */
  label: string;
  note: string | null;
  createdAt: Date;
  createdBy: { id: string; fullName: string } | null;
  /** null when the caller may not open the other matter (it is then `restricted`). */
  case: LinkedCaseDto | null;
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

export interface GraphNodeDto {
  /** Stable key, e.g. "case:<uuid>", "party:<normalised name>". */
  key: string;
  type: GraphNodeType;
  label: string;
  detail: string | null;
  /** Where the node opens in the web app; null when there is no page (or it is restricted). */
  href: string | null;
  restricted: boolean;
  /** Parties: on our client's side. */
  ourSide?: boolean;
  status?: CaseStatus | HearingStatus | ObligationStatus;
  count?: number;
}

export interface GraphEdgeDto {
  from: string;
  to: string;
  kind: 'LINK' | 'PARTY' | 'ADVOCATE' | 'HEARING' | 'DOCUMENTS' | 'OBLIGATION' | 'SHARED_PARTY';
  label: string;
}

export interface CaseGraphDto {
  center: string;
  nodes: GraphNodeDto[];
  edges: GraphEdgeDto[];
  /** What was left out (limits), so the picture is never silently partial. */
  limits: { hearings: number; obligations: number; relatedMatters: number; truncated: boolean };
}
