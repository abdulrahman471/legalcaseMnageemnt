import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { Router, type Express } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { config } from './config/env';
import { logger } from './config/logger';
import { errorHandler, notFoundHandler } from './middleware/error-handler';
import { apiRateLimit, requestId } from './middleware/security';
import { prisma } from './shared/db/prisma';
import { buildOpenApiDocument } from './shared/http/openapi';
import { aiRouter } from './modules/ai/ai.routes';
import { billingRouter, invoicesRouter, paymentsRouter } from './modules/billing/billing.routes';
import { expensesRouter, timeRouter } from './modules/time/time.routes';
import { intelligenceRouter } from './modules/intelligence/intelligence.routes';
import { auditRouter } from './modules/audit/audit.routes';
import { authRouter } from './modules/auth/auth.routes';
import { casesRouter } from './modules/cases/cases.routes';
import { clientsRouter } from './modules/clients/clients.routes';
import { courtsRouter } from './modules/courts/courts.routes';
import { dashboardRouter } from './modules/dashboard/dashboard.routes';
import { documentsRouter } from './modules/documents/documents.routes';
import { hearingsRouter } from './modules/hearings/hearings.routes';
import { caseJourneyRouter, insightsRouter } from './modules/insights/insights.routes';
import { orderCasesRouter, orderDocumentsRouter } from './modules/orders/orders.routes';
import { caseRelationsRouter } from './modules/relations/relations.routes';
import { conflictsRouter } from './modules/conflicts/conflicts.routes';
import { preparationRouter } from './modules/preparation/preparation.routes';
import { lawyersRouter } from './modules/lawyers/lawyers.routes';
import { caseNotesRouter, notesRouter } from './modules/notes/notes.routes';
import { caseObligationsRouter, obligationsRouter } from './modules/obligations/obligations.routes';
import { notificationsRouter } from './modules/notifications/notifications.routes';
import { organizationsRouter } from './modules/organizations/organizations.routes';
import { rolesRouter } from './modules/roles/roles.routes';
import { tasksRouter } from './modules/tasks/tasks.routes';
import { usersRouter } from './modules/users/users.routes';

export function createApp(): Express {
  const app = express();
  app.disable('x-powered-by');
  if (config.TRUST_PROXY) app.set('trust proxy', 1);

  app.use(requestId);
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req as express.Request).requestId,
      customLogLevel: (_req, res, err) =>
        (err || res.statusCode >= 500) && !(res as express.Response).locals?.expectedError
          ? 'error'
          : res.statusCode >= 400
            ? 'warn'
            : 'info',
      serializers: {
        // Path only: query strings carry search terms and names (?q=…), which must not reach the logs.
        req: (req: { method: string; url: string; id: string }) => ({ method: req.method, url: req.url.split('?')[0], id: req.id }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
    }),
  );
  app.use(
    helmet({
      contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
      crossOriginResourcePolicy: { policy: 'same-site' },
      hsts: config.isProduction,
    }),
  );
  app.use(
    cors({
      origin: (origin, cb) => cb(null, !origin || config.allowedOrigins.includes(origin.replace(/\/$/, ''))),
      credentials: true,
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Organization-Id', 'X-CSRF-Token', 'X-Request-Id'],
      exposedHeaders: ['X-Request-Id'],
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  const api = Router();

  // Liveness + readiness (database reachable through the runtime role).
  api.get('/health', async (_req, res) => {
    const startedAt = Date.now();
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ success: true, data: { status: 'ok', database: 'up', latencyMs: Date.now() - startedAt, version: '1.0.0-r1' } });
    } catch {
      res.status(503).json({ success: false, error: { code: 'DATABASE_UNAVAILABLE', message: 'Database is not reachable' } });
    }
  });
  api.get('/openapi.json', (_req, res) => {
    res.json(buildOpenApiDocument());
  });

  // The general limiter runs before /auth too, so signed-in account endpoints (me, sessions,
  // change-password, resend-verification, switch-organization) are throttled like every other route.
  api.use(apiRateLimit);
  api.use('/auth', authRouter);
  api.use('/organizations', organizationsRouter);
  api.use('/users', usersRouter);
  api.use('/roles', rolesRouter);
  api.use('/clients', clientsRouter);
  api.use('/lawyers', lawyersRouter);
  api.use('/courts', courtsRouter);
  api.use('/cases', casesRouter);
  api.use('/cases', caseNotesRouter);
  api.use('/notes', notesRouter);
  api.use('/cases', caseObligationsRouter);
  api.use('/cases', orderCasesRouter);
  api.use('/cases', caseRelationsRouter);
  api.use('/cases', caseJourneyRouter);
  api.use('/obligations', obligationsRouter);
  api.use('/hearings', hearingsRouter);
  api.use('/documents', documentsRouter);
  api.use('/documents', orderDocumentsRouter);
  api.use('/tasks', tasksRouter);
  api.use('/time-entries', timeRouter);
  api.use('/expenses', expensesRouter);
  api.use('/billing', billingRouter);
  api.use('/invoices', invoicesRouter);
  api.use('/payments', paymentsRouter);
  api.use('/notifications', notificationsRouter);
  api.use('/audit-logs', auditRouter);
  api.use('/ai', aiRouter);
  api.use('/intelligence', intelligenceRouter);
  api.use('/insights', insightsRouter);
  api.use('/conflicts', conflictsRouter);
  api.use('/preparation', preparationRouter);
  api.use('/', dashboardRouter);

  app.use('/api/v1', api);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
