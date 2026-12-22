import type { AssignmentRole, HearingType, LawyerAvailability, TaskStatus } from '@prisma/client';

export interface LawyerDto {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  phone: string | null;
  roleName: string;
  membershipStatus: string;
  designation: string | null;
  barEnrollmentNo: string | null;
  barCouncilState: string | null;
  enrollmentYear: number | null;
  qualifications: string | null;
  practiceAreas: string[];
  availabilityStatus: LawyerAvailability;
  maxActiveCases: number | null;
  isActive: boolean;
  createdAt: Date;
  workload: { activeCases: number; upcomingHearings: number; openTasks: number };
}

export interface StaffDto {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  roleName: string;
  designation: string;
  department: string | null;
  isActive: boolean;
  createdAt: Date;
}

/** BL-R1-07 advocate handover: what would move from one advocate to another. */
export interface HandoverPreviewDto {
  lawyer: { id: string; fullName: string; isActive: boolean };
  counts: { cases: number; hearings: number; tasks: number };
  cases: { assignmentId: string; assignmentRole: AssignmentRole; case: { id: string; caseRef: string; title: string } }[];
  hearings: { id: string; startAt: Date; hearingType: HearingType; case: { id: string; caseRef: string; title: string } }[];
  tasks: { id: string; title: string; status: TaskStatus; dueDate: Date | null; case: { id: string; caseRef: string } | null }[];
  /** With ?toLawyerId: work that would stay behind because that advocate cannot open its matter. */
  staysBehind: { hearings: number; tasks: number } | null;
}

export interface HandoverResultDto {
  from: { id: string; fullName: string };
  to: { id: string; fullName: string };
  moved: { cases: number; hearings: number; tasks: number };
  /** Left with the outgoing advocate because the recipient cannot open their matter. */
  skipped: { hearings: number; tasks: number };
  /** Moved hearings that overlap a hearing the new advocate already had (moved anyway; review the diary). */
  hearingClashes: { hearingId: string; caseRef: string; startAt: Date }[];
}
