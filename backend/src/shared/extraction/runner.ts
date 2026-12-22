import { fork } from 'node:child_process';
import path from 'node:path';
import type { ExtractableKind, ExtractionLimits, ExtractResponse } from './types';

export interface IsolationOptions {
  /** Wall-clock limit; the child is killed when it passes. */
  timeoutMs: number;
  /** V8 heap limit of the child. */
  memoryMb: number;
  limits: ExtractionLimits;
}

const BACKEND_ROOT = path.resolve(__dirname, '..', '..', '..');

/** Children still running, so a shutdown can stop them instead of waiting up to the timeout. */
const active = new Set<() => void>();

let stopped = false;

/** Worker shutdown: no new child is started, and running ones are killed (their jobs report ABORTED). */
export function stopExtractions(): number {
  stopped = true;
  return abortActiveExtractions();
}

/** Kills every running extraction child. Their jobs report ABORTED and are re-queued. */
export function abortActiveExtractions(): number {
  const n = active.size;
  for (const abort of [...active]) abort();
  return n;
}

/** Only what Node itself needs to start. No database URLs, keys or tokens reach the child. */
function childEnvironment(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { NODE_ENV: process.env.NODE_ENV ?? 'production' };
  for (const key of ['PATH', 'Path', 'SystemRoot', 'SYSTEMROOT', 'TEMP', 'TMP', 'TMPDIR', 'HOME', 'USERPROFILE']) {
    if (process.env[key]) env[key] = process.env[key];
  }
  return env;
}

/**
 * Reads one file in a separate, short-lived Node process. A parser bug, a hostile file or an
 * endless loop can at worst kill that process: the API keeps serving, and the job is marked with a
 * fixed error code. One process per file, so no state leaks from one firm's document to the next.
 */
export function extractIsolated(kind: ExtractableKind, bytes: Uint8Array, options: IsolationOptions): Promise<ExtractResponse> {
  // Source files run through tsx in development and tests; the build runs the compiled child.
  const fromSource = __filename.endsWith('.ts');
  const entry = path.join(__dirname, fromSource ? 'child.ts' : 'child.js');
  const execArgv = [...(fromSource ? ['--import', 'tsx'] : []), `--max-old-space-size=${options.memoryMb}`];

  if (stopped) return Promise.resolve({ ok: false, code: 'ABORTED' });
  return new Promise((resolve) => {
    const child = fork(entry, [], {
      cwd: BACKEND_ROOT,
      execArgv,
      env: childEnvironment(),
      serialization: 'advanced', // structured clone: bytes travel as binary, not JSON
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'], // nothing the child prints can reach the logs
    });
    let settled = false;
    const finish = (response: ExtractResponse) => {
      if (settled) return;
      settled = true;
      active.delete(abort);
      clearTimeout(timer);
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
      resolve(response);
    };
    const abort = () => finish({ ok: false, code: 'ABORTED' });
    active.add(abort);
    const timer = setTimeout(() => finish({ ok: false, code: 'TIMEOUT' }), options.timeoutMs);
    child.once('message', (message) => finish(message as ExtractResponse));
    child.once('error', () => finish({ ok: false, code: 'WORKER_CRASHED' }));
    child.once('exit', (code, signal) =>
      // V8 aborts (134 / SIGABRT) when the heap limit is reached.
      finish({ ok: false, code: code === 134 || signal === 'SIGABRT' ? 'OUT_OF_MEMORY' : 'WORKER_CRASHED' }),
    );
    child.send({ kind, bytes, limits: options.limits });
  });
}
