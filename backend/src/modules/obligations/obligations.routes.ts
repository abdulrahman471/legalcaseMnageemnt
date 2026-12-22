import { createModuleRouter } from '../../shared/http/router';
import { idParams } from '../../shared/validation';
import { obligationsController as c } from './obligations.controller';
import { createObligationBody, listObligationsQuery, updateObligationBody } from './obligations.validation';

/** Matter-scoped routes, mounted beside the cases router at /cases. */
const caseObligations = createModuleRouter('/cases', 'Obligations');
caseObligations.get('/:id/obligations', { summary: 'Court directions, registry objections and other duties on a matter', permission: 'cases:read', params: idParams }, c.listForCase);
caseObligations.post(
  '/:id/obligations',
  { summary: 'Record a duty on a matter (direction, objection, service, certified copy, filing)', permission: ['cases:read', 'cases:write'], params: idParams, body: createObligationBody },
  c.create,
);

const obligations = createModuleRouter('/obligations', 'Obligations');
obligations.get('/', { summary: 'Firm compliance register (matters you can open)', permission: 'cases:read', query: listObligationsQuery }, c.list);
obligations.get('/summary', { summary: 'Open, overdue and due-this-week counts', permission: 'cases:read' }, c.summary);
obligations.patch(
  '/:id',
  { summary: 'Edit, assign, comply, waive or reopen (resolution needs a note or evidence)', permission: ['cases:read', 'cases:write'], params: idParams, body: updateObligationBody },
  c.update,
);

export const caseObligationsRouter = caseObligations.router;
export const obligationsRouter = obligations.router;
