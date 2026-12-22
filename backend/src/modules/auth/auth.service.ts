import crypto from 'node:crypto';
import type { User } from '@prisma/client';
import { config } from '../../config/env';
import { withSystem, type Db } from '../../shared/db/prisma';
import { appLink, sendEmailSafely } from '../../shared/email/email';
import { AppError, badRequest, conflict, notFound, unauthorized } from '../../shared/errors';
import type { AuthUser, RequestMeta } from '../../shared/http/context';
import {
  generateToken,
  getDummyPasswordHash,
  hashPassword,
  hashRefreshToken,
  sha256,
  signAccessToken,
  verifyPassword,
} from '../../shared/security/crypto';
import { verificationDeadline } from '../../shared/security/email-verification';
import { auditService } from '../audit/audit.service';
import { rolesService } from '../roles/roles.service';
import { authRepository } from './auth.repository';
import type { CurrentUserDto, IssuedSession } from './auth.types';
import { strongPassword, type AcceptInviteBody, type LoginBody, type RegisterBody, type UpdateProfileBody } from './auth.validation';

const MAX_FAILED_LOGINS = 5;
const LOCKOUT_MINUTES = 15;
const EMAIL_TOKEN_TTL_HOURS = 24;
const RESET_TOKEN_TTL_MINUTES = 60;
/** Refresh rotation slides the 7-day window, but a session family can never outlive this. */
const ABSOLUTE_SESSION_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Users created by an invitation have no password until they accept it. */
const PENDING_PASSWORD = '';

/**
 * An error whose transaction must still COMMIT (failed-login counters, lockouts, token-reuse
 * revocations and their audit entries). Throwing inside the transaction would roll those writes
 * back, so the transaction returns it and `commitThenThrow` raises it after the commit.
 */
class DeferredError {
  constructor(readonly error: AppError) {}
}

async function commitThenThrow<T>(work: Promise<T | DeferredError>): Promise<T> {
  const result = await work;
  if (result instanceof DeferredError) throw result.error;
  return result;
}

/**
 * Counts one wrong password against the account with an atomic increment (parallel guesses cannot
 * all read the same count) and locks it on the MAX_FAILED_LOGINS-th failure. Shared by sign-in,
 * change-password and accept-invite so every password check feeds the same lockout.
 */
async function registerPasswordFailure(
  db: Db,
  userId: string,
  meta: RequestMeta,
  failedAction: string,
  reason: string,
): Promise<void> {
  const after = await authRepository.updateUser(db, userId, { failedLoginCount: { increment: 1 } });
  const lock = after.failedLoginCount >= MAX_FAILED_LOGINS;
  if (lock) {
    await authRepository.updateUser(db, userId, {
      failedLoginCount: 0,
      lockedUntil: new Date(Date.now() + LOCKOUT_MINUTES * 60000),
    });
  }
  await auditService.recordIdentity(db, meta, {
    action: lock ? 'auth.account_locked' : failedAction,
    resourceType: 'User',
    resourceId: userId,
    actorUserId: userId,
    metadata: { reason, attempt: after.failedLoginCount },
  });
}

function assertNotLocked(user: { lockedUntil: Date | null }): void {
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    const minutes = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
    throw new AppError(423, 'ACCOUNT_LOCKED', `Too many failed attempts. Try again in ${minutes} minute(s) or reset your password.`);
  }
}

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'firm'
  );
}

async function buildCurrentUser(db: Db, user: User, activeOrganizationId: string | null): Promise<CurrentUserDto> {
  const memberships = await authRepository.activeMemberships(db, user.id);
  const active =
    activeOrganizationId && memberships.some((m) => m.organizationId === activeOrganizationId)
      ? activeOrganizationId
      : (memberships[0]?.organizationId ?? null);
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    phone: user.phone,
    emailVerified: user.emailVerifiedAt !== null,
    emailVerificationDeadline: verificationDeadline(user),
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    memberships: memberships.map((m) => ({
      membershipId: m.id,
      organizationId: m.organizationId,
      organizationName: m.organization.name,
      organizationSlug: m.organization.slug,
      roleKey: m.role.key,
      roleName: m.role.name,
      joinedAt: m.joinedAt,
    })),
    activeOrganizationId: active,
  };
}

