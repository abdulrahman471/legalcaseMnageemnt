import type { Prisma } from '@prisma/client';
import type { Db } from '../../shared/db/prisma';

/**
 * Identity persistence. These queries run inside `withSystem()` transactions because identity
 * spans organizations; every query is still filtered by the authenticated user, token hash or
 * email explicitly.
 */
export const authRepository = {
  findUserByEmail: (db: Db, email: string) => db.user.findUnique({ where: { email } }),
  findUserById: (db: Db, id: string) => db.user.findFirst({ where: { id, deletedAt: null } }),
  createUser: (db: Db, data: Prisma.UserCreateInput) => db.user.create({ data }),
  updateUser: (db: Db, id: string, data: Prisma.UserUpdateInput) => db.user.update({ where: { id }, data }),
  /**
   * TEAM-08: sets a password on an account that still has none. The condition is checked by the
   * UPDATE itself, so an invitation accepted at the same moment wins and this returns count 0.
   */
  claimPendingUser: (db: Db, id: string, data: Prisma.UserUpdateManyMutationInput) =>
    db.user.updateMany({ where: { id, passwordHash: '', deletedAt: null }, data }),
  /** An invitation the person can still accept: the emailed link is the way in, not registration. */
  hasOpenInvitation: async (db: Db, userId: string) =>
    (await db.organizationMembership.count({
      where: {
        userId,
        status: 'INVITED',
        inviteExpiresAt: { gt: new Date() },
        organization: { isActive: true, deletedAt: null },
      },
    })) > 0,
  markEmailVerifiedIfUnset: (db: Db, id: string) =>
    db.user.updateMany({ where: { id, emailVerifiedAt: null }, data: { emailVerifiedAt: new Date() } }),

  activeMemberships: (db: Db, userId: string) =>
    db.organizationMembership.findMany({
      where: { userId, status: 'ACTIVE', organization: { isActive: true, deletedAt: null } },
      orderBy: { joinedAt: 'asc' },
      select: {
        id: true,
        organizationId: true,
        joinedAt: true,
        organization: { select: { name: true, slug: true } },
        role: { select: { key: true, name: true } },
      },
    }),

  // ---- sessions
  createSession: (db: Db, data: Prisma.UserSessionUncheckedCreateInput) => db.userSession.create({ data }),
  findSessionByHash: (db: Db, refreshTokenHash: string) =>
    db.userSession.findUnique({ where: { refreshTokenHash }, include: { user: true } }),
  revokeSession: (db: Db, id: string, reason: string) =>
    db.userSession.updateMany({ where: { id, revokedAt: null }, data: { revokedAt: new Date(), revokedReason: reason } }),
  revokeFamily: (db: Db, tokenFamilyId: string, reason: string) =>
    db.userSession.updateMany({ where: { tokenFamilyId, revokedAt: null }, data: { revokedAt: new Date(), revokedReason: reason } }),
  revokeAllForUser: (db: Db, userId: string, reason: string, exceptFamilyId?: string) =>
    db.userSession.updateMany({
      where: { userId, revokedAt: null, ...(exceptFamilyId ? { NOT: { tokenFamilyId: exceptFamilyId } } : {}) },
      data: { revokedAt: new Date(), revokedReason: reason },
    }),
  setFamilyOrganization: (db: Db, tokenFamilyId: string, organizationId: string) =>
    db.userSession.updateMany({ where: { tokenFamilyId, revokedAt: null }, data: { organizationId } }),
  activeSessions: (db: Db, userId: string) =>
    db.userSession.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastUsedAt: 'desc' },
      select: { id: true, tokenFamilyId: true, organizationId: true, ipAddress: true, userAgent: true, createdAt: true, lastUsedAt: true, expiresAt: true },
    }),
  findSessionForUser: (db: Db, id: string, userId: string) => db.userSession.findFirst({ where: { id, userId } }),
  familyStartedAt: (db: Db, tokenFamilyId: string) =>
    db.userSession.findFirst({ where: { tokenFamilyId }, orderBy: { createdAt: 'asc' }, select: { createdAt: true } }),

  // ---- one-time tokens
  createEmailToken: (db: Db, data: Prisma.EmailVerificationTokenUncheckedCreateInput) => db.emailVerificationToken.create({ data }),
  findEmailToken: (db: Db, tokenHash: string) => db.emailVerificationToken.findUnique({ where: { tokenHash } }),
  useEmailToken: (db: Db, id: string) =>
    db.emailVerificationToken.updateMany({ where: { id, usedAt: null }, data: { usedAt: new Date() } }),
  expireEmailTokens: (db: Db, userId: string) =>
    db.emailVerificationToken.updateMany({ where: { userId, usedAt: null }, data: { usedAt: new Date() } }),

  createResetToken: (db: Db, data: Prisma.PasswordResetTokenUncheckedCreateInput) => db.passwordResetToken.create({ data }),
  findResetToken: (db: Db, tokenHash: string) => db.passwordResetToken.findUnique({ where: { tokenHash } }),
  useResetToken: (db: Db, id: string) => db.passwordResetToken.updateMany({ where: { id, usedAt: null }, data: { usedAt: new Date() } }),
  expireResetTokens: (db: Db, userId: string) =>
    db.passwordResetToken.updateMany({ where: { userId, usedAt: null }, data: { usedAt: new Date() } }),

  // ---- organizations & invitations
  slugExists: async (db: Db, slug: string) => (await db.organization.count({ where: { slug } })) > 0,
  createOrganization: (db: Db, data: Prisma.OrganizationUncheckedCreateInput) => db.organization.create({ data }),
  createMembership: (db: Db, data: Prisma.OrganizationMembershipUncheckedCreateInput) => db.organizationMembership.create({ data }),
  findInvite: (db: Db, inviteTokenHash: string) =>
    db.organizationMembership.findUnique({
      where: { inviteTokenHash },
      include: {
        organization: { select: { id: true, name: true, isActive: true, deletedAt: true } },
        role: { select: { key: true, name: true } },
        user: true,
        invitedBy: { select: { fullName: true } },
      },
    }),
  activateMembership: (db: Db, id: string) =>
    db.organizationMembership.update({
      where: { id },
      data: { status: 'ACTIVE', joinedAt: new Date(), inviteTokenHash: null, inviteExpiresAt: null },
    }),
  findActiveMembership: (db: Db, userId: string, organizationId: string) =>
    db.organizationMembership.findFirst({
      where: { userId, organizationId, status: 'ACTIVE', organization: { isActive: true, deletedAt: null } },
      select: { id: true },
    }),
};
