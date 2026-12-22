import crypto from 'node:crypto';
import type { Request, RequestHandler } from 'express';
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
/**
 * Signed-in account actions that check a password or send mail (change-password,
 * resend-verification). A separate budget from sign-in, so one noisy user behind a shared office
 * IP cannot exhaust everyone's login allowance; the per-account lockout is the real guard.
 */
export const accountRateLimit = limiter(config.RATE_LIMIT_AUTH_MAX, 15 * 60 * 1000);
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
/** Budget per signed-in member (not per IP: a whole office shares one address). */
const memberKey = (req: Request) => `member:${req.member?.organizationId ?? 'none'}:${req.member?.userId ?? 'anonymous'}`;

/** Re-reading a document runs a parser for up to the extraction time limit: 30 requests per member per hour. Mounted after auth. */
export const extractionRequestRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: memberKey,
  handler: (req, res) => {
    res.status(429).json({
      success: false,
      error: { code: 'RATE_LIMITED', message: 'You have asked for documents to be read again too often. Try again later.', requestId: req.requestId },
    });
  },
});

/**
 * AI drafts cost money per call, so they are budgeted per signed-in member (one member could
 * otherwise use several addresses). Mounted after auth.
 */
export const aiDraftRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: memberKey,
  handler: (req, res) => {
    res.status(429).json({
      success: false,
      error: { code: 'RATE_LIMITED', message: 'You have reached the hourly limit for AI drafts. Try again later.', requestId: req.requestId },
    });
  },
});

export const createLimiter = limiter;
