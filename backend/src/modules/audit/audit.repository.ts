import type { Prisma } from '@prisma/client';
import type { Db, TenantScope } from '../../shared/db/prisma';
import { pageArgs } from '../../shared/validation';
import type { ListAuditLogsQuery } from './audit.validation';

const select = {
  id: true,
  action: true,
  resourceType: true,
  resourceId: true,
  beforeJson: true,
  afterJson: true,
  metadataJson: true,
  requestId: true,
  ipAddress: true,
  userAgent: true,
  createdAt: true,
  actor: { select: { id: true, fullName: true, email: true } },
} satisfies Prisma.AuditLogSelect;

export const auditRepository = {
  /** INSERT only — the table is append-only (no UPDATE/DELETE privilege + trigger). */
  insert(db: Db, data: Prisma.AuditLogUncheckedCreateInput) {
    return db.auditLog.create({ data, select: { id: true } });
  },

  async list(scope: TenantScope, q: ListAuditLogsQuery) {
    const where: Prisma.AuditLogWhereInput = {
      organizationId: scope.organizationId,
      ...(q.actorUserId ? { actorUserId: q.actorUserId } : {}),
      ...(q.resourceType ? { resourceType: q.resourceType } : {}),
      ...(q.resourceId ? { resourceId: q.resourceId } : {}),
      ...(q.action ? { action: { contains: q.action, mode: 'insensitive' } } : {}),
      ...(q.from || q.to ? { createdAt: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lte: q.to } : {}) } } : {}),
    };
    const [items, total] = await Promise.all([
      scope.db.auditLog.findMany({ where, select, orderBy: { createdAt: q.sortOrder }, ...pageArgs(q) }),
      scope.db.auditLog.count({ where }),
    ]);
    return { items, total };
  },

  async distinctResourceTypes(scope: TenantScope) {
    const rows = await scope.db.auditLog.findMany({
      where: { organizationId: scope.organizationId },
      distinct: ['resourceType'],
      select: { resourceType: true },
      orderBy: { resourceType: 'asc' },
    });
    return rows.map((r) => r.resourceType);
  },
};
