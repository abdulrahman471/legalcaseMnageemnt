import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { PermissionKey } from '@lexflow/shared';
import { api, configureApi, hasSessionCookie, orgStore, refreshSession, request, tokenStore } from './api';

export interface Membership {
  membershipId: string;
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  roleKey: string;
  roleName: string;
  joinedAt: string | null;
}

export interface CurrentUser {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  emailVerified: boolean;
  emailVerificationDeadline: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  memberships: Membership[];
  activeOrganizationId: string | null;
}

export interface MyAccess {
  organizationId: string;
  membershipId: string;
  roleKey: string;
  roleName: string;
  permissions: PermissionKey[];
  lawyerProfileId: string | null;
}

interface SessionPayload {
  accessToken: string;
  user: CurrentUser;
}

type Status = 'loading' | 'authenticated' | 'anonymous';

interface AuthContextValue {
  status: Status;
  user: CurrentUser | null;
  access: MyAccess | null;
  activeMembership: Membership | null;
  can: (...permissions: PermissionKey[]) => boolean;
  canAny: (...permissions: PermissionKey[]) => boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (input: { fullName: string; email: string; password: string; organizationName: string; phone?: string }) => Promise<void>;
  acceptInvite: (input: { token: string; fullName?: string; password: string }) => Promise<void>;
  logout: () => Promise<void>;
  switchOrganization: (organizationId: string) => Promise<void>;
  reloadUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [access, setAccess] = useState<MyAccess | null>(null);
  const booted = useRef(false);

  const clear = useCallback(() => {
    tokenStore.set(null);
    setUser(null);
    setAccess(null);
    setStatus('anonymous');
    queryClient.clear();
  }, [queryClient]);

  /** Picks the organization to work in: saved choice if still a member, else the session's, else the first. */
  const loadAccess = useCallback(async (u: CurrentUser) => {
    const saved = orgStore.get();
    const orgId =
      (saved && u.memberships.some((m) => m.organizationId === saved) && saved) ||
      u.activeOrganizationId ||
      u.memberships[0]?.organizationId ||
      null;
    orgStore.set(orgId);
    setAccess(orgId ? await api.get<MyAccess>('/organizations/current/access') : null);
  }, []);

  const adopt = useCallback(
    async (session: SessionPayload) => {
      tokenStore.set(session.accessToken);
      setUser(session.user);
      await loadAccess(session.user);
      setStatus('authenticated');
    },
    [loadAccess],
  );

  useEffect(() => {
    configureApi({
      onSessionExpired: clear,
      onRefreshed: (s) => setUser((s as SessionPayload).user),
    });
  }, [clear]);

  // Restore the session on first load from the HttpOnly refresh cookie.
  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    void (async () => {
      if (!hasSessionCookie() || !(await refreshSession())) return setStatus('anonymous');
      try {
        const me = await api.get<CurrentUser>('/auth/me');
        setUser(me);
        await loadAccess(me);
        setStatus('authenticated');
      } catch {
        clear();
      }
    })();
  }, [clear, loadAccess]);

  const login = useCallback(
    async (email: string, password: string) => {
      const { data } = await request<SessionPayload>('/auth/login', { method: 'POST', body: { email, password }, noRetry: true });
      await adopt(data);
    },
    [adopt],
  );

  const register = useCallback<AuthContextValue['register']>(
    async (input) => {
      const { data } = await request<SessionPayload>('/auth/register', { method: 'POST', body: input, noRetry: true });
      orgStore.set(data.user.activeOrganizationId);
      await adopt(data);
    },
    [adopt],
  );

  const acceptInvite = useCallback<AuthContextValue['acceptInvite']>(
    async (input) => {
      const { data } = await request<SessionPayload>('/auth/accept-invite', { method: 'POST', body: input, noRetry: true });
      orgStore.set(data.user.activeOrganizationId);
      await adopt(data);
    },
    [adopt],
  );

  const logout = useCallback(async () => {
    try {
      await request('/auth/logout', { method: 'POST', csrf: true, noRetry: true });
    } finally {
      clear();
    }
  }, [clear]);

  const switchOrganization = useCallback(
    async (organizationId: string) => {
      const updated = await api.post<CurrentUser>('/auth/switch-organization', { organizationId });
      orgStore.set(organizationId);
      queryClient.clear();
      setUser(updated);
      setAccess(await api.get<MyAccess>('/organizations/current/access'));
    },
    [queryClient],
  );

  const reloadUser = useCallback(async () => {
    setUser(await api.get<CurrentUser>('/auth/me'));
  }, []);

  const value = useMemo<AuthContextValue>(() => {
    const perms = new Set(access?.permissions ?? []);
    return {
      status,
      user,
      access,
      activeMembership: user?.memberships.find((m) => m.organizationId === access?.organizationId) ?? null,
      can: (...p) => p.every((x) => perms.has(x)),
      canAny: (...p) => p.some((x) => perms.has(x)),
      login,
      register,
      acceptInvite,
      logout,
      switchOrganization,
      reloadUser,
    };
  }, [status, user, access, login, register, acceptInvite, logout, switchOrganization, reloadUser]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
