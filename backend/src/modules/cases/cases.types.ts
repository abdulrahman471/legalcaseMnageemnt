import type { AssignmentRole, CaseCategory, CaseOutcome, CaseStatus, HearingStatus, HearingType, PartyRole, Priority, TaskStatus } from '@prisma/client';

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

export type CaseDuplicateField = 'cnrNumber' | 'courtCaseNumber';

export interface CaseDuplicatesDto {
  /** Matches the caller can open. */
  matches: { id: string; caseRef: string; title: string; status: CaseStatus; archived: boolean; matched: CaseDuplicateField[] }[];
  /** Matches in the same firm on matters the caller is not assigned to: counted, never described. */
  restrictedCount: number;
}

/** BL-R1-06 closure checklist: what is still open on a matter before it is disposed. */
export interface CaseClosureCheckDto {
  /** Open (not DONE) tasks on the matter that the caller may see, earliest due first (max 10). */
  openTasks: { id: string; title: string; dueDate: Date | null; status: TaskStatus }[];
  /** All open tasks on the matter (the case detail already exposes this count). */
  openTaskCount: number;
  /** SCHEDULED hearings starting now or later, earliest first (max 10). */
  futureHearings: { id: string; startAt: Date; status: HearingStatus; hearingType: HearingType }[];
  futureHearingCount: number;
}
