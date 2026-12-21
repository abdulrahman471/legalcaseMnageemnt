/**
 * Writes the OpenAPI 3.1 contract generated from the live route declarations to docs/api/openapi.json,
 * so API_BLUEPRINT.md can link to an always-accurate machine-readable spec.
 *   pnpm --filter @lexflow/backend openapi
 */
import fs from 'node:fs';
import path from 'node:path';
import { createApp } from '../src/app';
import { prisma } from '../src/shared/db/prisma';
import { buildOpenApiDocument, registeredRouteCount } from '../src/shared/http/openapi';

createApp(); // registers every module route
const doc = buildOpenApiDocument();
const out = path.resolve(__dirname, '../../docs/api/openapi.json');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, `${JSON.stringify(doc, null, 2)}\n`);
console.log(`✔ OpenAPI ${doc.openapi}: ${registeredRouteCount()} operations → ${path.relative(process.cwd(), out)}`);
void prisma.$disconnect();
