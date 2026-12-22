import { createModuleRouter } from '../../shared/http/router';
import { insightsController as c } from './insights.controller';
import { insightsQuery } from './insights.validation';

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

export const insightsRouter = r.router;
