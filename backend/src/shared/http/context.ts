import type { Request } from 'express';
import type { PermissionKey } from '@lexflow/shared';
import { unauthorized } from '../errors';

/** Identity established from a verified access token. */
export interface AuthUser {
  userId: string;
  tokenFamilyId: string;
}

/** Identity + resolved organization membership (tenant context) for org-scoped routes. */
export interface MemberAuth extends AuthUser {
  organizationId: string;
  membershipId: string;
  roleKey: string;
  roleName: string;
  permissions: ReadonlySet<PermissionKey>;
  /** Set when the member has an active advocate profile (drives "assigned matters" scoping). */
  lawyerProfileId: string | null;
}

export interface RequestMeta {
  requestId: string;
  ip: string | null;
  userAgent: string | null;
}

/** Everything a service needs to know about who is acting and from where. */
export interface Actor {
  auth: MemberAuth;
  meta: RequestMeta;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      requestId: string;
      authUser?: AuthUser;
      member?: MemberAuth;
    }
  }
}

export const requestMeta = (req: Request): RequestMeta => ({
  requestId: req.requestId,
  ip: req.ip ?? null,
  userAgent: req.get('user-agent')?.slice(0, 400) ?? null,
});

export const actorOf = (req: Request): Actor => {
  if (!req.member) throw unauthorized();
  return { auth: req.member, meta: requestMeta(req) };
};

export const authUserOf = (req: Request): AuthUser => {
  if (!req.authUser) throw unauthorized();
  return req.authUser;
};

export const can = (auth: MemberAuth, permission: PermissionKey): boolean => auth.permissions.has(permission);
