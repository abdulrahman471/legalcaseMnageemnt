import type { Prisma } from '@prisma/client';
import type { TenantScope } from '../../shared/db/prisma';
import { pageArgs } from '../../shared/validation';
import type { ListClientsQuery } from './clients.validation';

const listInclude = {
  _count: { select: { cases: true } },
} satisfies Prisma.ClientInclude;

export const clientsRepository = {
  async list(scope: TenantScope, q: ListClientsQuery) {
    const where: Prisma.ClientWhereInput = {
      organizationId: scope.organizationId,
      archivedAt: q.archived ? { not: null } : null,
      ...(q.clientType ? { clientType: q.clientType } : {}),
      ...(q.status ? { status: q.status } : {}),
      ...(q.search
        ? {
            OR: [
              { name: { contains: q.search, mode: 'insensitive' } },
              { email: { contains: q.search, mode: 'insensitive' } },
              { phone: { contains: q.search } },
              { city: { contains: q.search, mode: 'insensitive' } },
              { contacts: { some: { name: { contains: q.search, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    };
    const [items, total] = await Promise.all([
      scope.db.client.findMany({ where, include: listInclude, orderBy: { [q.sortBy]: q.sortOrder }, ...pageArgs(q) }),
      scope.db.client.count({ where }),
    ]);
    return { items, total };
  },

  findById: (scope: TenantScope, id: string) =>
    scope.db.client.findFirst({
      where: { id, organizationId: scope.organizationId },
      include: {
        ...listInclude,
        contacts: { orderBy: [{ isPrimary: 'desc' }, { name: 'asc' }] },
        createdBy: { select: { id: true, fullName: true } },
      },
    }),

  countOpenCases: (scope: TenantScope, clientId: string) =>
    scope.db.case.count({
      where: { organizationId: scope.organizationId, primaryClientId: clientId, status: { in: ['OPEN', 'ON_HOLD'] }, archivedAt: null },
    }),

  create: (scope: TenantScope, data: Omit<Prisma.ClientUncheckedCreateInput, 'organizationId'>) =>
    scope.db.client.create({ data: { ...data, organizationId: scope.organizationId } }),

  update: (scope: TenantScope, id: string, data: Prisma.ClientUncheckedUpdateInput) =>
    scope.db.client.update({ where: { id, organizationId: scope.organizationId }, data }),

  createContact: (scope: TenantScope, clientId: string, data: Omit<Prisma.ClientContactUncheckedCreateInput, 'organizationId' | 'clientId'>) =>
    scope.db.clientContact.create({ data: { ...data, clientId, organizationId: scope.organizationId } }),

  findContact: (scope: TenantScope, clientId: string, contactId: string) =>
    scope.db.clientContact.findFirst({ where: { id: contactId, clientId, organizationId: scope.organizationId } }),

  updateContact: (scope: TenantScope, contactId: string, data: Prisma.ClientContactUncheckedUpdateInput) =>
    scope.db.clientContact.update({ where: { id: contactId, organizationId: scope.organizationId }, data }),

  deleteContact: (scope: TenantScope, contactId: string) =>
    scope.db.clientContact.delete({ where: { id: contactId, organizationId: scope.organizationId } }),

  clearPrimaryContact: (scope: TenantScope, clientId: string) =>
    scope.db.clientContact.updateMany({ where: { clientId, organizationId: scope.organizationId }, data: { isPrimary: false } }),
};
