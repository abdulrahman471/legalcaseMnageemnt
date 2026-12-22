import type { Prisma } from '@prisma/client';
import type { TenantScope } from '../../shared/db/prisma';
import { pageArgs } from '../../shared/validation';
import type { ListMembersQuery } from './users.validation';

export const memberSelect = {
  id: true,
  userId: true,
  status: true,
  joinedAt: true,
  createdAt: true,
  inviteExpiresAt: true,
  role: { select: { id: true, key: true, name: true } },
  user: { select: { fullName: true, email: true, phone: true, lastLoginAt: true } },
  lawyerProfile: { select: { id: true } },
  staffProfile: { select: { id: true } },
} satisfies Prisma.OrganizationMembershipSelect;

export const usersRepository = {
  async list(scope: TenantScope, q: ListMembersQuery) {
    const where: Prisma.OrganizationMembershipWhereInput = {
      organizationId: scope.organizationId,
      ...(q.status ? { status: q.status } : {}),
      ...(q.roleKey ? { role: { key: q.roleKey } } : {}),
      ...(q.search
        ? {
            user: {
              OR: [
                { fullName: { contains: q.search, mode: 'insensitive' } },
                { email: { contains: q.search, mode: 'insensitive' } },
              ],
            },
          }
        : {}),
    };
    const orderBy: Prisma.OrganizationMembershipOrderByWithRelationInput =
      q.sortBy === 'fullName' ? { user: { fullName: q.sortOrder } } : { [q.sortBy]: q.sortOrder };
    const [items, total] = await Promise.all([
      scope.db.organizationMembership.findMany({ where, select: memberSelect, orderBy, ...pageArgs(q) }),
      scope.db.organizationMembership.count({ where }),
    ]);
    return { items, total };
  },

  findById: (scope: TenantScope, id: string) =>
    scope.db.organizationMembership.findFirst({ where: { id, organizationId: scope.organizationId }, select: memberSelect }),

  findByUser: (scope: TenantScope, userId: string) =>
    scope.db.organizationMembership.findFirst({ where: { userId, organizationId: scope.organizationId }, select: memberSelect }),

  isActiveMember: async (scope: TenantScope, userId: string) =>
    (await scope.db.organizationMembership.count({
      where: { userId, organizationId: scope.organizationId, status: 'ACTIVE' },
    })) > 0,

  countActiveOwners: (scope: TenantScope) =>
    scope.db.organizationMembership.count({
      where: { organizationId: scope.organizationId, status: 'ACTIVE', role: { key: 'ORG_OWNER' } },
    }),

  // Explicit selects: the tenant role may read only profile columns of users (never the password hash).
  findUserByEmail: (scope: TenantScope, email: string) =>
    scope.db.user.findUnique({ where: { email }, select: { id: true, email: true } }),
  /** passwordHash takes its database default '' (pending invitation); the tenant role cannot write it. */
  createPendingUser: (scope: TenantScope, email: string, fullName: string) =>
    scope.db.user.create({ data: { email, fullName }, select: { id: true, email: true } }),

  create: (scope: TenantScope, data: Omit<Prisma.OrganizationMembershipUncheckedCreateInput, 'organizationId'>) =>
    scope.db.organizationMembership.create({ data: { ...data, organizationId: scope.organizationId }, select: memberSelect }),

  update: (scope: TenantScope, id: string, data: Prisma.OrganizationMembershipUncheckedUpdateInput) =>
    scope.db.organizationMembership.update({ where: { id, organizationId: scope.organizationId }, data, select: memberSelect }),

  delete: (scope: TenantScope, id: string) =>
    scope.db.organizationMembership.deleteMany({ where: { id, organizationId: scope.organizationId, status: 'INVITED' } }),

  orgName: async (scope: TenantScope) =>
    (await scope.db.organization.findFirst({ where: { id: scope.organizationId }, select: { name: true } }))?.name ?? 'your firm',
};
