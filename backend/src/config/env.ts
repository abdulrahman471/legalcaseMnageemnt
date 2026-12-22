import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { parsePiiKey } from '../shared/security/pii-key';

/**
 * Loads and validates environment configuration once at startup.
 * The repository-root `.env` is loaded if present (variables already set in the process win).
 */
const rootEnv = path.resolve(__dirname, '../../../.env');
if (process.env.NODE_ENV !== 'test' && fs.existsSync(rootEnv)) {
  process.loadEnvFile(rootEnv);
}

const bool = z
  .enum(['true', 'false', '1', '0'])
  .optional()
  .transform((v) => v === 'true' || v === '1');

/** Like `bool`, but an unset value means true (secure-by-default switches). */
const boolDefaultTrue = z
  .enum(['true', 'false', '1', '0', ''])
  .optional()
  .transform((v) => v === undefined || v === '' || v === 'true' || v === '1');

/** Optional string where an empty value (`KEY=` in .env) counts as "not set". */
const optional = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() ? v.trim() : undefined));

const optionalUrl = optional.refine((v) => v === undefined || URL.canParse(v), 'must be an absolute URL');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  APP_URL: z.string().min(1).default('http://localhost:5173'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  TRUST_PROXY: bool,
  DATABASE_URL: z.string().min(1),
  /** Connection for identity flows as `lexflow_system` — the only runtime login allowed to lift RLS. */
  SYSTEM_DATABASE_URL: z.string().min(1, 'SYSTEM_DATABASE_URL is required (connects as lexflow_system)'),
  /** 32-byte key, base64. Encrypts client PAN at rest (AES-256-GCM). */
  PII_ENCRYPTION_KEY: z.string().superRefine((v, ctx) => {
    // Strict: canonical base64, exactly 32 bytes, not an obviously non-random value.
    try {
      parsePiiKey(v, 'PII_ENCRYPTION_KEY');
    } catch (err) {
      ctx.addIssue({ code: 'custom', message: (err as Error).message });
    }
  }),
  PII_ENCRYPTION_KEY_ID: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,16}$/, 'PII_ENCRYPTION_KEY_ID: 1-16 of A-Z a-z 0-9 _ -')
    .default('k1'),
  /** Retired keys still needed to decrypt, as `id:base64,id:base64` (key rotation). */
  PII_ENCRYPTION_PREVIOUS_KEYS: z.string().optional(),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  ARGON2_MEMORY_KIB: z.coerce.number().int().min(8192).default(19456),
  ARGON2_ITERATIONS: z.coerce.number().int().min(1).default(2),
  ARGON2_PARALLELISM: z.coerce.number().int().min(1).default(1),
  /** local = private directory on the API host; s3 = any S3-compatible bucket (Cloudflare R2, AWS S3, MinIO). */
  STORAGE_PROVIDER: z.enum(['local', 's3']).default('local'),
  STORAGE_LOCAL_DIR: z.string().default('./uploads'),
  MAX_UPLOAD_MB: z.coerce.number().min(1).max(100).default(25),
  /**
   * Document text extraction (matter intelligence). The API process runs the queue worker unless this
   * is false; production can run it as a separate process instead (pnpm --filter @lexflow/backend worker).
   */
  EXTRACTION_WORKER_ENABLED: boolDefaultTrue,
  EXTRACTION_POLL_MS: z.coerce.number().int().min(500).max(600_000).default(5000),
  /** Wall-clock limit for reading one file; the isolated process is killed after it. */
  EXTRACTION_TIMEOUT_MS: z.coerce.number().int().min(1000).max(1_800_000).default(120_000),
  /** Heap limit of the isolated extraction process. */
  EXTRACTION_MEMORY_MB: z.coerce.number().int().min(64).max(4096).default(512),
  EXTRACTION_MAX_PAGES: z.coerce.number().int().min(1).max(10_000).default(1000),
  /** Days after a soft delete during which a document can still be restored from "Recently deleted". */
  DOCUMENT_RESTORE_WINDOW_DAYS: z.coerce.number().int().min(1).max(3650).default(30),
  /** S3-compatible object storage (STORAGE_PROVIDER=s3). The bucket must stay private. */
  S3_ENDPOINT: optionalUrl,
  S3_REGION: optional,
  S3_BUCKET: optional,
  S3_ACCESS_KEY_ID: optional,
  S3_SECRET_ACCESS_KEY: optional,
  /** true for MinIO (path-style URLs); R2 and AWS work with virtual-hosted style (false). */
  S3_FORCE_PATH_STYLE: bool,
  /** Optional SSE header. Leave unset for Cloudflare R2 (always encrypted at rest; rejects some SSE values). */
  S3_SERVER_SIDE_ENCRYPTION: z
    .enum(['', 'AES256', 'aws:kms'])
    .optional()
    .transform((v) => v || undefined),
  EMAIL_PROVIDER: z.enum(['console', 'smtp', 'resend', 'memory']).default('console'),
  EMAIL_FROM: z.string().default('LEXFLOW <noreply@lexflow.local>'),
  EMAIL_HOST: optional,
  EMAIL_PORT: z.coerce.number().int().optional(),
  EMAIL_USER: optional,
  EMAIL_PASSWORD: optional,
  /** EMAIL_PROVIDER=resend: Resend API key, used as the SMTP password for smtp.resend.com. */
  RESEND_API_KEY: optional,
  /** Error monitoring (Sentry). Disabled unless SENTRY_DSN is set. */
  SENTRY_DSN: optionalUrl,
  SENTRY_ENVIRONMENT: optional,
  SENTRY_TRACES_SAMPLE_RATE: z.coerce.number().min(0).max(1).default(0),
  /** Malware scanning of uploaded documents. off = no scan (development default); clamav = clamd over TCP. */
  MALWARE_SCAN: z.enum(['off', 'clamav']).default('off'),
  CLAMAV_HOST: optional,
  CLAMAV_PORT: z.coerce.number().int().min(1).max(65535).default(3310),
  CLAMAV_TIMEOUT_MS: z.coerce.number().int().min(1000).max(300_000).default(30_000),
  /** true (default): refuse uploads while the scanner is unreachable. false: accept them and log a warning. */
  MALWARE_SCAN_FAIL_CLOSED: boolDefaultTrue,
  /**
   * AI matter assistant. off (default) = no AI anywhere. anthropic = Claude API, server-side only.
   * Each firm's owner must also switch it on in Settings before any matter data is sent.
   */
  AI_PROVIDER: z.enum(['off', 'anthropic']).default('off'),
  ANTHROPIC_API_KEY: optional,
  AI_MODEL: z.string().trim().min(1).default('claude-opus-5-5'),
  /** Per-attempt timeout; the SDK retries twice on connection errors, 429 and 5xx. */
  AI_TIMEOUT_MS: z.coerce.number().int().min(5_000).max(600_000).default(120_000),
  RATE_LIMIT_AUTH_MAX: z.coerce.number().int().min(1).default(20),
  /** AUTH-10: hours a new account may work before its email address must be verified (0 = at once). */
  EMAIL_VERIFICATION_GRACE_HOURS: z.coerce.number().int().min(0).max(720).default(72),
  /**
   * AUTH-10 rollout: the grace period never starts before this moment (ISO date-time). Set it to
   * the deploy time so accounts that were already unverified get the full grace period instead of
   * being shut out at once. Empty = count from each account's creation.
   */
  EMAIL_VERIFICATION_ENFORCED_FROM: z.preprocess((v) => (v === '' ? undefined : v), z.coerce.date().optional()),
  RATE_LIMIT_API_MAX: z.coerce.number().int().min(1).default(600),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
  throw new Error(`Invalid environment configuration:\n${issues}`);
}

