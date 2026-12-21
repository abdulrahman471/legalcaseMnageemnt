import type { Prisma } from '@prisma/client';
import type { TenantScope } from '../../shared/db/prisma';

const include = { author: { select: { id: true, fullName: true } } } satisfies Prisma.CaseNoteInclude;

export const notesRepository = {
  listForCase: (scope: TenantScope, caseId: string) =>
    scope.db.caseNote.findMany({
      where: { caseId, organizationId: scope.organizationId, deletedAt: null },
      include,
      orderBy: { createdAt: 'asc' },
    }),

  findById: (scope: TenantScope, id: string) =>
    scope.db.caseNote.findFirst({ where: { id, organizationId: scope.organizationId, deletedAt: null }, include }),

  create: (scope: TenantScope, data: Omit<Prisma.CaseNoteUncheckedCreateInput, 'organizationId'>) =>
    scope.db.caseNote.create({ data: { ...data, organizationId: scope.organizationId }, include }),

  update: (scope: TenantScope, id: string, data: Prisma.CaseNoteUncheckedUpdateInput) =>
    scope.db.caseNote.update({ where: { id, organizationId: scope.organizationId }, data, include }),
};
