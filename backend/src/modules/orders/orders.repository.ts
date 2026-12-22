import type { Prisma } from '@prisma/client';
import type { TenantScope } from '../../shared/db/prisma';

/** Most pages read from one order (orders are short; a long file is cut, and the reply says so). */
export const MAX_PAGES = 200;

export const ordersRepository = {
  /** A live document the caller may open. */
  document: (scope: TenantScope, id: string, access: Prisma.DocumentWhereInput) =>
    scope.db.document.findFirst({
      where: { AND: [access, { id, organizationId: scope.organizationId, deletedAt: null }] },
      select: { id: true, title: true, category: true, caseId: true, currentVersion: true },
    }),

  /** The text extraction of the document's current version. */
  extraction: (scope: TenantScope, documentId: string, versionNumber: number) =>
    scope.db.documentExtraction.findFirst({
      where: { organizationId: scope.organizationId, documentId, versionNumber },
      select: { id: true, status: true, pageCount: true },
    }),

  chunks: (scope: TenantScope, extractionId: string) =>
    scope.db.documentChunk.findMany({
      where: { organizationId: scope.organizationId, extractionId, pageNumber: { lte: MAX_PAGES } },
      select: { pageNumber: true, pageIsSection: true, chunkIndex: true, text: true },
      orderBy: [{ pageNumber: 'asc' }, { chunkIndex: 'asc' }],
    }),

  /** Open duties on the matter, to avoid recording the same one twice. */
  openObligations: (scope: TenantScope, caseId: string) =>
    scope.db.obligation.findMany({
      where: { organizationId: scope.organizationId, caseId, status: { in: ['OPEN', 'IN_PROGRESS'] } },
      select: { title: true, dueDate: true },
    }),
};
