import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { MembershipStatus } from '@lexflow/shared';
import type { OptionsHook } from '@/components/EntityPicker';
import { api } from '@/lib/api';

/** Mirrors backend users / roles / organizations / auth session DTOs (dates as ISO strings). */
export interface Member {
  membershipId: string;
  userId: string;
  fullName: string;
  email: string;
  phone: string | null;
  status: MembershipStatus;
  role: { id: string; key: string; name: string };
  joinedAt: string | null;
  invitedAt: string;
  inviteExpiresAt: string | null;
  lastLoginAt: string | null;
  lawyerProfileId: string | null;
  staffProfileId: string | null;
}

export interface Role {
  id: string;
  key: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  permissions: string[];
  memberCount: number;
}

export interface PermissionInfo {
  key: string;
  module: string;
  description: string;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  jurisdictionDefault: string;
  timezone: string;
  caseRefPrefix: string;
  subscriptionTier: string;
  createdAt: string;
  memberCount: number;
}

export interface Session {
  id: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
  current: boolean;
}

export function useMembers(params: { page?: number; limit?: number; search?: string; status?: string; roleKey?: string }, enabled = true) {
  return useQuery({
    queryKey: ['users', 'list', params],
    queryFn: ({ signal }) => api.list<Member>('/users', { ...params }, signal),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useRoles(enabled = true) {
  return useQuery({ queryKey: ['roles'], queryFn: ({ signal }) => api.get<Role[]>('/roles', undefined, signal), enabled });
}

/** Roles the signed-in member may give when inviting (server applies the granting rule). */
export function useAssignableRoles(enabled = true) {
  return useQuery({
    queryKey: ['roles', 'assignable'],
    queryFn: ({ signal }) => api.get<Role[]>('/roles/assignable', undefined, signal),
    enabled,
  });
}

export function usePermissionCatalog(enabled = true) {
  return useQuery({
    queryKey: ['roles', 'permissions'],
    queryFn: ({ signal }) => api.get<PermissionInfo[]>('/roles/permissions', undefined, signal),
    staleTime: Infinity,
    enabled,
  });
}

export function useOrganization() {
  return useQuery({ queryKey: ['organization'], queryFn: ({ signal }) => api.get<Organization>('/organizations/current', undefined, signal) });
}

export function useSessions() {
  return useQuery({ queryKey: ['sessions'], queryFn: ({ signal }) => api.get<Session[]>('/auth/sessions', undefined, signal) });
}

/** EntityPicker source: active members (value = userId). */
export const useMemberPickerOptions: OptionsHook = (search, enabled) => {
  const q = useMembers({ search: search || undefined, status: 'ACTIVE', limit: 25 }, enabled);
  return {
    data: q.data?.data.map((m) => ({ id: m.userId, label: m.fullName, sub: `${m.role.name} · ${m.email}` })),
    isFetching: q.isFetching,
    isError: q.isError,
  };
};
