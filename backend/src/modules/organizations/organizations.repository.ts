import type { Prisma } from '@prisma/client';
import type { TenantScope } from '../../shared/db/prisma';

export const organizationsRepository = {
  findCurrent: (scope: TenantScope) =>
    scope.db.organization.findFirst({
      where: { id: scope.organizationId, deletedAt: null },
      include: { _count: { select: { memberships: { where: { status: 'ACTIVE' } } } } },
    }),

  update: (scope: TenantScope, data: Prisma.OrganizationUpdateInput) =>
    scope.db.organization.update({
      where: { id: scope.organizationId },
      data,
      include: { _count: { select: { memberships: { where: { status: 'ACTIVE' } } } } },
    }),

  /** Atomically reserves the next case number (row lock via UPDATE ... RETURNING). */
  async nextCaseSequence(scope: TenantScope): Promise<{ prefix: string; seq: number }> {
    const rows = await scope.db.$queryRaw<{ caseRefPrefix: string; nextCaseSeq: number }[]>`
      UPDATE "organizations" SET "nextCaseSeq" = "nextCaseSeq" + 1
      WHERE "id" = ${scope.organizationId}::uuid
      RETURNING "caseRefPrefix", "nextCaseSeq" - 1 AS "nextCaseSeq"`;
    const row = rows[0];
    if (!row) throw new Error('Organization not found while reserving a case number');
    return { prefix: row.caseRefPrefix, seq: Number(row.nextCaseSeq) };
  },
};