/** Starts a NEW session family (login / register / accept invite). */
async function issueSession(db: Db, user: User, meta: RequestMeta, preferredOrgId: string | null): Promise<IssuedSession> {
  const current = await buildCurrentUser(db, user, preferredOrgId);
  const refreshToken = generateToken();
  const tokenFamilyId = crypto.randomUUID();
  const refreshTokenExpiresAt = new Date(Date.now() + config.REFRESH_TOKEN_TTL_DAYS * DAY_MS);
  await authRepository.createSession(db, {
    userId: user.id,
    organizationId: current.activeOrganizationId,
    refreshTokenHash: hashRefreshToken(refreshToken),
    tokenFamilyId,
    ipAddress: meta.ip,
    userAgent: meta.userAgent,
    expiresAt: refreshTokenExpiresAt,
  });
  const access = signAccessToken({ sub: user.id, fam: tokenFamilyId });
  return {
    accessToken: access.token,
    accessTokenExpiresAt: access.expiresAt,
    refreshToken,
    refreshTokenExpiresAt,
    csrfToken: generateToken(),
    user: current,
  };
}

async function sendVerificationEmail(db: Db, user: Pick<User, 'id' | 'email' | 'fullName'>): Promise<void> {
  await authRepository.expireEmailTokens(db, user.id);
  const token = generateToken();
  await authRepository.createEmailToken(db, {
    userId: user.id,
    tokenHash: sha256(token),
    expiresAt: new Date(Date.now() + EMAIL_TOKEN_TTL_HOURS * 60 * 60 * 1000),
  });
  await sendEmailSafely({
    to: user.email,
    subject: 'Verify your LEXFLOW email address',
    text: `Hello ${user.fullName},\n\nPlease confirm your email address for LEXFLOW:\n${appLink(
      `/verify-email?token=${token}`,
    )}\n\nThis link expires in ${EMAIL_TOKEN_TTL_HOURS} hours.`,
  });
}

