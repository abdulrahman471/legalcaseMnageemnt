import type { Prisma } from '@prisma/client';
import type { TenantScope } from '../../shared/db/prisma';
import { pageArgs } from '../../shared/validation';
import type { ListCourtsQuery } from './courts.validation';

/** Global directory entries + this firm's own entries. (RLS enforces the same rule.) */
const visibleTo = (scope: TenantScope): Prisma.CourtWhereInput => ({
  OR: [{ organizationId: null }, { organizationId: scope.organizationId }],
});

const locationVisible = (scope: TenantScope) => ({ OR: [{ organizationId: null }, { organizationId: scope.organizationId }] });

export const courtsRepository = {
  types: (scope: TenantScope) => scope.db.courtType.findMany({ orderBy: { sortOrder: 'asc' } }),
  findType: (scope: TenantScope, id: string) => scope.db.courtType.findUnique({ where: { id } }),

  async list(scope: TenantScope, q: ListCourtsQuery) {
    const where: Prisma.CourtWhereInput = {
      AND: [
        visibleTo(scope),
        q.courtTypeCode ? { courtType: { code: q.courtTypeCode } } : {},
        q.state ? { state: q.state } : {},
        q.search
          ? {
              OR: [
                { name: { contains: q.search, mode: 'insensitive' } },
                { shortName: { contains: q.search, mode: 'insensitive' } },
                { city: { contains: q.search, mode: 'insensitive' } },
                { district: { contains: q.search, mode: 'insensitive' } },
              ],
            }
          : {},
      ],
    };
    const [items, total] = await Promise.all([
      scope.db.court.findMany({
        where,
        include: { courtType: true, _count: { select: { locations: { where: locationVisible(scope) } } } },
        orderBy: [{ courtType: { sortOrder: 'asc' } }, { [q.sortBy]: q.sortOrder }],
        ...pageArgs(q),
      }),
      scope.db.court.count({ where }),
    ]);
    return { items, total };
  },

  findById: (scope: TenantScope, id: string) =>
    scope.db.court.findFirst({
      where: { id, ...visibleTo(scope) },
      include: {
        courtType: true,
        _count: { select: { locations: { where: locationVisible(scope) } } },
        locations: {
          where: locationVisible(scope),
          orderBy: { benchName: 'asc' },
          include: { courtrooms: { where: locationVisible(scope), orderBy: { roomNumber: 'asc' } } },
        },
      },
    }),

  findLocation: (scope: TenantScope, id: string) =>
    scope.db.courtLocation.findFirst({ where: { id, ...locationVisible(scope) } }),

  findCourtroom: (scope: TenantScope, id: string) =>
    scope.db.courtroom.findFirst({ where: { id, ...locationVisible(scope) }, include: { courtLocation: true } }),

  create: (scope: TenantScope, data: Omit<Prisma.CourtUncheckedCreateInput, 'organizationId' | 'isGlobal'>) =>
    scope.db.court.create({ data: { ...data, organizationId: scope.organizationId, isGlobal: false } }),

  update: (scope: TenantScope, id: string, data: Prisma.CourtUncheckedUpdateInput) =>
    scope.db.court.update({ where: { id }, data }),

  createLocation: (scope: TenantScope, courtId: string, data: Omit<Prisma.CourtLocationUncheckedCreateInput, 'organizationId' | 'courtId'>) =>
    scope.db.courtLocation.create({ data: { ...data, courtId, organizationId: scope.organizationId } }),

  createCourtroom: (scope: TenantScope, courtLocationId: string, data: Omit<Prisma.CourtroomUncheckedCreateInput, 'organizationId' | 'courtLocationId'>) =>
    scope.db.courtroom.create({ data: { ...data, courtLocationId, organizationId: scope.organizationId } }),

  courtroomExists: async (scope: TenantScope, courtLocationId: string, roomNumber: string) =>
    (await scope.db.courtroom.count({
      where: { courtLocationId, roomNumber: { equals: roomNumber, mode: 'insensitive' }, ...locationVisible(scope) },
    })) > 0,
};
