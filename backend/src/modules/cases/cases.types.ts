import type { AssignmentRole, CaseCategory, CaseOutcome, CaseStatus, PartyRole, Priority } from '@prisma/client';

export interface CaseListItemDto {
  id: string;
  caseRef: string;
  title: string;
  category: CaseCategory;
  caseType: string;
  status: CaseStatus;
  priority: Priority;
  stage: string;
  stageLabel: string;
  outcome: CaseOutcome | null;
  courtCaseNumber: string | null;
  cnrNumber: string | null;
  nextHearingDate: Date | null;
  client: { id: string; name: string };
  court: { id: string; name: string; shortName: string | null } | null;
  leadAdvocate: { id: string; fullName: string } | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CasePartyDto {
  id: string;
  partyRole: PartyRole;
  name: string;
  isOurClient: boolean;
  counselName: string | null;
  contactInfo: string | null;
  address: string | null;
}

export interface CaseAssignmentDto {
  id: string;
  assignmentRole: AssignmentRole;
  assignedAt: Date;
  lawyer: { id: string; userId: string; fullName: string; designation: string | null };
}

/** Minimal projection used by other modules after an access check. */
export interface CaseRef {
  id: string;
  caseRef: string;
  title: string;
  status: CaseStatus;
  archivedAt: Date | null;
  primaryClientId: string;
  courtId: string | null;
  courtLocationId: string | null;
}
