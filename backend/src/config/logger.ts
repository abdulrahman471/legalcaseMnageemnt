import pino from 'pino';
import { config } from './env';

/**
 * Structured JSON logger. Credentials, tokens, cookies and integration keys are redacted wherever they appear.
 * Integration status is logged by variable NAME only (see config/integrations.ts).
 */
export const logger = pino({
  level: config.isTest ? 'silent' : config.LOG_LEVEL,
  base: { service: 'lexflow-api' },
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'res.headers["set-cookie"]',
      '*.password',
      '*.newPassword',
      '*.currentPassword',
      '*.passwordHash',
      '*.token',
      '*.refreshToken',
      '*.accessToken',
      '*.pan',
      '*.panCiphertext',
      // Integration credentials (Resend, S3/R2, Sentry, SMTP) — in case a config object is ever logged.
      '*.apiKey',
      '*.secret',
      '*.secretAccessKey',
      '*.accessKeyId',
      '*.credentials',
      '*.pass',
      '*.dsn',
      '*.RESEND_API_KEY',
      '*.S3_ACCESS_KEY_ID',
      '*.S3_SECRET_ACCESS_KEY',
      '*.SENTRY_DSN',
      '*.EMAIL_PASSWORD',
      '*.JWT_ACCESS_SECRET',
      '*.JWT_REFRESH_SECRET',
      '*.PII_ENCRYPTION_KEY',
      // AWS SDK errors carry the raw HTTP response; never log it.
      'err["$response"]',
    ],
    censor: '[REDACTED]',
  },
});
