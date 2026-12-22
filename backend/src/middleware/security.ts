import crypto from 'node:crypto';
import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { config } from '../config/env';
import { AppError, forbidden } from '../shared/errors';
import { safeEqual } from '../shared/security/crypto';

/** Accepts a well-formed inbound X-Request-Id (for tracing through proxies) or generates one. */
export const requestId: RequestHandler = (req, res, next) => {
  const incoming = req.get('x-request-id');
  req.requestId = incoming && /^[A-Za-z0-9._-]{8,64}$/.test(incoming) ? incoming : crypto.randomUUID();
  res.setHeader('X-Request-Id', req.requestId);
  next();
};

export const CSRF_COOKIE = 'lf_csrf';
export const CSRF_HEADER = 'x-csrf-token';

/**
 * Protects endpoints authenticated by the HttpOnly refresh-token COOKIE (refresh, logout):
 *  1. If the browser sends Origin, it must be an allow-listed app origin.
 *  2. Double-submit token: the X-CSRF-Token header must equal the lf_csrf cookie. A cross-site page
 *     can make the browser send cookies, but it cannot read the cookie value to set the header.
 */
export const requireCsrf: RequestHandler = (req, _res, next) => {
  const origin = req.get('origin');
  if (origin && !config.allowedOrigins.includes(origin.replace(/\/$/, ''))) {
    throw forbidden('Request origin is not allowed');
  }
  const cookieToken = (req.cookies as Record<string, string | undefined>)[CSRF_COOKIE];
  const headerToken = req.get(CSRF_HEADER);
  if (!cookieToken || !headerToken || !safeEqual(cookieToken, headerToken)) {
    throw new AppError(403, 'CSRF_FAILED', 'CSRF validation failed');
  }
  next();
};

const limiter = (limit: number, windowMs: number) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests. Please wait and try again.',
          requestId: req.requestId,
        },
      });
    },
  });

/** Credential endpoints (login, register, forgot/reset password, verify, accept invite). */
export const authRateLimit = limiter(config.RATE_LIMIT_AUTH_MAX, 15 * 60 * 1000);
/** General authenticated API traffic. */
export const apiRateLimit = limiter(config.RATE_LIMIT_API_MAX, 60 * 1000);
/** Document downloads (bulk exfiltration guard). */
export const downloadRateLimit = limiter(120, 60 * 1000);
/**
 * BL-SEC03. Limits are per client IP, so they are sized for a whole office behind one NAT address.
 * Refresh: silent token rotation from many open tabs.
 */
export const refreshRateLimit = limiter(300, 15 * 60 * 1000);
/** Full-PAN reveal (audited too): a burst of reveals is a scraping signal, not normal work. */
export const piiRevealRateLimit = limiter(60, 15 * 60 * 1000);
/** Whole-firm export: heavy and the most sensitive download there is. */
export const exportRateLimit = limiter(10, 60 * 60 * 1000);
/** AI drafts: each one costs money and sends matter data to a provider. */
export const aiDraftRateLimit = limiter(30, 60 * 60 * 1000);

export const createLimiter = limiter;
