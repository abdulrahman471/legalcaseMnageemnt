import type { Prisma } from '@prisma/client';
import type { TenantScope } from '../../shared/db/prisma';
import { pageArgs } from '../../shared/validation';
import type { ListDeletedDocumentsQuery, ListDocumentsQuery } from './documents.validation';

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

export const deletedDocumentInclude = {
  ...documentInclude,
  deletedBy: { select: { id: true, fullName: true } },
} satisfies Prisma.DocumentInclude;

export const documentsRepository = {
  /** Every version of a document, oldest first (integrity check). */
  allVersions: (scope: TenantScope, documentId: string) =>
    scope.db.documentVersion.findMany({
      where: { organizationId: scope.organizationId, documentId },
      select: { versionNumber: true, originalFilename: true, sizeBytes: true, sha256Checksum: true, storageKey: true, createdAt: true },
      orderBy: { versionNumber: 'asc' },
    }),

  /** Versions with this exact content on documents the caller may read. */
  versionsByChecksum: (scope: TenantScope, sha256: string, access: Prisma.DocumentWhereInput) =>
    scope.db.documentVersion.findMany({
      where: { organizationId: scope.organizationId, sha256Checksum: sha256, document: { AND: [{ deletedAt: null }, access] } },
      select: {
        versionNumber: true,
        createdAt: true,
        uploadedBy: { select: { fullName: true } },
        document: { select: { id: true, title: true, currentVersion: true, case: { select: { id: true, caseRef: true } } } },
      },
      orderBy: { createdAt: 'asc' },
      take: 20,
    }),

  /** CASE-CLIENT: a matter's documents follow its primary client when that client changes. */
  relinkCaseClient: async (scope: TenantScope, caseId: string, fromClientId: string, toClientId: string) =>
    (
      await scope.db.document.updateMany({
        where: { organizationId: scope.organizationId, caseId, clientId: fromClientId },
        data: { clientId: toClientId },
      })
    ).count,

  /** Whether the client has a matter matching `caseWhere` (same rule as client-only document reads). */
  async clientHasCase(scope: TenantScope, clientId: string, caseWhere: Prisma.CaseWhereInput): Promise<boolean> {
    const n = await scope.db.client.count({
      where: { id: clientId, organizationId: scope.organizationId, cases: { some: caseWhere } },
    });
    return n > 0;
  },

  async list(scope: TenantScope, where: Prisma.DocumentWhereInput, q: ListDocumentsQuery) {
    const fullWhere: Prisma.DocumentWhereInput = { AND: [where, { organizationId: scope.organizationId, deletedAt: null }] };
    const [items, total] = await Promise.all([
      scope.db.document.findMany({ where: fullWhere, include: documentInclude, orderBy: { [q.sortBy]: q.sortOrder }, ...pageArgs(q) }),
      scope.db.document.count({ where: fullWhere }),
    ]);
    return { items, total };
  },

  /** Soft-deleted documents only, most recently deleted first by default. */
  async listDeleted(scope: TenantScope, where: Prisma.DocumentWhereInput, q: ListDeletedDocumentsQuery) {
    const fullWhere: Prisma.DocumentWhereInput = { AND: [where, { organizationId: scope.organizationId, deletedAt: { not: null } }] };
    const [items, total] = await Promise.all([
      scope.db.document.findMany({ where: fullWhere, include: deletedDocumentInclude, orderBy: [{ [q.sortBy]: q.sortOrder }, { id: 'asc' }], ...pageArgs(q) }),
      scope.db.document.count({ where: fullWhere }),
    ]);
    return { items, total };
  },

  findAccessible: (scope: TenantScope, id: string, access: Prisma.DocumentWhereInput) =>
    scope.db.document.findFirst({
      where: { AND: [access, { id, organizationId: scope.organizationId, deletedAt: null }] },
      include: documentInclude,
    }),

  findAccessibleDeleted: (scope: TenantScope, id: string, access: Prisma.DocumentWhereInput) =>
    scope.db.document.findFirst({
      where: { AND: [access, { id, organizationId: scope.organizationId, deletedAt: { not: null } }] },
      include: documentInclude,
    }),

  create: (scope: TenantScope, data: Omit<Prisma.DocumentUncheckedCreateInput, 'organizationId'>) =>
    scope.db.document.create({ data: { ...data, organizationId: scope.organizationId } }),

  createVersion: (scope: TenantScope, data: Omit<Prisma.DocumentVersionUncheckedCreateInput, 'organizationId'>) =>
    scope.db.documentVersion.create({ data: { ...data, organizationId: scope.organizationId } }),

  /** Full version history, newest first. */
  listVersions: (scope: TenantScope, documentId: string) =>
    scope.db.documentVersion.findMany({
      where: { organizationId: scope.organizationId, documentId },
      include: { uploadedBy: { select: { id: true, fullName: true } } },
      orderBy: { versionNumber: 'desc' },
    }),

  findVersion: (scope: TenantScope, documentId: string, versionId: string) =>
    scope.db.documentVersion.findFirst({ where: { id: versionId, organizationId: scope.organizationId, documentId } }),

  /**
   * Compare-and-set of currentVersion: returns false when another upload moved it first, so two
   * concurrent "new version" requests can never both claim the same number.
   */
  async bumpCurrentVersion(scope: TenantScope, id: string, expected: number, next: number): Promise<boolean> {
    const r = await scope.db.document.updateMany({
      where: { id, organizationId: scope.organizationId, currentVersion: expected, deletedAt: null },
      data: { currentVersion: next },
    });
    return r.count === 1;
  },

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
