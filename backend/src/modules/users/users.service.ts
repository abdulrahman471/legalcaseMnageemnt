import { withTenant, type TenantScope } from '../../shared/db/prisma';
import { appLink, sendEmailSafely } from '../../shared/email/email';
import { conflict, forbidden, notFound, unprocessable } from '../../shared/errors';
import type { Actor } from '../../shared/http/context';
import { generateToken, sha256 } from '../../shared/security/crypto';
import { pageMeta } from '../../shared/validation';
import { auditService } from '../audit/audit.service';
import { notificationsService } from '../notifications/notifications.service';
import { assertGrantable, rolePermissionKeys, rolesService } from '../roles/roles.service';
import { usersRepository } from './users.repository';
import type { MemberDto } from './users.types';
import type { InviteMemberBody, ListMembersQuery } from './users.validation';

const INVITE_TTL_DAYS = 7;

type MemberRow = NonNullable<Awaited<ReturnType<typeof usersRepository.findById>>>;

const toDto = (m: MemberRow): MemberDto => ({
  membershipId: m.id,
  userId: m.userId,
  fullName: m.user.fullName,
  email: m.user.email,
  phone: m.user.phone,
  status: m.status,
  role: m.role,
  joinedAt: m.joinedAt,
  invitedAt: m.createdAt,
  inviteExpiresAt: m.inviteExpiresAt,
  lastLoginAt: m.user.lastLoginAt,
  lawyerProfileId: m.lawyerProfile?.id ?? null,
  staffProfileId: m.staffProfile?.id ?? null,
});

type RoleWithPermissions = { key: string; permissions: { permission: { key: string } }[] };

/**
 * Only an Organization Owner may grant or take away the Owner role, and nobody may assign (or act on
 * a member holding) a role with permissions they do not hold themselves. Prevents admin escalation.
 */
function assertCanAssignRole(actor: Actor, role: RoleWithPermissions, what: string): void {
  if (role.key === 'ORG_OWNER' && actor.auth.roleKey !== 'ORG_OWNER') {
    throw forbidden('Only an Organization Owner can grant the Owner role');
  }
  assertGrantable(actor, rolePermissionKeys(role), what, { allowAuthoring: true });
}

async function currentRole(scope: TenantScope, roleId: string): Promise<RoleWithPermissions> {
  const role = await rolesService.findRole(scope, roleId);
  if (!role) throw notFound('Role');
  return role;
}

async function sendInvite(scope: TenantScope, membershipId: string, emailAddress: string, roleName: string) {
  const token = generateToken();
  const expires = new Date(Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);
  await usersRepository.update(scope, membershipId, { inviteTokenHash: sha256(token), inviteExpiresAt: expires });
  const orgName = await usersRepository.orgName(scope);
  await sendEmailSafely({
    to: emailAddress,
    subject: `You have been invited to ${orgName} on LEXFLOW`,
    text: `You have been invited to join ${orgName} on LEXFLOW as ${roleName}.\n\nAccept the invitation:\n${appLink(
      `/invite/${token}`,
    )}\n\nThe invitation expires in ${INVITE_TTL_DAYS} days.`,
  });
  return { expires };
}

