/**
 * Entry point of the isolated extraction process (started by runner.ts with fork()). It receives one
 * file, reads it, sends back the text or a fixed error code, and exits. It has no database
 * connection, no secrets in its environment, no network use and no log output.
 */
import { applyOutputLimits, runExtractor } from './extractors';
import { ExtractionError, type ExtractRequest, type ExtractResponse } from './types';

// If the parent goes away (crash, kill -9), do not linger as an orphan.
process.once('disconnect', () => process.exit(1));

process.once('message', (message: ExtractRequest) => {
  let response: ExtractResponse;
  try {
    const output = runExtractor(message.kind, message.bytes, message.limits);
    const truncated = applyOutputLimits(output, message.limits);
    response = output.pages.length ? { ok: true, output, truncated } : { ok: false, code: 'NO_TEXT' };
  } catch (err) {
    response = { ok: false, code: err instanceof ExtractionError ? err.code : 'INTERNAL' };
  }
  process.send?.(response, () => process.exit(0));
});
