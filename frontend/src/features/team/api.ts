import { useQuery } from '@tanstack/react-query';
import type { AssignmentRole, CaseStatus, HearingType, LawyerAvailability, Priority, TaskStatus } from '@lexflow/shared';
import type { OptionsHook } from '@/components/EntityPicker';
import { api } from '@/lib/api';

/** Mirrors backend lawyers.types.ts / lawyers.service.ts (dates as ISO strings). */
export interface Lawyer {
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
  createdAt: string;
  workload: { activeCases: number; upcomingHearings: number; openTasks: number };
}

export interface LawyerDetail extends Lawyer {
  assignments: {
    id: string;
    assignmentRole: AssignmentRole;
    assignedAt: string;
    case: { id: string; caseRef: string; title: string; status: CaseStatus; nextHearingDate: string | null; priority: Priority };
  }[];
  upcomingHearings: {
    id: string;
    startAt: string;
    hearingType: HearingType;
    case: { id: string; caseRef: string; title: string };
    court: { id: string; name: string } | null;
  }[];
}

export interface Staff {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  roleName: string;
  designation: string;
  department: string | null;
  isActive: boolean;
  createdAt: string;
}

/** BL-R1-07: mirrors backend HandoverPreviewDto / HandoverResultDto. */
export interface HandoverPreview {
  lawyer: { id: string; fullName: string; isActive: boolean };
  counts: { cases: number; hearings: number; tasks: number };
  cases: { assignmentId: string; assignmentRole: AssignmentRole; case: { id: string; caseRef: string; title: string } }[];
  hearings: { id: string; startAt: string; hearingType: HearingType; case: { id: string; caseRef: string; title: string } }[];
  tasks: { id: string; title: string; status: TaskStatus; dueDate: string | null; case: { id: string; caseRef: string } | null }[];
  /** Only when a recipient is given: work that would stay because they cannot open its matter. */
  staysBehind: { hearings: number; tasks: number } | null;
}

export interface HandoverResult {
  from: { id: string; fullName: string };
  to: { id: string; fullName: string };
  moved: { cases: number; hearings: number; tasks: number };
  /** Left with the outgoing advocate: the recipient cannot open those matters. */
  skipped: { hearings: number; tasks: number };
  hearingClashes: { hearingId: string; caseRef: string; startAt: string }[];
}

export interface HandoverInput {
  toLawyerId: string;
  cases: boolean;
  hearings: boolean;
  tasks: boolean;
  note?: string | null;
}

export const teamKeys = { all: ['lawyers'] as const };

export function useLawyers(params: { search?: string; availabilityStatus?: string; includeInactive?: boolean } = {}, enabled = true) {
  return useQuery({
    queryKey: ['lawyers', 'list', params],
    queryFn: ({ signal }) => api.get<Lawyer[]>('/lawyers', { ...params }, signal),
    enabled,
  });
}

export function useLawyer(id: string | undefined) {
  return useQuery({
    queryKey: ['lawyers', id],
    queryFn: ({ signal }) => api.get<LawyerDetail>(`/lawyers/${id}`, undefined, signal),
    enabled: !!id,
  });
}

export function useHandoverPreview(id: string, enabled: boolean, toLawyerId?: string) {
  return useQuery({
    queryKey: ['lawyers', id, 'handover-preview', toLawyerId ?? null],
    queryFn: ({ signal }) => api.get<HandoverPreview>(`/lawyers/${id}/handover-preview`, toLawyerId ? { toLawyerId } : undefined, signal),
    enabled,
    // Keep the lists on screen while the recipient-specific counts load.
    placeholderData: (previous) => previous,
  });
}

export const handOverWork = (id: string, input: HandoverInput) => api.post<HandoverResult>(`/lawyers/${id}/handover`, input);

export function useStaff(includeInactive = false) {
  return useQuery({
    queryKey: ['lawyers', 'staff', includeInactive],
    queryFn: ({ signal }) => api.get<Staff[]>('/lawyers/staff', { includeInactive }, signal),
  });
}

/** EntityPicker source: active advocates, with live workload as context. */
export const useLawyerPickerOptions: OptionsHook = (search, enabled) => {
  const q = useLawyers({ search: search || undefined }, enabled);
  return {
    data: q.data?.map((l) => ({
      id: l.id,
      label: l.fullName,
      sub: `${l.designation ?? 'Advocate'} · ${l.workload.activeCases} active matter${l.workload.activeCases === 1 ? '' : 's'}${l.availabilityStatus !== 'AVAILABLE' ? ` · ${l.availabilityStatus === 'IN_COURT' ? 'In court' : 'On leave'}` : ''}`,
    })),
    isFetching: q.isFetching,
    isError: q.isError,
  };
};
