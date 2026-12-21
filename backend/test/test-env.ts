import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseEnv } from 'node:util';

/**
 * Environment for the automated test suite. Tests NEVER touch the development database: they use
 * TEST_DATABASE_URL / TEST_DIRECT_DATABASE_URL (from the process or the repo-root .env).
 */
export function buildTestEnv(): Record<string, string> {
  const rootEnvPath = path.resolve(__dirname, '../../.env');
  const fileEnv = fs.existsSync(rootEnvPath) ? parseEnv(fs.readFileSync(rootEnvPath, 'utf8')) : {};
  const pick = (key: string) => process.env[key] ?? fileEnv[key];

  const appUrl = pick('TEST_DATABASE_URL');
  const ownerUrl = pick('TEST_DIRECT_DATABASE_URL');
  if (!appUrl || !ownerUrl) {
    throw new Error('TEST_DATABASE_URL and TEST_DIRECT_DATABASE_URL must be set (see .env.example)');
  }
  // Both the runtime and the migration connection must target a test database.
  for (const url of [appUrl, ownerUrl]) {
    if (!/test/i.test(new URL(url).pathname)) {
      throw new Error(`Refusing to run tests against a non-test database: ${new URL(url).pathname}`);
    }
  }

  return {
    NODE_ENV: 'test',
    APP_URL: 'http://localhost:5173',
    LOG_LEVEL: 'silent',
    DATABASE_URL: appUrl,
    DIRECT_DATABASE_URL: ownerUrl,
    JWT_ACCESS_SECRET: 'test-access-secret-0123456789abcdef0123456789abcdef',
    JWT_REFRESH_SECRET: 'test-refresh-secret-0123456789abcdef0123456789abcdef',
    JWT_ACCESS_EXPIRES_IN: '15m',
    // Minimum allowed Argon2id cost: keeps the suite fast without changing the algorithm.
    ARGON2_MEMORY_KIB: '8192',
    ARGON2_ITERATIONS: '1',
    ARGON2_PARALLELISM: '1',
    EMAIL_PROVIDER: 'memory',
    STORAGE_LOCAL_DIR: path.join(os.tmpdir(), 'lexflow-test-uploads'),
    MAX_UPLOAD_MB: '1',
    RATE_LIMIT_AUTH_MAX: '100000',
    RATE_LIMIT_API_MAX: '100000',
  };
}
