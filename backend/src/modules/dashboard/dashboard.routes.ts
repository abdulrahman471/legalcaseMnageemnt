import { createModuleRouter } from '../../shared/http/router';
import { dashboardController as c } from './dashboard.controller';
import { searchParamsQuery } from './dashboard.validation';

const r = createModuleRouter('', 'Dashboard');

r.get('/dashboard', { summary: 'Permission-aware firm overview: KPIs, charts, upcoming hearings, my tasks, activity', permission: 'org:read' }, c.overview);
r.get('/search', { summary: 'Global search across cases (incl. CNR / court numbers), clients, documents and tasks', permission: 'org:read', query: searchParamsQuery }, c.search);

export const dashboardRouter = r.router;