const env = parsed.data;
export type Env = typeof env;

/** The environment variable NAMES each selected integration provider needs (never their values). */
export function requiredIntegrationVars(
  e: Env,
): Record<'email' | 'storage' | 'malwareScan' | 'monitoring' | 'ai', string[]> {
  return {
    email:
      e.EMAIL_PROVIDER === 'smtp'
        ? ['EMAIL_HOST']
        : e.EMAIL_PROVIDER === 'resend'
          ? ['RESEND_API_KEY', 'EMAIL_FROM']
          : [],
    storage:
      e.STORAGE_PROVIDER === 's3'
        ? ['S3_BUCKET', 'S3_REGION', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY']
        : [],
    malwareScan: e.MALWARE_SCAN === 'clamav' ? ['CLAMAV_HOST'] : [],
    monitoring: [],
    ai: e.AI_PROVIDER === 'anthropic' ? ['ANTHROPIC_API_KEY'] : [],
  };
}

/** Names from `names` whose value is not set (an empty string counts as not set). */
export function missingVars(e: Env, names: string[]): string[] {
  return names.filter((n) => {
    // The built-in default sender (*.local) cannot be verified with any email provider.
    if (n === 'EMAIL_FROM') return !e.EMAIL_FROM.trim() || /\.local>?$/i.test(e.EMAIL_FROM.trim());
    const v = (e as unknown as Record<string, unknown>)[n];
    return v === undefined || v === null || v === '';
  });
}

// Fail fast when a selected provider is missing configuration. Only variable NAMES are reported.
{
  const missing = Object.entries(requiredIntegrationVars(env)).flatMap(([, names]) =>
    missingVars(env, names),
  );
  if (missing.length) {
    throw new Error(
      `Invalid environment configuration: the selected providers need ${missing.join(', ')} ` +
        `(EMAIL_PROVIDER=${env.EMAIL_PROVIDER}, STORAGE_PROVIDER=${env.STORAGE_PROVIDER}, MALWARE_SCAN=${env.MALWARE_SCAN}, AI_PROVIDER=${env.AI_PROVIDER})`,
    );
  }
}

/** Non-fatal configuration risks, logged once at startup by server.ts. */
const configWarnings: string[] = [];

if (env.NODE_ENV === 'production') {
  for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'] as const) {
    if (env[key].startsWith('replace_with')) throw new Error(`${key} still holds the placeholder value`);
  }
  if (env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
    throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must differ');
  }
  if (env.SYSTEM_DATABASE_URL === env.DATABASE_URL) {
    throw new Error('SYSTEM_DATABASE_URL must use the lexflow_system login, not the runtime login');
  }
  // Mail that is printed or kept in memory would silently never reach users.
  if (env.EMAIL_PROVIDER === 'console' || env.EMAIL_PROVIDER === 'memory') {
    throw new Error(`EMAIL_PROVIDER=${env.EMAIL_PROVIDER} is not allowed in production (use resend or smtp)`);
  }
  if (env.STORAGE_PROVIDER === 'local') {
    configWarnings.push(
      'STORAGE_PROVIDER=local in production: documents live on the API host disk; make sure it is encrypted and backed up',
    );
  }
  if (env.MALWARE_SCAN === 'off') {
    configWarnings.push('MALWARE_SCAN=off in production: uploaded documents are not scanned for malware');
  } else if (!env.MALWARE_SCAN_FAIL_CLOSED) {
    configWarnings.push(
      'MALWARE_SCAN_FAIL_CLOSED=false in production: uploads are accepted unscanned while the scanner is down',
    );
  }
  if (!env.SENTRY_DSN) {
    configWarnings.push('SENTRY_DSN is not set in production: server errors are only visible in the logs');
  }
}

export const config = {
  ...env,
  isProduction: env.NODE_ENV === 'production',
  isTest: env.NODE_ENV === 'test',
  allowedOrigins: env.APP_URL.split(',').map((o) => o.trim().replace(/\/$/, '')),
  storageDir: path.resolve(process.cwd(), env.STORAGE_LOCAL_DIR),
  maxUploadBytes: Math.round(env.MAX_UPLOAD_MB * 1024 * 1024),
  configWarnings: configWarnings as readonly string[],
} as const;

export type AppConfig = typeof config;
