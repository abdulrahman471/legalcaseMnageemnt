import type { ObligationKind, ObligationStatus } from '@lexflow/shared';

/** One duty on a matter: a court direction, a registry objection, service of process, a certified copy or a filing. */
export interface ObligationDto {
  id: string;
  caseId: string;
  case: { id: string; caseRef: string; title: string };
  hearingId: string | null;
  kind: ObligationKind;
  title: string;
  details: string | null;
  reference: string | null;
  /** YYYY-MM-DD (court dates carry no time). */
  directedOn: string | null;
  dueDate: string | null;
  status: ObligationStatus;
  isOverdue: boolean;
  owner: { id: string; fullName: string } | null;
  resolutionNote: string | null;
  /** Null when there is none, or when the caller may not open it (then evidenceRestricted is true). */
  evidenceDocument: { id: string; title: string } | null;
  evidenceRestricted: boolean;
  resolvedAt: Date | null;
  resolvedBy: { id: string; fullName: string } | null;
  createdBy: { id: string; fullName: string };
  createdAt: Date;
  updatedAt: Date;
}

export interface ObligationSummaryDto {
  open: number;
  overdue: number;
  dueThisWeek: number;
}
