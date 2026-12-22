/**
 * Loaded FIRST by server.ts (before Express and Prisma are imported) so that error monitoring can
 * hook into them. Does nothing unless SENTRY_DSN is set.
 */
import { initMonitoring } from './shared/monitoring/sentry';

initMonitoring();
