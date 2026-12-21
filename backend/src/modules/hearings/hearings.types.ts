import type { HearingStatus, HearingType } from '@prisma/client';

export interface HearingDto {
  id: string;
  startAt: Date;
  endAt: Date;
  hearingType: HearingType;
  status: HearingStatus;
  purpose: string | null;
  causeListItemNo: string | null;
  judgeName: string | null;
  outcomeSummary: string | null;
  adjournmentReason: string | null;
  orderSummary: string | null;
  nextHearingDate: Date | null;
  rescheduledFromId: string | null;
  conflictOverrideReason: string | null;
  case: { id: string; caseRef: string; title: string };
  court: { id: string; name: string; shortName: string | null } | null;
  courtLocation: { id: string; benchName: string } | null;
  courtroom: { id: string; roomNumber: string } | null;
  assignedLawyer: { id: string; userId: string; fullName: string } | null;
  createdAt: Date;
}

export type ConflictKind = 'ADVOCATE' | 'COURTROOM';

export interface HearingConflict {
  kind: ConflictKind;
  /** ADVOCATE conflicts block scheduling unless overridden; COURTROOM overlaps are informational
   *  (Indian cause lists routinely list many matters in one court hall at the same time). */
  blocking: boolean;
  hearingId: string;
  startAt: Date;
  endAt: Date;
  caseRef: string | null;
  caseTitle: string;
}
