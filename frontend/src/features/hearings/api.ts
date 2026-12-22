import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { HearingStatus, HearingType } from '@lexflow/shared';
import { api } from '@/lib/api';

/** Mirrors backend hearings.types.ts / hearings.service.ts detailDto (dates as ISO strings). */
export interface Hearing {
  id: string;
  startAt: string;
  endAt: string;
  hearingType: HearingType;
  status: HearingStatus;
  purpose: string | null;
  causeListItemNo: string | null;
  judgeName: string | null;
  outcomeSummary: string | null;
  adjournmentReason: string | null;
  orderSummary: string | null;
  nextHearingDate: string | null;
  rescheduledFromId: string | null;
  conflictOverrideReason: string | null;
  case: { id: string; caseRef: string; title: string };
  court: { id: string; name: string; shortName: string | null } | null;
  courtLocation: { id: string; benchName: string } | null;
  courtroom: { id: string; roomNumber: string } | null;
  assignedLawyer: { id: string; userId: string; fullName: string } | null;
  createdAt: string;
}

export interface HearingParticipant {
  id: string;
  role: string;
  attended: boolean;
  user: { id: string; fullName: string } | null;
  caseParty: { id: string; name: string; partyRole: string } | null;
}

export interface HearingDetail extends Hearing {
  participants: HearingParticipant[];
  rescheduledFrom: { id: string; startAt: string; status: HearingStatus } | null;
  followUps: { id: string; startAt: string; status: HearingStatus }[];
}

export interface HearingConflict {
  kind: 'ADVOCATE' | 'COURTROOM';
  /** ADVOCATE overlaps block scheduling unless overridden with a reason; COURTROOM overlaps are informational. */
  blocking: boolean;
  hearingId: string;
  startAt: string;
  endAt: string;
  caseRef: string | null;
  caseTitle: string;
}

export interface HearingListParams {
  page?: number;
  limit?: number;
  from?: string;
  to?: string;
  caseId?: string;
  lawyerId?: string;
  courtId?: string;
  status?: HearingStatus | '';
  mine?: boolean;
  sortBy?: 'startAt' | 'createdAt';
  sortOrder?: 'asc' | 'desc';
}

export const hearingKeys = { all: ['hearings'] as const };

export function useHearings(params: HearingListParams, enabled = true) {
  return useQuery({
    queryKey: ['hearings', 'list', params],
    queryFn: ({ signal }) => api.list<Hearing>('/hearings', { ...params }, signal),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useHearing(id: string | undefined) {
  return useQuery({
    queryKey: ['hearings', id],
    queryFn: ({ signal }) => api.get<HearingDetail>(`/hearings/${id}`, undefined, signal),
    enabled: !!id,
  });
}

export function useHearingCalendar(params: {
  from: string;
  to: string;
  mine?: boolean;
  lawyerId?: string;
  courtId?: string;
  includeCancelled?: boolean;
}) {
  return useQuery({
    queryKey: ['hearings', 'calendar', params],
    queryFn: ({ signal }) => api.get<Hearing[]>('/hearings/calendar', { ...params }, signal),
    placeholderData: keepPreviousData,
  });
}

/** Live conflict preview while scheduling (debounced by the caller). */
export function useHearingConflicts(params: {
  startAt: string | null;
  durationMinutes: number;
  assignedLawyerId?: string;
  courtroomId?: string;
  excludeHearingId?: string;
}) {
  return useQuery({
    queryKey: ['hearings', 'conflicts', params],
    queryFn: ({ signal }) =>
      api.get<HearingConflict[]>(
        '/hearings/conflicts',
        {
          startAt: params.startAt,
          durationMinutes: params.durationMinutes,
          assignedLawyerId: params.assignedLawyerId,
          courtroomId: params.courtroomId,
          excludeHearingId: params.excludeHearingId,
        },
        signal,
      ),
    enabled: !!params.startAt && !!(params.assignedLawyerId || params.courtroomId),
    staleTime: 0,
  });
}

/**
 * Display name of a court hall. Registers store either a bare number ("12") or a full name
 * ("Court Room 101", "Hall 3"): only bare values get the "Court Hall" prefix.
 */
export const hallLabel = (roomNumber: string) =>
  /[a-z]/i.test(roomNumber) ? roomNumber : `Court Hall ${roomNumber}`;
