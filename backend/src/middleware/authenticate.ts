import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { PermissionKey } from '@lexflow/shared';
import { withSystem, withTenant } from '../shared/db/prisma';
import { forbidden, unauthorized } from '../shared/errors';
import { verifyAccessToken } from '../shared/security/crypto';
import { assertVerifiedOrInGrace } from '../shared/security/email-verification';
import type { AuthUser } from '../shared/http/context';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface ResolvedUser extends AuthUser {
  sessionOrganizationId: string | null;
  emailVerifiedAt: Date | null;
  createdAt: Date;
}

/** Verifies the Bearer access token AND that its session family is still active (instant revocation). */
async function resolveUser(req: Request): Promise<ResolvedUser> {
  const header = req.get('authorization');
  if (!header?.startsWith('Bearer ')) throw unauthorized();
  const claims = verifyAccessToken(header.slice(7).trim());
  if (!claims) throw unauthorized('Access token is invalid or expired', 'TOKEN_INVALID');

  const session = await withSystem((db) =>
    db.userSession.findFirst({
      where: {
        tokenFamilyId: claims.fam,
        userId: claims.sub,
        revokedAt: null,
        expiresAt: { gt: new Date() },
        user: { isSuspended: false, deletedAt: null },
      },
      select: { organizationId: true, user: { select: { emailVerifiedAt: true, createdAt: true } } },
      orderBy: { createdAt: 'desc' },
    }),
  );
  if (!session) throw unauthorized('Session has ended. Please sign in again.', 'SESSION_REVOKED');
  return {
    userId: claims.sub,
    tokenFamilyId: claims.fam,
    sessionOrganizationId: session.organizationId,
    emailVerifiedAt: session.user.emailVerifiedAt,
    createdAt: session.user.createdAt,
  };
}

/** Authenticated user, no organization context (profile, sessions, organization switching). */
export const requireUser: RequestHandler = async (req: Request, _res: Response, next: NextFunction) => {
  const user = await resolveUser(req);
  req.authUser = { userId: user.userId, tokenFamilyId: user.tokenFamilyId };
  next();
};

/**
 * Authenticated user + ACTIVE membership in the requested organization. The organization comes
 * from the `X-Organization-Id` header (organization switcher) or the session's last organization —
 * never from a request body — and is verified against the membership table on every request.
 */
export const requireMember: RequestHandler = async (req: Request, _res: Response, next: NextFunction) => {
  const user = await resolveUser(req);
  req.authUser = { userId: user.userId, tokenFamilyId: user.tokenFamilyId };
  // Account-level routes (/auth/me, resend verification, sign out) use requireUser and stay open.
  assertVerifiedOrInGrace(user);

  const headerOrg = req.get('x-organization-id');
  let organizationId: string | null;
  if (headerOrg) {
    if (!UUID_RE.test(headerOrg)) throw forbidden('Invalid organization context');
    organizationId = headerOrg;
  } else if (user.sessionOrganizationId) {
    organizationId = user.sessionOrganizationId;
  } else {
    const first = await withSystem((db) =>
      db.organizationMembership.findFirst({
        where: { userId: user.userId, status: 'ACTIVE', organization: { isActive: true, deletedAt: null } },
        orderBy: { joinedAt: 'asc' },
        select: { organizationId: true },
      }),
    );
    organizationId = first?.organizationId ?? null;
  }
  if (!organizationId) throw forbidden('You are not an active member of any organization');

  const membership = await withTenant(organizationId, ({ db, organizationId: orgId }) =>
    db.organizationMembership.findFirst({
      where: {
        organizationId: orgId,
        userId: user.userId,
        status: 'ACTIVE',
        organization: { isActive: true, deletedAt: null },
      },
      select: {
        id: true,
        role: {
          select: { key: true, name: true, permissions: { select: { permission: { select: { key: true } } } } },
        },
        lawyerProfile: { select: { id: true, isActive: true } },
      },
    }),
  );
  if (!membership) throw forbidden('You are not an active member of this organization');

  req.member = {
    userId: user.userId,
    tokenFamilyId: user.tokenFamilyId,
    organizationId,
    membershipId: membership.id,
    roleKey: membership.role.key,
    roleName: membership.role.name,
    permissions: new Set(membership.role.permissions.map((p) => p.permission.key as PermissionKey)),
    lawyerProfileId: membership.lawyerProfile?.isActive ? membership.lawyerProfile.id : null,
  };
  next();
};

/** Requires ALL listed permissions. Always server-side; the UI only mirrors this. */
export const requirePermission =
  (...permissions: PermissionKey[]): RequestHandler =>
  (req, _res, next) => {
    const member = req.member;
    if (!member) throw unauthorized();
    const missing = permissions.filter((p) => !member.permissions.has(p));
    if (missing.length > 0) throw forbidden();
    next();
  };
