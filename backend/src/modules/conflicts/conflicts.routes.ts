import { createModuleRouter } from '../../shared/http/router';
import { conflictsController as c } from './conflicts.controller';
import { conflictCheckBody } from './conflicts.validation';

/** Conflict-of-interest search (POST so names never appear in URLs or access logs). Audited. */
const r = createModuleRouter('/conflicts', 'Conflicts');
r.post(
  '/check',
  {
    summary:
      "Search the firm's clients, contacts and matter parties for names that may conflict with a new matter (a search aid; an advocate decides)",
    permission: 'clients:read',
    body: conflictCheckBody,
    successStatus: 200,
  },
  c.check,
);

export const conflictsRouter = r.router;
