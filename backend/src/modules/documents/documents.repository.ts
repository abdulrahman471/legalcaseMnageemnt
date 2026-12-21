import type { Prisma } from '@prisma/client';
import type { TenantScope } from '../../shared/db/prisma';
import { pageArgs } from '../../shared/validation';
import type { ListDocumentsQuery } from './documents.validation';

export const documentInclude = {
  case: { select: { id: true, caseRef: true, title: true } },
  client: { select: { id: true, name: true } },
  uploadedBy: { select: { id: true, fullName: true } },
  versions: {
    orderBy: { versionNumber: 'desc' },
    take: 1,
    select: {
      versionNumber: true,
      originalFilename: true,
      mimeType: true,
      sizeBytes: true,
      sha256Checksum: true,
      storageKey: true,
      createdAt: true,
    },
  },
} satisfies Prisma.DocumentInclude;

export const documentsRepository = {
  async list(scope: TenantScope, where: Prisma.DocumentWhereInput, q: ListDocumentsQuery) {
    const fullWhere: Prisma.DocumentWhereInput = { AND: [where, { organizationId: scope.organizationId, deletedAt: null }] };
    const [items, total] = await Promise.all([
      scope.db.document.findMany({ where: fullWhere, include: documentInclude, orderBy: { [q.sortBy]: q.sortOrder }, ...pageArgs(q) }),
      scope.db.document.count({ where: fullWhere }),
    ]);
    return { items, total };
  },

  findAccessible: (scope: TenantScope, id: string, access: Prisma.DocumentWhereInput) =>
    scope.db.document.findFirst({
      where: { AND: [access, { id, organizationId: scope.organizationId, deletedAt: null }] },
      include: documentInclude,
    }),

  create: (scope: TenantScope, data: Omit<Prisma.DocumentUncheckedCreateInput, 'organizationId'>) =>
    scope.db.document.create({ data: { ...data, organizationId: scope.organizationId } }),

  createVersion: (scope: TenantScope, data: Omit<Prisma.DocumentVersionUncheckedCreateInput, 'organizationId'>) =>
    scope.db.documentVersion.create({ data: { ...data, organizationId: scope.organizationId } }),

  update: (scope: TenantScope, id: string, data: Prisma.DocumentUncheckedUpdateInput) =>
    scope.db.document.update({ where: { id, organizationId: scope.organizationId }, data, include: documentInclude }),

  logAccess: (
    scope: TenantScope,
    data: { documentId: string; versionNumber: number; userId: string; action: string; ipAddress: string | null; userAgent: string | null },
  ) => scope.db.documentAccessLog.create({ data: { ...data, organizationId: scope.organizationId } }),

  recentAccess: (scope: TenantScope, documentId: string, take = 50) =>
    scope.db.documentAccessLog.findMany({
      where: { organizationId: scope.organizationId, documentId },
      include: { user: { select: { id: true, fullName: true } } },
      orderBy: { createdAt: 'desc' },
      take,
    }),

  countForCase: (scope: TenantScope, caseId: string) =>
    scope.db.document.count({ where: { organizationId: scope.organizationId, caseId, deletedAt: null } }),
};
