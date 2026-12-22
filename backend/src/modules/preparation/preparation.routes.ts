import { createModuleRouter } from '../../shared/http/router';
import { preparationController as c } from './preparation.controller';
import { hearingIdParams, readinessListQuery } from './preparation.validation';

/** Hearing preparation scorecard: explained, rule-based checks over the record. Read-only. */
const r = createModuleRouter('/preparation', 'Preparation');
r.get(
  '/hearings',
  {
    summary: 'Readiness score of upcoming hearings on matters you can open (lowest first): advocate, clashes, directions, tasks, last outcome…',
    permission: ['hearings:read', 'cases:read'],
    query: readinessListQuery,
  },
  c.list,
);
r.get(
  '/hearings/:id',
  { summary: 'Readiness score of one hearing, check by check', permission: ['hearings:read', 'cases:read'], params: hearingIdParams },
  c.get,
);

export const preparationRouter = r.router;
