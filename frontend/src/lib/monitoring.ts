import * as Sentry from '@sentry/react';
import type { RootOptions } from 'react-dom/client';
import { MONITORING_DATA_COLLECTION, scrubMonitoringEvent } from '@lexflow/shared';

/**
 * Browser error monitoring (Sentry). A no-op unless VITE_SENTRY_DSN is set at build time.
 *
 * A Sentry DSN is public by design (it only allows sending events), which is why it may live in a
 * VITE_* variable. No other secret may ever be a VITE_* variable: everything VITE_* is shipped to
 * every browser.
 *
 * Privacy: no session replay, no tracing, `dataCollection` off, and every event goes through the
 * shared allow-list scrubber (no query strings, request bodies, users, emails, PAN, tokens).
 */
const DSN = (import.meta.env.VITE_SENTRY_DSN as string | undefined)?.trim();

export function initMonitoring(): boolean {
  if (!DSN) return false;
  Sentry.init({
    dsn: DSN,
    environment: (import.meta.env.VITE_SENTRY_ENVIRONMENT as string | undefined) ?? import.meta.env.MODE,
    dataCollection: MONITORING_DATA_COLLECTION satisfies Sentry.ExhaustiveDataCollection,
    maxBreadcrumbs: 30,
    beforeSend: (event) => scrubMonitoringEvent(event),
    beforeSendTransaction: (event) => scrubMonitoringEvent(event),
  });
  return true;
}

/** React 19 root error hooks: report render errors (also those caught by route error boundaries). */
export function monitoringRootOptions(enabled: boolean): RootOptions {
  if (!enabled) return {};
  return {
    onUncaughtError: Sentry.reactErrorHandler(),
    onCaughtError: Sentry.reactErrorHandler(),
    onRecoverableError: Sentry.reactErrorHandler(),
  };
}
