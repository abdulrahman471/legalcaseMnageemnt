import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { OptionsHook } from '@/components/EntityPicker';
import { api } from '@/lib/api';

/** Mirrors backend courts.types.ts / courts.service.ts courtDetail. */
export interface CourtType {
  id: string;
  code: string;
  name: string;
  sortOrder: number;
}

export interface Court {
  id: string;
  name: string;
  shortName: string | null;
  courtType: { id: string; code: string; name: string };
  state: string | null;
  district: string | null;
  city: string | null;
  jurisdiction: string | null;
  isGlobal: boolean;
  isOwn: boolean;
  locationCount: number;
}

export interface Courtroom {
  id: string;
  roomNumber: string;
  floor: string | null;
  presidingJudge: string | null;
  notes: string | null;
  isOwn: boolean;
}

export interface CourtLocation {
  id: string;
  benchName: string;
  city: string;
  complexName: string | null;
  address: string | null;
  isOwn: boolean;
  courtrooms: Courtroom[];
}

export interface CourtDetail extends Court {
  locations: CourtLocation[];
}

export interface CourtListParams {
  page?: number;
  limit?: number;
  search?: string;
  courtTypeCode?: string;
  state?: string;
}

export const courtKeys = { all: ['courts'] as const };

export function useCourts(params: CourtListParams, enabled = true) {
  return useQuery({
    queryKey: ['courts', 'list', params],
    queryFn: ({ signal }) => api.list<Court>('/courts', { ...params }, signal),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useCourt(id: string | null | undefined) {
  return useQuery({
    queryKey: ['courts', id],
    queryFn: ({ signal }) => api.get<CourtDetail>(`/courts/${id}`, undefined, signal),
    enabled: !!id,
    staleTime: 5 * 60_000,
  });
}

export function useCourtTypes() {
  return useQuery({
    queryKey: ['courts', 'types'],
    queryFn: ({ signal }) => api.get<CourtType[]>('/courts/types', undefined, signal),
    staleTime: Infinity,
  });
}

export const useCourtPickerOptions: OptionsHook = (search, enabled) => {
  const q = useCourts({ search: search || undefined, limit: 25 }, enabled);
  return {
    data: q.data?.data.map((c) => ({ id: c.id, label: c.name, sub: [c.courtType.name, c.city, c.state].filter(Boolean).join(' · ') })),
    isFetching: q.isFetching,
    isError: q.isError,
  };
};
