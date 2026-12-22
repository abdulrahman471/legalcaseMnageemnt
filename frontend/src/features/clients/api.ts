import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ClientStatus, ClientType } from '@lexflow/shared';
import type { OptionsHook } from '@/components/EntityPicker';
import { api } from '@/lib/api';

/** Mirrors backend clients.types.ts (dates as ISO strings). */
export interface ClientContact {
  id: string;
  name: string;
  designation: string | null;
  email: string | null;
  phone: string | null;
  isPrimary: boolean;
}

export interface Client {
  id: string;
  clientType: ClientType;
  name: string;
  email: string | null;
  phone: string | null;
  alternatePhone: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  /** Always masked by the server; the full value needs the audited reveal endpoint. */
  panMasked: string | null;
  gstin: string | null;
  occupation: string | null;
  notes: string | null;
  status: ClientStatus;
  consentRecordedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  caseCount: number;
  openCaseCount?: number;
}

export interface ClientDetail extends Client {
  contacts: ClientContact[];
  createdBy: { id: string; fullName: string } | null;
}

export interface ClientListParams {
  page?: number;
  limit?: number;
  search?: string;
  clientType?: ClientType | '';
  status?: ClientStatus | '';
  archived?: boolean;
  sortBy?: 'name' | 'createdAt' | 'updatedAt';
  sortOrder?: 'asc' | 'desc';
}

export const clientKeys = {
  all: ['clients'] as const,
  list: (p: ClientListParams) => ['clients', 'list', p] as const,
  detail: (id: string) => ['clients', id] as const,
};

export function useClients(params: ClientListParams) {
  return useQuery({
    queryKey: clientKeys.list(params),
    queryFn: ({ signal }) => api.list<Client>('/clients', { ...params }, signal),
    placeholderData: keepPreviousData,
  });
}

export function useClient(id: string | undefined) {
  return useQuery({
    queryKey: clientKeys.detail(id ?? ''),
    queryFn: ({ signal }) => api.get<ClientDetail>(`/clients/${id}`, undefined, signal),
    enabled: !!id,
  });
}

/** Client picker source (active, non-archived). */
export function useClientOptions(search: string, enabled = true) {
  return useQuery({
    queryKey: ['clients', 'options', search],
    queryFn: ({ signal }) =>
      api.list<Client>('/clients', { search, limit: 20, sortBy: 'name', sortOrder: 'asc' }, signal),
    enabled,
    staleTime: 60_000,
  });
}

export const useClientPickerOptions: OptionsHook = (search, enabled) => {
  const q = useClientOptions(search, enabled);
  return {
    data: q.data?.data
      .filter((c) => !c.archivedAt)
      .map((c) => ({
        id: c.id,
        label: c.name,
        sub: [c.clientType === 'CORPORATE' ? 'Corporate' : 'Individual', c.city, c.phone]
          .filter(Boolean)
          .join(' · '),
      })),
    isFetching: q.isFetching,
    isError: q.isError,
  };
};

// ---- BL-R1-01 soft duplicate warning

export type ClientDuplicateField = 'name' | 'email' | 'phone' | 'pan';
export interface ClientDuplicate {
  id: string;
  name: string;
  clientType: ClientType;
  status: ClientStatus;
  archived: boolean;
  matched: ClientDuplicateField[];
}

/** Same shapes the API accepts, so an as-you-type check never sends a request that would be rejected. */
const PHONE_RE = /^(\+91|0)?[6-9]\d{9}$|^0\d{9,11}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PAN_RE = /^[A-Z]{5}\d{4}[A-Z]$/;

export function useClientDuplicates(
  input: { name?: string; email?: string; phone?: string; pan?: string },
  excludeId?: string,
) {
  const name = input.name?.trim() ?? '';
  const email = input.email?.trim().toLowerCase() ?? '';
  const phone = input.phone?.trim() ?? '';
  const pan = input.pan?.trim().toUpperCase() ?? '';
  const body = {
    ...(name.length >= 2 && name.length <= 200 ? { name } : {}),
    ...(email.length <= 254 && EMAIL_RE.test(email) ? { email } : {}),
    ...(phone.length <= 20 && PHONE_RE.test(phone.replace(/[\s()-]/g, '')) ? { phone } : {}),
    ...(PAN_RE.test(pan) ? { pan } : {}),
    ...(excludeId ? { excludeId } : {}),
  };
  const enabled = !!(body.name || body.email || body.phone || body.pan);
  return useQuery({
    // In-memory cache only (no query persistence in this app), so the typed PAN never reaches storage.
    queryKey: [...clientKeys.all, 'duplicates', body],
    queryFn: () => api.post<ClientDuplicate[]>('/clients/duplicate-check', body),
    enabled,
    staleTime: 30_000,
    retry: false,
  });
}
