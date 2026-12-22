import { Prisma } from '@prisma/client';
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

// ---- BL-R1-10 firm export

/** Tables that hold login/session secrets rather than firm data: never exported. */
const EXPORT_EXCLUDED_MODELS = new Set(['UserSession']);

/** Every Prisma model scoped by organizationId, discovered from the schema so a new table is never forgotten. */
export const TENANT_EXPORT_MODELS = Prisma.dmmf.datamodel.models
  .filter((m) => !EXPORT_EXCLUDED_MODELS.has(m.name) && m.fields.some((f) => f.name === 'organizationId'))
  .map((m) => ({
    name: m.dbName ?? m.name,
    delegate: m.name.charAt(0).toLowerCase() + m.name.slice(1),
    hasId: m.fields.some((f) => f.name === 'id'),
  }));

type ExportDelegate = {
  findMany(args: {
    where: { organizationId: string };
    orderBy?: { id: 'asc' };
  }): Promise<Record<string, unknown>[]>;
};

export const organizationExportRepository = {
  organization: (scope: TenantScope) =>
    scope.db.organization.findFirst({ where: { id: scope.organizationId } }),

  members: (scope: TenantScope) =>
    scope.db.organizationMembership.findMany({
      where: { organizationId: scope.organizationId },
      select: {
        id: true,
        status: true,
        joinedAt: true,
        createdAt: true,
        role: { select: { key: true, name: true } },
        user: { select: { id: true, fullName: true, email: true } },
      },
      orderBy: { createdAt: 'asc' },
    }),

  /** Rows of one tenant table, this firm only (tenant scope + RLS). */
  table: (scope: TenantScope, model: (typeof TENANT_EXPORT_MODELS)[number]) => {
    const delegate = (scope.db as unknown as Record<string, ExportDelegate>)[model.delegate];
    if (!delegate) throw new Error(`No Prisma delegate for ${model.delegate}`);
    return delegate.findMany({
      where: { organizationId: scope.organizationId },
      ...(model.hasId ? { orderBy: { id: 'asc' as const } } : {}),
    });
  },
};
