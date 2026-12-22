import { config } from '../config/env';
import { logger } from '../config/logger';
import { processNextExtraction } from '../modules/intelligence/intelligence.service';
import { stopExtractions } from '../shared/extraction/runner';

/**
 * Polls the document-extraction queue. One job at a time per worker (each job already runs in its
 * own child process); run more workers, or the standalone `worker` process, for more throughput.
 * Returns a stop function: it kills a running extraction child (the job is retried later) and waits
 * for the loop to record that and exit.
 */
export function startExtractionWorker(): () => Promise<void> {
  let stopping = false;
  let wake: (() => void) | null = null;
  const loop = (async () => {
    logger.info({ pollMs: config.EXTRACTION_POLL_MS }, 'Document extraction worker started');
    while (!stopping) {
      let worked = false;
      try {
        worked = await processNextExtraction();
      } catch (err) {
        logger.error({ err }, 'Document extraction worker error');
      }
      if (!worked && !stopping) {
        await new Promise<void>((resolve) => {
          wake = resolve;
          setTimeout(resolve, config.EXTRACTION_POLL_MS).unref();
        });
        wake = null;
      }
    }
    logger.info('Document extraction worker stopped');
  })();
  return async () => {
    stopping = true;
    wake?.();
    stopExtractions();
    await loop;
  };
}
