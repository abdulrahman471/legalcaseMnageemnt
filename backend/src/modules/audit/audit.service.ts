import type { Prisma } from '@prisma/client';
import { withTenant, type Db, type TenantScope } from '../../shared/db/prisma';
import type { Actor, RequestMeta } from '../../shared/http/context';
import { pageMeta } from '../../shared/validation';
import { auditRepository } from './audit.repository';
import type { AuditEntry } from './audit.types';
import type { ListAuditLogsQuery } from './audit.validation';

/** Keys dropped from audit snapshots: credentials, tokens, hashes and integration keys (API keys, DSNs, access keys). */
const SECRET_KEY = /password|token|hash|secret|otp|cipher|api_?key|access_?key|dsn|credential|private_?key/i;

/**
 * Produces a JSON-safe, secret-free snapshot for before/after diffs: drops credential-like keys,
 * masks PAN, serialises Dates and BigInts.
 */
export function sanitizeForAudit(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === undefined || value === null) return undefined;
  return JSON.parse(
    JSON.stringify(value, (key, v: unknown) => {
      if (key && SECRET_KEY.test(key)) return undefined;
      if (key === 'pan' && typeof v === 'string') return `${'X'.repeat(Math.max(0, v.length - 4))}${v.slice(-4)}`;
      if (typeof v === 'bigint') return v.toString();
      return v;
    }),
  ) as Prisma.InputJsonValue;
}

export const auditService = {
  /** Records an action inside the caller's tenant transaction (atomic with the mutation). */
  async record(scope: TenantScope, actor: Actor, entry: AuditEntry): Promise<void> {
    await auditRepository.insert(scope.db, {
      organizationId: scope.organizationId,
      actorUserId: actor.auth.userId,
      action: entry.action,
      resourceType: entry.resourceType,
      resourceId: entry.resourceId ?? null,
      beforeJson: sanitizeForAudit(entry.before),
      afterJson: sanitizeForAudit(entry.after),
      metadataJson: sanitizeForAudit(entry.metadata),
      requestId: actor.meta.requestId,
      ipAddress: actor.meta.ip,
      userAgent: actor.meta.userAgent,
    });
  },

  /** Identity events (login, logout, password reset) recorded from a system transaction. */
  async recordIdentity(
    db: Db,
    meta: RequestMeta,
    entry: AuditEntry & { organizationId?: string | null; actorUserId?: string | null },
  ): Promise<void> {
    await auditRepository.insert(db, {
      organizationId: entry.organizationId ?? null,
      actorUserId: entry.actorUserId ?? null,
      action: entry.action,
      resourceType: entry.resourceType,
      resourceId: entry.resourceId ?? null,
      beforeJson: sanitizeForAudit(entry.before),
      afterJson: sanitizeForAudit(entry.after),
      metadataJson: sanitizeForAudit(entry.metadata),
      requestId: meta.requestId,
      ipAddress: meta.ip,
      userAgent: meta.userAgent,
    });
  },

  list(actor: Actor, q: ListAuditLogsQuery) {
    return withTenant(actor.auth.organizationId, async (scope) => {
      const { items, total } = await auditRepository.list(scope, q);
      return { items, meta: pageMeta(q, total) };
    });
  },

  resourceTypes: (actor: Actor) =>
    withTenant(actor.auth.organizationId, (scope) => auditRepository.distinctResourceTypes(scope)),
};