export const authService = {
  /** REQ-AUTH-001 + Journey 1: creates the user, the firm, its system roles and the owner membership atomically. */
  register: (body: RegisterBody, meta: RequestMeta) =>
    withSystem(async (db) => {
      // TEAM-08: an invitation that was revoked or expired leaves a passwordless account. Registering
      // claims it instead of locking the address out for good. The claim proves nothing about the
      // mailbox, so the address still has to be verified, exactly as for a brand-new sign-up.
      // While an invitation is still open, its emailed link is the only way in: otherwise anyone
      // could put their own password on an invitee's account before the invitee accepts.
      const existing = await authRepository.findUserByEmail(db, body.email);
      if (existing && (existing.deletedAt || existing.passwordHash !== PENDING_PASSWORD)) {
        throw conflict('An account with this email already exists. Sign in instead.');
      }
      if (existing && (await authRepository.hasOpenInvitation(db, existing.id))) {
        throw new AppError(
          409,
          'INVITATION_PENDING',
          'This email address has an open invitation to a firm. Use the link in the invitation email to set up your account.',
        );
      }
      const profile = { fullName: body.fullName, phone: body.phone ?? null, passwordHash: await hashPassword(body.password) };
      let user: User;
      if (existing) {
        const claimed = await authRepository.claimPendingUser(db, existing.id, profile);
        if (claimed.count !== 1) throw conflict('An account with this email already exists. Sign in instead.');
        user = (await authRepository.findUserById(db, existing.id))!;
      } else {
        user = await authRepository.createUser(db, { email: body.email, ...profile });
      }

      let slug = slugify(body.organizationName);
      while (await authRepository.slugExists(db, slug)) {
        slug = `${slugify(body.organizationName).slice(0, 50)}-${crypto.randomBytes(3).toString('hex')}`;
      }
      const org = await authRepository.createOrganization(db, { name: body.organizationName, slug });
      const roleIds = await rolesService.provisionSystemRoles(db, org.id);
      await authRepository.createMembership(db, {
        organizationId: org.id,
        userId: user.id,
        roleId: roleIds.get('ORG_OWNER')!,
        status: 'ACTIVE',
        joinedAt: new Date(),
      });

      await auditService.recordIdentity(db, meta, {
        organizationId: org.id,
        actorUserId: user.id,
        action: 'organization.register',
        resourceType: 'Organization',
        resourceId: org.id,
        after: {
          organization: { name: org.name, slug: org.slug },
          owner: { email: user.email, fullName: user.fullName },
          claimedPendingAccount: existing !== null,
        },
      });
      await sendVerificationEmail(db, user);
      return issueSession(db, user, meta, org.id);
    }),

  login: (body: LoginBody, meta: RequestMeta) =>
    commitThenThrow(withSystem(async (db) => {
      const user = await authRepository.findUserByEmail(db, body.email);
      const invalid = new AppError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password');

      if (!user || user.deletedAt || user.passwordHash === PENDING_PASSWORD) {
        await verifyPassword(await getDummyPasswordHash(), body.password); // equalise timing
        await auditService.recordIdentity(db, meta, {
          action: 'auth.login_failed',
          resourceType: 'User',
          actorUserId: user?.id ?? null,
          metadata: { reason: 'unknown_account' },
        });
        return new DeferredError(invalid);
      }

      assertNotLocked(user);

      if (!(await verifyPassword(user.passwordHash, body.password))) {
        await registerPasswordFailure(db, user.id, meta, 'auth.login_failed', 'bad_password');
        return new DeferredError(invalid);
      }

      if (user.isSuspended) throw new AppError(403, 'ACCOUNT_SUSPENDED', 'This account has been suspended');

      const updated = await authRepository.updateUser(db, user.id, {
        failedLoginCount: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
      });
      const session = await issueSession(db, updated, meta, null);
      await auditService.recordIdentity(db, meta, {
        organizationId: session.user.activeOrganizationId,
        actorUserId: user.id,
        action: 'auth.login',
        resourceType: 'User',
        resourceId: user.id,
      });
      return session;
    })),

  /**
   * REQ-AUTH-003: single-use refresh tokens. A valid token is rotated (old row revoked as ROTATED,
   * new row in the same family). Presenting an already-ROTATED token means it was copied: the whole
   * family is revoked and the caller must sign in again.
   */
  refresh: (refreshToken: string | undefined, meta: RequestMeta) =>
    commitThenThrow(withSystem(async (db): Promise<IssuedSession | DeferredError> => {
      if (!refreshToken) throw unauthorized('No refresh token', 'REFRESH_TOKEN_MISSING');
      const session = await authRepository.findSessionByHash(db, hashRefreshToken(refreshToken));
      if (!session) throw unauthorized('Refresh token is invalid', 'REFRESH_TOKEN_INVALID');

      if (session.revokedAt) {
        if (session.revokedReason === 'ROTATED') {
          const revoked = await authRepository.revokeFamily(db, session.tokenFamilyId, 'REUSE_DETECTED');
          await auditService.recordIdentity(db, meta, {
            organizationId: session.organizationId,
            actorUserId: session.userId,
            action: 'auth.refresh_token_reuse_detected',
            resourceType: 'UserSession',
            resourceId: session.id,
            metadata: { tokenFamilyId: session.tokenFamilyId, sessionsRevoked: revoked.count },
          });
          return new DeferredError(unauthorized('Session security check failed. Please sign in again.', 'REFRESH_TOKEN_REUSED'));
        }
        throw unauthorized('Session has ended. Please sign in again.', 'SESSION_REVOKED');
      }

      const familyStart = (await authRepository.familyStartedAt(db, session.tokenFamilyId))?.createdAt ?? session.createdAt;
      const absoluteExpiry = familyStart.getTime() + ABSOLUTE_SESSION_DAYS * DAY_MS;
      if (session.expiresAt <= new Date() || absoluteExpiry <= Date.now()) {
        await authRepository.revokeFamily(db, session.tokenFamilyId, 'EXPIRED');
        return new DeferredError(unauthorized('Session expired. Please sign in again.', 'SESSION_EXPIRED'));
      }
      if (session.user.isSuspended || session.user.deletedAt) {
        await authRepository.revokeFamily(db, session.tokenFamilyId, 'USER_SUSPENDED');
        return new DeferredError(new AppError(403, 'ACCOUNT_SUSPENDED', 'This account has been suspended'));
      }

      // Rotate.
      const claimed = await authRepository.revokeSession(db, session.id, 'ROTATED');
      if (claimed.count !== 1) throw unauthorized('Refresh token already used', 'REFRESH_TOKEN_REUSED');
      const nextToken = generateToken();
      const refreshTokenExpiresAt = new Date(Math.min(Date.now() + config.REFRESH_TOKEN_TTL_DAYS * DAY_MS, absoluteExpiry));
      await authRepository.createSession(db, {
        userId: session.userId,
        organizationId: session.organizationId,
        refreshTokenHash: hashRefreshToken(nextToken),
        tokenFamilyId: session.tokenFamilyId,
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
        expiresAt: refreshTokenExpiresAt,
      });
      const access = signAccessToken({ sub: session.userId, fam: session.tokenFamilyId });
      return {
        accessToken: access.token,
        accessTokenExpiresAt: access.expiresAt,
        refreshToken: nextToken,
        refreshTokenExpiresAt,
        csrfToken: generateToken(),
        user: await buildCurrentUser(db, session.user, session.organizationId),
      };
    })),

  /** Revokes the whole session family belonging to the presented refresh token. Idempotent. */
  logout: (refreshToken: string | undefined, accessUser: AuthUser | undefined, meta: RequestMeta) =>
    withSystem(async (db) => {
      let familyId = accessUser?.tokenFamilyId ?? null;
      let userId = accessUser?.userId ?? null;
      if (refreshToken) {
        const session = await authRepository.findSessionByHash(db, hashRefreshToken(refreshToken));
        if (session) {
          familyId = session.tokenFamilyId;
          userId = session.userId;
        }
      }
      if (familyId && userId) {
        await authRepository.revokeFamily(db, familyId, 'LOGOUT');
        await auditService.recordIdentity(db, meta, { actorUserId: userId, action: 'auth.logout', resourceType: 'User', resourceId: userId });
      }
      return { loggedOut: true };
    }),

  me: (user: AuthUser) =>
    withSystem(async (db) => {
      const row = await authRepository.findUserById(db, user.userId);
      if (!row) throw unauthorized();
      const sessions = await authRepository.activeSessions(db, user.userId);
      const current = sessions.find((s) => s.tokenFamilyId === user.tokenFamilyId);
      return buildCurrentUser(db, row, current?.organizationId ?? null);
    }),

  updateProfile: (user: AuthUser, body: UpdateProfileBody, meta: RequestMeta) =>
    withSystem(async (db) => {
      const before = await authRepository.findUserById(db, user.userId);
      if (!before) throw unauthorized();
      const updated = await authRepository.updateUser(db, user.userId, {
        ...(body.fullName !== undefined ? { fullName: body.fullName } : {}),
        ...(body.phone !== undefined ? { phone: body.phone } : {}),
      });
      await auditService.recordIdentity(db, meta, {
        actorUserId: user.userId,
        action: 'user.profile_update',
        resourceType: 'User',
        resourceId: user.userId,
        before: { fullName: before.fullName, phone: before.phone },
        after: { fullName: updated.fullName, phone: updated.phone },
      });
      return buildCurrentUser(db, updated, null);
    }),

  /**
   * A stolen access token must not become an unlimited password oracle: wrong current passwords count
   * towards the same lockout as sign-in, and a locked account cannot change its password here.
   */
  changePassword: (user: AuthUser, currentPassword: string, newPassword: string, meta: RequestMeta) =>
    commitThenThrow(withSystem(async (db) => {
      const row = await authRepository.findUserById(db, user.userId);
      if (!row) throw unauthorized('Your session is no longer valid');
      assertNotLocked(row);
      if (!(await verifyPassword(row.passwordHash, currentPassword))) {
        await registerPasswordFailure(db, row.id, meta, 'auth.password_change_failed', 'bad_current_password');
        return new DeferredError(new AppError(400, 'INVALID_CURRENT_PASSWORD', 'Current password is incorrect'));
      }
      await authRepository.updateUser(db, user.userId, {
        passwordHash: await hashPassword(newPassword),
        failedLoginCount: 0,
        lockedUntil: null,
      });
      // Every OTHER device is signed out; this one keeps working.
      const revoked = await authRepository.revokeAllForUser(db, user.userId, 'PASSWORD_CHANGED', user.tokenFamilyId);
      await auditService.recordIdentity(db, meta, {
        actorUserId: user.userId,
        action: 'auth.password_change',
        resourceType: 'User',
        resourceId: user.userId,
        metadata: { otherSessionsRevoked: revoked.count },
      });
      return { changed: true, otherSessionsRevoked: revoked.count };
    })),

  verifyEmail: (token: string, meta: RequestMeta) =>
    withSystem(async (db) => {
      const row = await authRepository.findEmailToken(db, sha256(token));
      if (!row || row.usedAt || row.expiresAt <= new Date()) {
        throw badRequest('This verification link is invalid or has expired');
      }
      await authRepository.useEmailToken(db, row.id);
      await authRepository.updateUser(db, row.userId, { emailVerifiedAt: new Date() });
      await auditService.recordIdentity(db, meta, { actorUserId: row.userId, action: 'auth.email_verified', resourceType: 'User', resourceId: row.userId });
      return { verified: true };
    }),

  resendVerification: (user: AuthUser) =>
    withSystem(async (db) => {
      const row = await authRepository.findUserById(db, user.userId);
      if (!row) throw unauthorized();
      if (row.emailVerifiedAt) return { sent: false, alreadyVerified: true };
      await sendVerificationEmail(db, row);
      return { sent: true, alreadyVerified: false };
    }),

  /** Always succeeds with the same response so it cannot be used to discover accounts. */
  forgotPassword: (emailAddress: string, meta: RequestMeta) =>
    withSystem(async (db) => {
      const user = await authRepository.findUserByEmail(db, emailAddress);
      if (user && !user.deletedAt && user.passwordHash !== PENDING_PASSWORD) {
        await authRepository.expireResetTokens(db, user.id);
        const token = generateToken();
        await authRepository.createResetToken(db, {
          userId: user.id,
          tokenHash: sha256(token),
          expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MINUTES * 60000),
        });
        await auditService.recordIdentity(db, meta, { actorUserId: user.id, action: 'auth.password_reset_requested', resourceType: 'User', resourceId: user.id });
        await sendEmailSafely({
          to: user.email,
          subject: 'Reset your LEXFLOW password',
          text: `Hello ${user.fullName},\n\nUse this link to choose a new password:\n${appLink(
            `/reset-password?token=${token}`,
          )}\n\nThe link expires in ${RESET_TOKEN_TTL_MINUTES} minutes and can be used once. If you did not request this, you can ignore this email.`,
        });
      }
      return { message: 'If an account exists for that email, a reset link has been sent.' };
    }),

  /** REQ-AUTH-002: single-use, 1-hour token; success revokes EVERY session of the user. */
  resetPassword: (token: string, password: string, meta: RequestMeta) =>
    withSystem(async (db) => {
      const row = await authRepository.findResetToken(db, sha256(token));
      if (!row || row.usedAt || row.expiresAt <= new Date()) {
        throw badRequest('This reset link is invalid or has expired');
      }
      const used = await authRepository.useResetToken(db, row.id);
      if (used.count !== 1) throw badRequest('This reset link is invalid or has expired');
      await authRepository.updateUser(db, row.userId, {
        passwordHash: await hashPassword(password),
        failedLoginCount: 0,
        lockedUntil: null,
      });
      // The link reached the mailbox, which is what verification proves.
      await authRepository.markEmailVerifiedIfUnset(db, row.userId);
      const revoked = await authRepository.revokeAllForUser(db, row.userId, 'PASSWORD_RESET');
      await auditService.recordIdentity(db, meta, {
        actorUserId: row.userId,
        action: 'auth.password_reset',
        resourceType: 'User',
        resourceId: row.userId,
        metadata: { sessionsRevoked: revoked.count },
      });
      return { reset: true };
    }),

  listSessions: (user: AuthUser) =>
    withSystem(async (db) => {
      const sessions = await authRepository.activeSessions(db, user.userId);
      return sessions.map((s) => ({
        id: s.id,
        ipAddress: s.ipAddress,
        userAgent: s.userAgent,
        createdAt: s.createdAt,
        lastUsedAt: s.lastUsedAt,
        expiresAt: s.expiresAt,
        current: s.tokenFamilyId === user.tokenFamilyId,
      }));
    }),

  revokeSession: (user: AuthUser, sessionId: string, meta: RequestMeta) =>
    withSystem(async (db) => {
      const session = await authRepository.findSessionForUser(db, sessionId, user.userId);
      if (!session) throw notFound('Session');
      await authRepository.revokeFamily(db, session.tokenFamilyId, 'USER_REVOKED');
      await auditService.recordIdentity(db, meta, {
        actorUserId: user.userId,
        action: 'auth.session_revoked',
        resourceType: 'UserSession',
        resourceId: session.id,
      });
      return { revoked: true, current: session.tokenFamilyId === user.tokenFamilyId };
    }),

  switchOrganization: (user: AuthUser, organizationId: string) =>
    withSystem(async (db) => {
      const membership = await authRepository.findActiveMembership(db, user.userId, organizationId);
      // Same answer whether the org does not exist or the user is not a member.
      if (!membership) throw notFound('Organization');
      await authRepository.setFamilyOrganization(db, user.tokenFamilyId, organizationId);
      const row = await authRepository.findUserById(db, user.userId);
      return buildCurrentUser(db, row!, organizationId);
    }),

  /** Public invitation preview (shows firm name and invited email so the user knows what they accept). */
  previewInvite: (token: string) =>
    withSystem(async (db) => {
      const invite = await authRepository.findInvite(db, sha256(token));
      if (!invite || invite.status !== 'INVITED' || !invite.inviteExpiresAt || invite.inviteExpiresAt <= new Date()) {
        throw badRequest('This invitation is invalid or has expired');
      }
      return {
        organizationName: invite.organization.name,
        email: invite.user.email,
        roleName: invite.role.name,
        invitedBy: invite.invitedBy?.fullName ?? null,
        requiresAccountSetup: invite.user.passwordHash === PENDING_PASSWORD,
        expiresAt: invite.inviteExpiresAt,
      };
    }),

  /**
   * Accepts an invitation. New users set their name + password (the emailed token proves inbox
   * ownership, so the email is marked verified). Existing users confirm with their current password.
   */
  acceptInvite: (body: AcceptInviteBody, meta: RequestMeta) =>
    commitThenThrow(withSystem(async (db): Promise<IssuedSession | DeferredError> => {
      const invite = await authRepository.findInvite(db, sha256(body.token));
      if (
        !invite ||
        invite.status !== 'INVITED' ||
        !invite.inviteExpiresAt ||
        invite.inviteExpiresAt <= new Date() ||
        !invite.organization.isActive ||
        invite.organization.deletedAt
      ) {
        throw badRequest('This invitation is invalid or has expired');
      }

      let user = invite.user;
      if (user.passwordHash === PENDING_PASSWORD) {
        if (!body.fullName) throw badRequest('Full name is required', [{ path: 'fullName', message: 'Required' }]);
        const pw = strongPassword().safeParse(body.password);
        if (!pw.success) throw badRequest('Password does not meet the policy', [{ path: 'password', message: pw.error.issues[0]!.message }]);
        // Conditional, so a registration that claimed this account a moment earlier is not overwritten.
        const claimed = await authRepository.claimPendingUser(db, user.id, {
          fullName: body.fullName,
          passwordHash: await hashPassword(body.password),
          emailVerifiedAt: new Date(),
        });
        if (claimed.count !== 1) {
          throw conflict('This account was set up a moment ago. Sign in with its password to accept the invitation.');
        }
        user = (await authRepository.findUserById(db, user.id))!;
      } else {
        // An existing account confirms with its password: same lockout as sign-in.
        assertNotLocked(user);
        if (!(await verifyPassword(user.passwordHash, body.password))) {
          await registerPasswordFailure(db, user.id, meta, 'auth.login_failed', 'bad_password_accept_invite');
          return new DeferredError(new AppError(401, 'INVALID_CREDENTIALS', 'Incorrect password for this account'));
        }
        // The invitation reached this mailbox, which is what verification proves.
        await authRepository.markEmailVerifiedIfUnset(db, user.id);
      }
      if (user.isSuspended) throw new AppError(403, 'ACCOUNT_SUSPENDED', 'This account has been suspended');

      await authRepository.activateMembership(db, invite.id);
      await auditService.recordIdentity(db, meta, {
        organizationId: invite.organizationId,
        actorUserId: user.id,
        action: 'membership.invite_accepted',
        resourceType: 'OrganizationMembership',
        resourceId: invite.id,
        after: { role: invite.role.key },
      });
      const fresh = await authRepository.updateUser(db, user.id, { lastLoginAt: new Date() });
      return issueSession(db, fresh, meta, invite.organizationId);
    })),
};
