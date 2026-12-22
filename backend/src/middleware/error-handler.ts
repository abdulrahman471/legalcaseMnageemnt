import type { ErrorRequestHandler, RequestHandler } from 'express';
import { Prisma } from '@prisma/client';
import { MulterError } from 'multer';
import { ZodError } from 'zod';
import { logger } from '../config/logger';
import { auditRefusedAccess } from '../modules/audit/access-denied';
import { AppError } from '../shared/errors';
import { captureServerError } from '../shared/monitoring/sentry';

export const notFoundHandler: RequestHandler = (req, res) => {
  res.status(404).json({
    success: false,
    error: { code: 'ROUTE_NOT_FOUND', message: `No route for ${req.method} ${req.path}`, requestId: req.requestId },
  });
};

function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;

  if (err instanceof ZodError) {
    return new AppError(
      400,
      'VALIDATION_ERROR',
      'Request validation failed',
      err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  }

  if (err instanceof MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') return new AppError(413, 'PAYLOAD_TOO_LARGE', 'File exceeds the upload size limit');
    return new AppError(400, 'VALIDATION_ERROR', `Upload rejected: ${err.message}`);
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    switch (err.code) {
      case 'P2002': {
        const target = (err.meta?.target as string[] | string | undefined) ?? [];
        const fields = (Array.isArray(target) ? target : [target]).filter((f) => f !== 'organizationId');
        return new AppError(409, 'CONFLICT', `A record with the same ${fields.join(', ') || 'value'} already exists`, {
          fields,
        });
      }
      case 'P2003':
        return new AppError(422, 'BUSINESS_RULE_VIOLATION', 'A referenced record does not exist in this organization');
      case 'P2025':
        return new AppError(404, 'NOT_FOUND', 'Resource not found');
      default:
        break;
    }
  }

  const e = err as { type?: string; status?: number };
  if (e?.type === 'entity.too.large') return new AppError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large');
  if (e?.type === 'entity.parse.failed') return new AppError(400, 'VALIDATION_ERROR', 'Malformed JSON body');

  return new AppError(500, 'INTERNAL_ERROR', 'An unexpected error occurred');
}

/**
 * 5xx answers that report a known server state rather than a fault (for example the AI assistant
 * has no provider configured). They are logged as warnings and are not sent to error monitoring.
 */
const EXPECTED_5XX = new Set(['AI_NOT_CONFIGURED']);

/** Uniform JSON error envelope. Stack traces and SQL never leave the server. */
export const errorHandler: ErrorRequestHandler = async (err, req, res, _next) => {
  const appError = toAppError(err);
  if (appError.status >= 500 && EXPECTED_5XX.has(appError.code)) {
    res.locals.expectedError = true;
    logger.warn({ code: appError.code, requestId: req.requestId, path: req.path }, appError.message);
  } else if (appError.status >= 500) {
    logger.error({ err, requestId: req.requestId, path: req.path }, 'Unhandled error');
    // Route PATTERN (e.g. /api/v1/cases/:id), never the concrete URL or query string.
    const routePath = (req.route as { path?: unknown } | undefined)?.path;
    captureServerError(err, {
      requestId: req.requestId,
      route: typeof routePath === 'string' ? `${req.baseUrl}${routePath}` : 'unmatched',
      status: appError.status,
      organizationId: req.member?.organizationId,
    });
  }
  if (res.headersSent) return;
  if (appError.status === 403 || appError.status === 404) {
    // Written before responding so the record exists by the time the client sees the refusal.
    await auditRefusedAccess(req, appError.status, appError.code);
  }
  res.status(appError.status).json({
    success: false,
    error: {
      code: appError.code,
      message: appError.message,
      ...(appError.details ? { details: appError.details } : {}),
      requestId: req.requestId,
    },
  });
};
