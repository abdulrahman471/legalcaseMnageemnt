import { Router, type Request, type RequestHandler, type Response } from 'express';
import multer from 'multer';
import { type z } from 'zod';
import type { PermissionKey } from '@lexflow/shared';
import { config } from '../../config/env';
import { requireMember, requirePermission, requireUser } from '../../middleware/authenticate';
import { registerRoute } from './openapi';

type AnySchema = z.ZodType;
type Infer<S> = S extends z.ZodType ? z.output<S> : Record<string, never>;

export interface RouteSpec<B, Q, P> {
  summary: string;
  description?: string;
  /** public = no auth; user = signed-in (no org); member (default) = signed-in + active org membership */
  auth?: 'public' | 'user' | 'member';
  /** ALL listed permissions are required (403 otherwise). */
  permission?: PermissionKey | PermissionKey[];
  body?: B;
  query?: Q;
  params?: P;
  /** Accepts one multipart file in field "file" (held in memory, size-limited, then validated). */
  upload?: boolean;
  /** Extra middleware run before validation (rate limiters, CSRF). */
  before?: RequestHandler[];
  /** Middleware run after authentication and permission checks (per-member rate limits). */
  afterAuth?: RequestHandler[];
  successStatus?: number;
}

export interface RouteInput<B, Q, P> {
  body: Infer<B>;
  query: Infer<Q>;
  params: Infer<P>;
}

export type RouteHandler<B, Q, P> = (input: RouteInput<B, Q, P>, req: Request, res: Response) => Promise<void>;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadBytes, files: 1, fields: 20 },
}).single('file');

/**
 * Module router: every endpoint declares its auth level, permissions and Zod schemas in ONE
 * place. The same declaration drives the middleware chain and the OpenAPI 3.1 document.
 */
export function createModuleRouter(basePath: string, tag: string) {
  const router = Router();

  function define<B extends AnySchema | undefined, Q extends AnySchema | undefined, P extends AnySchema | undefined>(
    method: 'get' | 'post' | 'patch' | 'put' | 'delete',
    path: string,
    spec: RouteSpec<B, Q, P>,
    handler: RouteHandler<B, Q, P>,
  ) {
    const auth = spec.auth ?? 'member';
    const permissions = spec.permission ? ([] as PermissionKey[]).concat(spec.permission) : [];
    registerRoute({
      method,
      path: `${basePath}${path}`,
      tag,
      summary: spec.summary,
      description: spec.description,
      auth,
      permissions,
      body: spec.body,
      query: spec.query,
      params: spec.params,
      upload: spec.upload ?? false,
      successStatus: spec.successStatus ?? (method === 'post' ? 201 : 200),
    });

    const chain: RequestHandler[] = [...(spec.before ?? [])];
    if (auth === 'user') chain.push(requireUser);
    if (auth === 'member') chain.push(requireMember);
    if (permissions.length) chain.push(requirePermission(...permissions));
    if (spec.afterAuth) chain.push(...spec.afterAuth);
    if (spec.upload) chain.push(upload);

    chain.push(async (req, res) => {
      const input = {
        params: spec.params ? spec.params.parse(req.params) : {},
        query: spec.query ? spec.query.parse(req.query) : {},
        body: spec.body ? spec.body.parse(req.body ?? {}) : {},
      } as RouteInput<B, Q, P>;
      await handler(input, req, res);
    });

    router[method](path, ...chain);
  }

  return {
    router,
    get: <B extends AnySchema | undefined = undefined, Q extends AnySchema | undefined = undefined, P extends AnySchema | undefined = undefined>(
      path: string,
      spec: RouteSpec<B, Q, P>,
      handler: RouteHandler<B, Q, P>,
    ) => define('get', path, spec, handler),
    post: <B extends AnySchema | undefined = undefined, Q extends AnySchema | undefined = undefined, P extends AnySchema | undefined = undefined>(
      path: string,
      spec: RouteSpec<B, Q, P>,
      handler: RouteHandler<B, Q, P>,
    ) => define('post', path, spec, handler),
    patch: <B extends AnySchema | undefined = undefined, Q extends AnySchema | undefined = undefined, P extends AnySchema | undefined = undefined>(
      path: string,
      spec: RouteSpec<B, Q, P>,
      handler: RouteHandler<B, Q, P>,
    ) => define('patch', path, spec, handler),
    put: <B extends AnySchema | undefined = undefined, Q extends AnySchema | undefined = undefined, P extends AnySchema | undefined = undefined>(
      path: string,
      spec: RouteSpec<B, Q, P>,
      handler: RouteHandler<B, Q, P>,
    ) => define('put', path, spec, handler),
    delete: <B extends AnySchema | undefined = undefined, Q extends AnySchema | undefined = undefined, P extends AnySchema | undefined = undefined>(
      path: string,
      spec: RouteSpec<B, Q, P>,
      handler: RouteHandler<B, Q, P>,
    ) => define('delete', path, spec, handler),
  };
}
