import { createModuleRouter } from '../../shared/http/router';
import { idParams } from '../../shared/validation';
import { insightsController as c } from './insights.controller';
import { insightsQuery, workloadQuery } from './insights.validation';

/** "Needs attention": rule-based checks over records the caller can already see. Read-only. */
const r = createModuleRouter('/insights', 'Insights');
r.get(
  '/',
  {
    summary: 'Practice checks that need attention (outcomes not recorded, clashes, overdue tasks…), for the firm or one matter',
    permission: 'cases:read',
    query: insightsQuery,
  },
  c.list,
);
r.get(
  '/workload',
  {
    summary: 'Workload per advocate over matters you can open: active matters, hearings in the window, crowded days, tasks, duties and a load band',
    permission: ['lawyers:read', 'cases:read'],
    query: workloadQuery,
  },
  c.workload,
);

/** Case journey, mounted beside the cases router at /cases. */
const cases = createModuleRouter('/cases', 'Insights');
cases.get(
  '/:id/journey',
  { summary: 'Lifecycle stages (done / current / upcoming) and rule-based next steps for a matter (no predictions)', permission: 'cases:read', params: idParams },
  c.journey,
);

export const insightsRouter = r.router;
export const caseJourneyRouter = cases.router;
