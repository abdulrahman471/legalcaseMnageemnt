import { z } from 'zod';

interface RegisteredRoute {
  method: string;
  path: string;
  tag: string;
  summary: string;
  description?: string;
  auth: 'public' | 'user' | 'member';
  permissions: string[];
  body?: z.ZodType;
  query?: z.ZodType;
  params?: z.ZodType;
  upload: boolean;
  successStatus: number;
}

const routes: RegisteredRoute[] = [];

export const registerRoute = (route: RegisteredRoute): void => {
  routes.push(route);
};

type JsonSchema = Record<string, unknown>;

const toJson = (schema: z.ZodType): JsonSchema => {
  try {
    const { $schema: _ignored, ...rest } = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as JsonSchema;
    return rest;
  } catch {
    return {};
  }
};

const objectShape = (schema?: z.ZodType): Record<string, z.ZodType> => {
  if (schema && schema instanceof z.ZodObject) return schema.shape as Record<string, z.ZodType>;
  return {};
};

const errorResponse = (description: string) => ({ description, content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } } });

/** Builds an OpenAPI 3.1 document from the routes declared through createModuleRouter(). */
export function buildOpenApiDocument(): Record<string, unknown> {
  const paths: Record<string, Record<string, unknown>> = {};

  for (const r of routes) {
    const oasPath = (r.path.length > 1 ? r.path.replace(/\/$/, '') : r.path).replace(/:([A-Za-z_]+)/g, '{$1}') || '/';
    const parameters = [
      ...Object.entries(objectShape(r.params)).map(([name, s]) => ({ name, in: 'path', required: true, schema: toJson(s) })),
      ...Object.entries(objectShape(r.query)).map(([name, s]) => ({
        name,
        in: 'query',
        required: !s.safeParse(undefined).success,
        schema: toJson(s),
      })),
    ];
    if (r.auth === 'member') {
      parameters.push({
        name: 'X-Organization-Id',
        in: 'header',
        required: false,
        schema: { type: 'string', format: 'uuid' },
      });
    }

    const responses: Record<string, unknown> = {
      [String(r.successStatus)]: {
        description: 'Success',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/SuccessEnvelope' } } },
      },
      400: errorResponse('Validation error'),
      500: errorResponse('Unexpected error'),
    };
    if (r.auth !== 'public') responses[401] = errorResponse('Not authenticated');
    if (r.auth === 'member') responses[403] = errorResponse('Not a member of the organization or missing permission');
    if (r.path.includes(':id')) responses[404] = errorResponse('Not found (also returned for other organizations\' records)');

    const operation: Record<string, unknown> = {
      tags: [r.tag],
      summary: r.summary,
      description: [r.description, r.permissions.length ? `**Permissions:** ${r.permissions.map((p) => `\`${p}\``).join(', ')}` : null]
        .filter(Boolean)
        .join('\n\n'),
      operationId: `${r.method}${r.path.replace(/[/:{}-]+(\w)?/g, (_m, c: string | undefined) => (c ? c.toUpperCase() : ''))}`,
      security: r.auth === 'public' ? [] : [{ bearerAuth: [] }],
      parameters,
      responses,
    };

    if (r.upload) {
      operation.requestBody = {
        required: true,
        content: {
          'multipart/form-data': {
            schema: {
              type: 'object',
              required: ['file'],
              properties: { file: { type: 'string', format: 'binary' }, ...((toJson(r.body ?? z.object({})).properties as object) ?? {}) },
            },
          },
        },
      };
    } else if (r.body) {
      operation.requestBody = { required: true, content: { 'application/json': { schema: toJson(r.body) } } };
    }

    paths[oasPath] ??= {};
    paths[oasPath][r.method] = operation;
  }

  return {
    openapi: '3.1.0',
    info: {
      title: 'LEXFLOW API',
      version: '1.0.0-r1',
      description:
        'India-first multi-tenant legal practice management API (Release 1). All tenant data is scoped to the organization resolved from the authenticated membership; records of other organizations always return 404.',
    },
    servers: [{ url: '/api/v1', description: 'This server' }],
    tags: [...new Set(routes.map((r) => r.tag))].map((name) => ({ name })),
    components: {
      securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
      schemas: {
        SuccessEnvelope: {
          type: 'object',
          required: ['success', 'data'],
          properties: {
            success: { const: true },
            data: {},
            meta: {
              type: 'object',
              properties: {
                page: { type: 'integer' },
                limit: { type: 'integer' },
                total: { type: 'integer' },
                totalPages: { type: 'integer' },
              },
            },
          },
        },
        ErrorEnvelope: {
          type: 'object',
          required: ['success', 'error'],
          properties: {
            success: { const: false },
            error: {
              type: 'object',
              required: ['code', 'message'],
              properties: {
                code: { type: 'string' },
                message: { type: 'string' },
                details: {},
                requestId: { type: 'string' },
              },
            },
          },
        },
      },
    },
    paths,
  };
}

export const registeredRouteCount = (): number => routes.length;
