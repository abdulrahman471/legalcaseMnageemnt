import pino from 'pino';
import { config } from './env';

/**
 * Structured JSON logger. Credentials, tokens and cookies are redacted wherever they appear.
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
    ],
    censor: '[REDACTED]',
  },
});
