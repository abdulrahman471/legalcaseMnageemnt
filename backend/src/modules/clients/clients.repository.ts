import { Prisma } from '@prisma/client';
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
      scope.db.client.findMany({
        where,
        include: listInclude,
        orderBy: { [q.sortBy]: q.sortOrder },
        ...pageArgs(q),
      }),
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

  /**
   * BL-R1-01: ids of possible duplicates in this firm. Names compare case- and space-insensitively;
   * phones by their last 10 digits (so "+91 98765 43210" matches "09876543210"); a PAN can only be
   * narrowed by its last 4 here (it is encrypted) and is confirmed by the service after decryption.
   */
  async duplicateCandidateIds(
    scope: TenantScope,
    q: { name?: string; email?: string; phoneDigits?: string; panLast4?: string; excludeId?: string },
  ): Promise<string[]> {
    const or: Prisma.Sql[] = [];
    if (q.name) or.push(Prisma.sql`lower(btrim(regexp_replace(name, '\\s+', ' ', 'g'))) = ${q.name}`);
    if (q.email) or.push(Prisma.sql`lower(email) = ${q.email}`);
    if (q.phoneDigits) {
      or.push(Prisma.sql`right(regexp_replace(coalesce(phone, ''), '\\D', '', 'g'), 10) = ${q.phoneDigits}`);
      or.push(
        Prisma.sql`right(regexp_replace(coalesce("alternatePhone", ''), '\\D', '', 'g'), 10) = ${q.phoneDigits}`,
      );
    }
    if (q.panLast4) {
      or.push(Prisma.sql`"panLast4" = ${q.panLast4}`);
      or.push(Prisma.sql`right(pan, 4) = ${q.panLast4}`);
    }
    if (!or.length) return [];
    const rows = await scope.db.$queryRaw<{ id: string }[]>`
      SELECT id FROM clients
      WHERE "organizationId" = ${scope.organizationId}::uuid
        ${q.excludeId ? Prisma.sql`AND id <> ${q.excludeId}::uuid` : Prisma.empty}
        AND (${Prisma.join(or, ' OR ')})
      ORDER BY "archivedAt" NULLS FIRST, "createdAt" DESC
      LIMIT 25`;
    return rows.map((r) => r.id);
  },

  findManyForDuplicateCheck: (scope: TenantScope, ids: string[]) =>
    scope.db.client.findMany({
      where: { organizationId: scope.organizationId, id: { in: ids } },
      select: {
        id: true,
        name: true,
        clientType: true,
        status: true,
        archivedAt: true,
        email: true,
        phone: true,
        alternatePhone: true,
        pan: true,
        panCiphertext: true,
      },
    }),

  countOpenCases: (scope: TenantScope, clientId: string) =>
    scope.db.case.count({
      where: {
        organizationId: scope.organizationId,
        primaryClientId: clientId,
        status: { in: ['OPEN', 'ON_HOLD'] },
        archivedAt: null,
      },
    }),

  create: (scope: TenantScope, data: Omit<Prisma.ClientUncheckedCreateInput, 'organizationId'>) =>
    scope.db.client.create({ data: { ...data, organizationId: scope.organizationId } }),

  update: (scope: TenantScope, id: string, data: Prisma.ClientUncheckedUpdateInput) =>
    scope.db.client.update({ where: { id, organizationId: scope.organizationId }, data }),

  createContact: (
    scope: TenantScope,
    clientId: string,
    data: Omit<Prisma.ClientContactUncheckedCreateInput, 'organizationId' | 'clientId'>,
  ) => scope.db.clientContact.create({ data: { ...data, clientId, organizationId: scope.organizationId } }),

  findContact: (scope: TenantScope, clientId: string, contactId: string) =>
    scope.db.clientContact.findFirst({
      where: { id: contactId, clientId, organizationId: scope.organizationId },
    }),

  updateContact: (scope: TenantScope, contactId: string, data: Prisma.ClientContactUncheckedUpdateInput) =>
    scope.db.clientContact.update({ where: { id: contactId, organizationId: scope.organizationId }, data }),

  deleteContact: (scope: TenantScope, contactId: string) =>
    scope.db.clientContact.delete({ where: { id: contactId, organizationId: scope.organizationId } }),

  clearPrimaryContact: (scope: TenantScope, clientId: string) =>
    scope.db.clientContact.updateMany({
      where: { clientId, organizationId: scope.organizationId },
      data: { isPrimary: false },
    }),
};
