import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type {
  AssignmentRole,
  CaseCategory,
  CaseOutcome,
  CaseStatus,
  ClientType,
  CourtReferenceType,
  HearingStatus,
  HearingType,
  LifecycleStage,
  PartyRole,
  Priority,
  TaskStatus,
} from '@lexflow/shared';
import type { OptionsHook } from '@/components/EntityPicker';
import { api } from '@/lib/api';

/** Mirrors backend cases.types.ts / cases.service.ts loadDetail (dates as ISO strings). */
export interface CaseListItem {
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
  nextHearingDate: string | null;
  client: { id: string; name: string };
  court: { id: string; name: string; shortName: string | null } | null;
  leadAdvocate: { id: string; fullName: string } | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CaseParty {
  id: string;
  partyRole: PartyRole;
  name: string;
  isOurClient: boolean;
  counselName: string | null;
  contactInfo: string | null;
  address: string | null;
}

export interface CaseAssignment {
  id: string;
  assignmentRole: AssignmentRole;
  assignedAt: string;
  lawyer: { id: string; userId: string; fullName: string; designation: string | null };
}

export interface CourtReference {
  id: string;
  referenceType: CourtReferenceType;
  referenceNumber: string;
  notes: string | null;
  court: { id: string; name: string } | null;
  createdAt: string;
}

export interface CaseDetail extends Omit<CaseListItem, 'client' | 'court'> {
  description: string | null;
  filingNumber: string | null;
  filingDate: string | null;
  jurisdiction: string | null;
  judgeName: string | null;
  closedAt: string | null;
  lifecycle: { key: string; name: string; stages: LifecycleStage[] };
  client: { id: string; name: string; clientType: ClientType; phone: string | null; email: string | null };
  court: { id: string; name: string; shortName: string | null; courtType: { code: string; name: string } } | null;
  courtLocation: { id: string; benchName: string; city: string } | null;
  parties: CaseParty[];
  advocates: CaseAssignment[];
  references: CourtReference[];
  createdBy: { id: string; fullName: string } | null;
  counts: { hearings: number; documents: number; openTasks: number; notes: number };
  nextHearing: { id: string; startAt: string; hearingType: HearingType; purpose: string | null } | null;
  allowedTransitions: CaseStatus[];
}

export interface CaseEvent {
  id: string;
  eventType: string;
  title: string;
  metadataJson: unknown;
  occurredAt: string;
  actor: { id: string; fullName: string } | null;
}

export interface Note {
  id: string;
  caseId: string;
  parentNoteId: string | null;
  body: string;
  isClientVisible: boolean;
  isPinned: boolean;
  editedAt: string | null;
  createdAt: string;
  author: { id: string; fullName: string };
  canEdit: boolean;
  replies: Note[];
}

export interface CaseListParams {
  page?: number;
  limit?: number;
  search?: string;
  status?: CaseStatus | '';
  category?: CaseCategory | '';
  priority?: Priority | '';
  clientId?: string;
  lawyerId?: string;
  courtId?: string;
  archived?: boolean;
  mine?: boolean;
  sortBy?: 'createdAt' | 'updatedAt' | 'nextHearingDate' | 'title' | 'caseRef' | 'priority';
  sortOrder?: 'asc' | 'desc';
}

export const caseKeys = {
  all: ['cases'] as const,
  list: (p: CaseListParams) => ['cases', 'list', p] as const,
  detail: (id: string) => ['cases', id] as const,
  events: (id: string, page: number) => ['cases', id, 'events', page] as const,
  notes: (id: string) => ['cases', id, 'notes'] as const,
};

export function useCases(params: CaseListParams, enabled = true) {
  return useQuery({
    queryKey: caseKeys.list(params),
    queryFn: ({ signal }) => api.list<CaseListItem>('/cases', { ...params }, signal),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useCase(id: string | undefined) {
  return useQuery({
    queryKey: caseKeys.detail(id ?? ''),
    queryFn: ({ signal }) => api.get<CaseDetail>(`/cases/${id}`, undefined, signal),
    enabled: !!id,
  });
}

export function useCaseEvents(id: string, page: number) {
  return useQuery({
    queryKey: caseKeys.events(id, page),
    queryFn: ({ signal }) => api.list<CaseEvent>(`/cases/${id}/events`, { page, limit: 25 }, signal),
    placeholderData: keepPreviousData,
  });
}

export function useCaseNotes(id: string) {
  return useQuery({
    queryKey: caseKeys.notes(id),
    queryFn: ({ signal }) => api.get<Note[]>(`/cases/${id}/notes`, undefined, signal),
  });
}

/** Lightweight case picker source (open, accessible matters). */
export function useCaseOptions(search: string, enabled = true) {
  return useQuery({
    queryKey: ['cases', 'options', search],
    queryFn: ({ signal }) => api.list<CaseListItem>('/cases', { search, limit: 20, sortBy: 'updatedAt' }, signal),
    enabled,
    staleTime: 60_000,
  });
}

export const useCasePickerOptions: OptionsHook = (search, enabled) => {
  const q = useCaseOptions(search, enabled);
  return {
    data: q.data?.data.filter((c) => !c.archivedAt).map((c) => ({ id: c.id, label: `${c.caseRef} · ${c.title}`, sub: [c.client.name, c.court?.shortName ?? c.court?.name].filter(Boolean).join(' · ') })),
    isFetching: q.isFetching,
    isError: q.isError,
  };
};

// ---- BL-R1-01 soft duplicate warning

export interface CaseDuplicates {
  matches: { id: string; caseRef: string; title: string; status: CaseStatus; archived: boolean; matched: ('cnrNumber' | 'courtCaseNumber')[] }[];
  /** Matching matters in the firm the user is not assigned to (counted, never described). */
  restrictedCount: number;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function useCaseDuplicates(input: { cnrNumber?: string; courtCaseNumber?: string; courtId?: string }, excludeId?: string) {
  const cnr = (input.cnrNumber ?? '').toUpperCase().replace(/[\s-]/g, '');
  const ccn = input.courtCaseNumber?.trim() ?? '';
  const body = {
    ...(/^[A-Z0-9]{16}$/.test(cnr) ? { cnrNumber: cnr } : {}),
    ...(ccn && ccn.length <= 80 ? { courtCaseNumber: ccn } : {}),
    ...(input.courtId && UUID_RE.test(input.courtId) ? { courtId: input.courtId } : {}),
    ...(excludeId ? { excludeId } : {}),
  };
  return useQuery({
    queryKey: [...caseKeys.all, 'duplicates', body],
    queryFn: () => api.post<CaseDuplicates>('/cases/duplicate-check', body),
    enabled: !!(body.cnrNumber || body.courtCaseNumber),
    staleTime: 30_000,
    retry: false,
  });
}

// ---- BL-R1-06 closure checklist

/** Mirrors backend cases.types.ts CaseClosureCheckDto. */
export interface CaseClosureCheck {
  /** Open tasks the user can see, earliest due first (max 10). */
  openTasks: { id: string; title: string; dueDate: string | null; status: TaskStatus }[];
  /** All open tasks on the matter, including ones the user cannot open. */
  openTaskCount: number;
  /** Scheduled hearings from now on, earliest first (max 10). */
  futureHearings: { id: string; startAt: string; status: HearingStatus; hearingType: HearingType }[];
  futureHearingCount: number;
}

export function useCaseClosureCheck(id: string, enabled: boolean) {
  return useQuery({
    queryKey: [...caseKeys.detail(id), 'closure-check'],
    queryFn: ({ signal }) => api.get<CaseClosureCheck>(`/cases/${id}/closure-check`, undefined, signal),
    enabled,
    staleTime: 0,
  });
}
