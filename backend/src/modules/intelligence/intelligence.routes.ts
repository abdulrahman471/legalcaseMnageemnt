import { aiDraftRateLimit, extractionRequestRateLimit } from '../../middleware/security';
import { createModuleRouter } from '../../shared/http/router';
import { idParams } from '../../shared/validation';
import { intelligenceController as c } from './intelligence.controller';
import { askBody, outputsQuery, reviewBody, searchBody } from './intelligence.validation';

/**
 * Matter intelligence: searchable document text with page references, a dated chronology, record
 * gap checks, and AI answers from document excerpts that an advocate approves or rejects. Every
 * route works only on documents the caller can already open.
 */
const r = createModuleRouter('/intelligence', 'Matter intelligence');

r.get(
  '/cases/:id/extraction',
  { summary: 'Text-reading status of each document on the matter', permission: ['cases:read', 'documents:read'], params: idParams },
  c.extractionStatus,
);
r.post(
  '/documents/:id/extract',
  {
    summary: 'Queue the current version of a document to be read again',
    permission: ['documents:read', 'documents:write'],
    params: idParams,
    successStatus: 200,
    afterAuth: [extractionRequestRateLimit],
  },
  c.requestExtraction,
);
r.post(
  '/cases/:id/search',
  {
    summary: 'Search the text of the matter’s documents (results name the page). POST so search terms never appear in URLs or access logs',
    permission: ['cases:read', 'documents:read'],
    params: idParams,
    body: searchBody,
    successStatus: 200,
  },
  c.search,
);
r.get(
  '/cases/:id/chronology',
  { summary: 'Dated timeline from the matter record and the dates written in its documents', permission: 'cases:read', params: idParams },
  c.chronology,
);
r.get('/cases/:id/gaps', { summary: 'Missing or stale information on the matter record', permission: 'cases:read', params: idParams }, c.gaps);
r.post(
  '/cases/:id/ask',
  {
    summary: 'Ask a question answered from the matter’s documents; stored as a draft for an advocate to review',
    permission: ['cases:read', 'documents:read'],
    params: idParams,
    body: askBody,
    afterAuth: [aiDraftRateLimit],
  },
  c.ask,
);
r.get(
  '/cases/:id/outputs',
  { summary: 'Stored AI answers on the matter', permission: ['cases:read', 'documents:read'], params: idParams, query: outputsQuery },
  c.listOutputs,
);
r.get('/outputs/:id', { summary: 'One stored AI answer', permission: ['cases:read', 'documents:read'], params: idParams }, c.getOutput);
r.post(
  '/outputs/:id/review',
  { summary: 'Approve or reject a stored AI answer (once)', permission: ['cases:read', 'documents:read', 'cases:write'], params: idParams, body: reviewBody },
  c.reviewOutput,
);

export const intelligenceRouter = r.router;
