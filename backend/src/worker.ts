// Must stay the first import: error monitoring hooks into modules as they load.
import './instrument';
import { logger } from './config/logger';
import { startExtractionWorker } from './jobs/extraction-worker';
import { disconnectDatabases, prisma, withSystem } from './shared/db/prisma';
import { flushMonitoring } from './shared/monitoring/sentry';

/**
 * Standalone background worker (document text extraction), for running apart from the API:
 *   pnpm --filter @lexflow/backend worker     (development)
 *   node dist/worker.js                        (built image; set EXTRACTION_WORKER_ENABLED=false on the API)
 */
async function main(): Promise<void> {
  await prisma.$connect();
  await withSystem((db) => db.$queryRaw`SELECT 1`);
  const stop = startExtractionWorker();
  const shutdown = (signal: string) => {
    logger.info(`${signal} received — stopping worker`);
    void stop()
      .then(() => Promise.allSettled([disconnectDatabases(), flushMonitoring()]))
      .finally(() => process.exit(0));
    setTimeout(() => process.exit(1), 30_000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err: unknown) => {
  logger.fatal({ err }, 'Worker failed to start');
  void flushMonitoring().finally(() => process.exit(1));
});
