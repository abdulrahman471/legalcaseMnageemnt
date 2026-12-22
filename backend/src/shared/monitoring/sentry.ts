import { createHash } from 'node:crypto';
import * as Sentry from '@sentry/node';
import { MONITORING_DATA_COLLECTION, scrubMonitoringEvent } from '@lexflow/shared';
import { config } from '../../config/env';

/**
 * Backend error monitoring (Sentry). A no-op unless SENTRY_DSN is set.
 *
 * Privacy: `dataCollection` turned off (v11's replacement for `sendDefaultPii: false`), every event and transaction goes through the shared allow-list
 * scrubber, and only server errors (5xx) are reported — never 4xx. Each report carries at most:
 * requestId, route pattern, status and a one-way hash of the organization id.
 */
let enabled = false;

export function initMonitoring(): boolean {
  if (!config.SENTRY_DSN || enabled) return enabled;
  Sentry.init({
    dsn: config.SENTRY_DSN,
    environment: config.SENTRY_ENVIRONMENT ?? config.NODE_ENV,
    tracesSampleRate: config.SENTRY_TRACES_SAMPLE_RATE,
    // SDK v11 equivalent of `sendDefaultPii: false` (that option no longer exists): collect nothing personal.
    dataCollection: MONITORING_DATA_COLLECTION satisfies Sentry.ExhaustiveDataCollection,
    includeLocalVariables: false,
    maxBreadcrumbs: 30,
    beforeSend: (event) => scrubMonitoringEvent(event),
    beforeSendTransaction: (event) => scrubMonitoringEvent(event),
  });
  enabled = true;
  return enabled;
}

export const monitoringEnabled = (): boolean => enabled;

/** One-way, truncated hash: lets errors be grouped per firm without sending the organization id. */
export const hashOrganizationId = (organizationId: string): string =>
  createHash('sha256').update(`lexflow-org:${organizationId}`).digest('hex').slice(0, 16);

export interface ServerErrorContext {
  requestId: string;
  route: string;
  status: number;
  organizationId?: string;
}

/** Reports an unexpected server error (5xx). 4xx responses are expected outcomes and never reported. */
export function captureServerError(err: unknown, ctx: ServerErrorContext): void {
  if (!enabled || ctx.status < 500) return;
  Sentry.withScope((scope) => {
    scope.setTag('requestId', ctx.requestId);
    scope.setTag('route', ctx.route);
    scope.setTag('status', String(ctx.status));
    if (ctx.organizationId) scope.setTag('orgHash', hashOrganizationId(ctx.organizationId));
    Sentry.captureException(err);
  });
}

/** Flushes queued events before the process exits. */
export async function flushMonitoring(timeoutMs = 2_000): Promise<void> {
  if (enabled) await Sentry.flush(timeoutMs);
}
