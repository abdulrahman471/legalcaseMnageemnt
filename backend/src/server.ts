// Must stay the first import: error monitoring hooks into modules as they load.
import './instrument';
import { config } from './config/env';
import { integrations } from './config/integrations';
import { logger } from './config/logger';
import { createApp } from './app';
import { startExtractionWorker } from './jobs/extraction-worker';
import { disconnectDatabases, prisma, withSystem } from './shared/db/prisma';
import { flushMonitoring } from './shared/monitoring/sentry';

/** One line per integration: name, enabled, provider and missing variable NAMES (never values). */
function logIntegrationStatus(): void {
  for (const [name, i] of Object.entries(integrations)) {
    logger.info(
      { integration: name, enabled: i.enabled, provider: i.provider, missing: i.missing },
      `Integration ${name}: ${i.enabled ? 'enabled' : 'disabled'} (${i.provider})${i.missing.length ? ` — to enable set ${i.missing.join(', ')}` : ''}`,
    );
  }
  for (const warning of config.configWarnings) logger.warn(warning);
}

async function main(): Promise<void> {
  await prisma.$connect();
  await prisma.$queryRaw`SELECT 1`;
  // Fail fast if the identity-flow login (lexflow_system) is missing or misconfigured.
  await withSystem((db) => db.$queryRaw`SELECT 1`);
  logger.info('PostgreSQL connections verified (runtime + system)');
  logIntegrationStatus();

  const server = createApp().listen(config.APP_PORT, () => {
    logger.info(`LEXFLOW API listening on http://localhost:${config.APP_PORT}/api/v1 (${config.NODE_ENV})`);
  });
  // Document text extraction runs beside the API unless it is deployed as its own worker process.
  const stopWorker = config.EXTRACTION_WORKER_ENABLED ? startExtractionWorker() : async () => {};

  const shutdown = (signal: string) => {
    logger.info(`${signal} received — shutting down`);
    server.close(() => {
      void stopWorker()
        .then(() => Promise.allSettled([disconnectDatabases(), flushMonitoring()]))
        .finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err: unknown) => {
  logger.fatal({ err }, 'API failed to start');
  void flushMonitoring().finally(() => process.exit(1));
});