export const usersService = {
  /** Used by other modules (tasks, lawyers) to ensure a user belongs to the same organization. */
  isActiveMember: (scope: TenantScope, userId: string) => usersRepository.isActiveMember(scope, userId),

  list: (actor: Actor, q: ListMembersQuery) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const { items, total } = await usersRepository.list(scope, q);
      return { items: items.map(toDto), meta: pageMeta(q, total) };
    }),

  get: (actor: Actor, id: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const m = await usersRepository.findById(scope, id);
      if (!m) throw notFound('Member');
      return toDto(m);
    }),

  invite: (actor: Actor, body: InviteMemberBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const role = await rolesService.findRole(scope, body.roleId);
      if (!role) throw notFound('Role');
      assertCanAssignRole(actor, role, `invite someone as ${role.name}`);

      let user = await usersRepository.findUserByEmail(scope, body.email);
      if (user) {
        const existing = await usersRepository.findByUser(scope, user.id);
        if (existing) {
          throw conflict(existing.status === 'INVITED' ? 'This person already has a pending invitation' : 'This person is already a member');
        }
      } else {
        user = await usersRepository.createPendingUser(scope, body.email, body.fullName ?? body.email.split('@')[0]!);
      }

      const membership = await usersRepository.create(scope, {
        userId: user.id,
        roleId: role.id,
        status: 'INVITED',
        invitedById: actor.auth.userId,
      });
      const { expires } = await sendInvite(scope, membership.id, user.email, role.name);
      await auditService.record(scope, actor, {
        action: 'membership.invite',
        resourceType: 'OrganizationMembership',
        resourceId: membership.id,
        after: { email: user.email, role: role.key, expiresAt: expires },
      });
      return toDto((await usersRepository.findById(scope, membership.id))!);
    }),

  resendInvite: (actor: Actor, id: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const m = await usersRepository.findById(scope, id);
      if (!m) throw notFound('Member');
      if (m.status !== 'INVITED') throw unprocessable('Only pending invitations can be re-sent');
      // Keeping alive (or cancelling) an invitation to a role above your own is also an escalation path.
      assertCanAssignRole(actor, await currentRole(scope, m.role.id), `re-send an invitation for ${m.role.name}`);
      const { expires } = await sendInvite(scope, m.id, m.user.email, m.role.name);
      await auditService.record(scope, actor, { action: 'membership.invite_resend', resourceType: 'OrganizationMembership', resourceId: m.id });
      return { ...toDto(m), inviteExpiresAt: expires };
    }),

  revokeInvite: (actor: Actor, id: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const m = await usersRepository.findById(scope, id);
      if (!m) throw notFound('Member');
      if (m.status !== 'INVITED') throw unprocessable('Only pending invitations can be revoked; suspend active members instead');
      assertCanAssignRole(actor, await currentRole(scope, m.role.id), `revoke an invitation for ${m.role.name}`);
      await usersRepository.delete(scope, id);
      await auditService.record(scope, actor, {
        action: 'membership.invite_revoke',
        resourceType: 'OrganizationMembership',
        resourceId: id,
        before: { email: m.user.email, role: m.role.key },
      });
      return { id };
    }),

  changeRole: (actor: Actor, id: string, roleId: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const m = await usersRepository.findById(scope, id);
      if (!m) throw notFound('Member');
      if (m.userId === actor.auth.userId) throw unprocessable('You cannot change your own role');
      const role = await rolesService.findRole(scope, roleId);
      if (!role) throw notFound('Role');
      assertCanAssignRole(actor, role, `assign the ${role.name} role`);
      assertCanAssignRole(actor, await currentRole(scope, m.role.id), `change the role of a ${m.role.name}`);
      if (m.role.key === 'ORG_OWNER' && role.key !== 'ORG_OWNER' && m.status === 'ACTIVE' && (await usersRepository.countActiveOwners(scope)) <= 1) {
        throw unprocessable('The organization must keep at least one active Owner');
      }
      const updated = await usersRepository.update(scope, id, { roleId: role.id });
      await auditService.record(scope, actor, {
        action: 'membership.role_change',
        resourceType: 'OrganizationMembership',
        resourceId: id,
        before: { role: m.role.key },
        after: { role: role.key },
      });
      await notificationsService.notify(scope, actor.auth.userId, {
        userId: m.userId,
        type: 'ROLE_CHANGED',
        title: 'Your role was updated',
        body: `You are now ${role.name}.`,
        link: '/settings/profile',
      });
      return toDto(updated);
    }),

  changeStatus: (actor: Actor, id: string, status: 'ACTIVE' | 'SUSPENDED') =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const m = await usersRepository.findById(scope, id);
      if (!m) throw notFound('Member');
      if (m.userId === actor.auth.userId) throw unprocessable('You cannot change your own access');
      if (m.status === 'INVITED') throw unprocessable('Pending invitations cannot be suspended; revoke them instead');
      assertCanAssignRole(actor, await currentRole(scope, m.role.id), `change the access of a ${m.role.name}`);
      if (status === 'SUSPENDED' && m.role.key === 'ORG_OWNER' && (await usersRepository.countActiveOwners(scope)) <= 1) {
        throw unprocessable('The organization must keep at least one active Owner');
      }
      if (m.status === status) return toDto(m);
      const updated = await usersRepository.update(scope, id, { status });
      await auditService.record(scope, actor, {
        action: status === 'SUSPENDED' ? 'membership.suspend' : 'membership.reactivate',
        resourceType: 'OrganizationMembership',
        resourceId: id,
        before: { status: m.status },
        after: { status },
      });
      return toDto(updated);
    }),
};
