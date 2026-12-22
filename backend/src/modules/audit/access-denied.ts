import type { Request } from 'express';
import { logger } from '../../config/logger';
import { withSystem, withTenant } from '../../shared/db/prisma';
import { requestMeta } from '../../shared/http/context';
import { auditService } from './audit.service';

/**
 * SEC-GAP-02 / BL-R1-04 — records refused access in the audit log.
 *
 *  * 403 for a member of the firm                → `access.denied` in that firm's audit log.
 *  * 404 NOT_FOUND on a URL that names a record  → `access.not_found` (this is what a URL-tampering
 *    attempt with another firm's ID looks like: tenant scoping answers 404, never 403).
 *  * 403 because the user is not a member of the organization named in X-Organization-Id
 *                                                → `access.denied_organization`, written as an
 *    identity event (no tenant), so the targeted firm's data is never touched.
 *
 * Stored: actor, method, the route with IDs replaced by :id, the IDs, status and error code.
 * Never stored: request body, query string values, headers other than the user agent.
 *
 * Throttled per actor + action + route (60 s window, per process). The first event in a window is
 * written; later ones are counted and the count is reported on the next written event.
 */
const UUID_G = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const WINDOW_MS = 60_000;
const MAX_KEYS = 10_000;
const windows = new Map<string, { start: number; suppressed: number }>();

const RESOURCE_TYPES: Record<string, string> = {
  clients: 'Client',
  cases: 'Case',
  hearings: 'Hearing',
  documents: 'Document',
  tasks: 'Task',
  lawyers: 'LawyerProfile',
  courts: 'Court',
  users: 'OrganizationMembership',
  roles: 'Role',
  notifications: 'Notification',
  'audit-logs': 'AuditLog',
  organizations: 'Organization',
};

/** Returns how many earlier events were suppressed, or null when this one is throttled. */
function admit(key: string, now = Date.now()): number | null {
  const w = windows.get(key);
  if (w && now - w.start < WINDOW_MS) {
    w.suppressed++;
    return null;
  }
  if (windows.size >= MAX_KEYS) windows.clear();
  windows.set(key, { start: now, suppressed: 0 });
  return w?.suppressed ?? 0;
}

export async function auditRefusedAccess(req: Request, status: number, code: string): Promise<void> {
  const ids = req.path.match(UUID_G) ?? [];
  const route = req.path.replace(UUID_G, ':id');
  const segment = route.replace(/^\/api\/v\d+\//, '').split('/')[0] ?? '';
  const base = { method: req.method, route, ids, status, code };

  try {
    if (req.member) {
      const action = status === 403 ? 'access.denied' : status === 404 && code === 'NOT_FOUND' && ids.length > 0 ? 'access.not_found' : null;
      if (!action) return;
      const suppressed = admit(`${req.member.userId}|${action}|${req.method} ${route}`);
      if (suppressed === null) return;
      await withTenant(req.member.organizationId, (scope) =>
        auditService.record(scope, { auth: req.member!, meta: requestMeta(req) }, {
          action,
          resourceType: RESOURCE_TYPES[segment] ?? 'Route',
          resourceId: ids.at(-1) ?? null,
          metadata: { ...base, suppressedSinceLast: suppressed },
        }),
      );
      return;
    }
    // Signed in, but refused before membership was established (wrong or foreign organization).
    if (status === 403 && req.authUser) {
      const suppressed = admit(`${req.authUser.userId}|access.denied_organization|${req.method} ${route}`);
      if (suppressed === null) return;
      const header = req.get('x-organization-id');
      const target = header && /^[0-9a-f-]{36}$/i.test(header) ? header : null;
      await withSystem((db) =>
        auditService.recordIdentity(db, requestMeta(req), {
          action: 'access.denied_organization',
          resourceType: 'Organization',
          resourceId: null,
          actorUserId: req.authUser!.userId,
          organizationId: null,
          metadata: { ...base, targetOrganizationId: target, suppressedSinceLast: suppressed },
        }),
      );
    }
  } catch (err) {
    // Auditing a refusal must never turn the refusal into a 500.
    logger.error({ err, requestId: req.requestId }, 'Failed to audit refused access');
  }
}

/** Test hook: forget throttling state. */
export const resetRefusedAccessThrottle = () => windows.clear();
