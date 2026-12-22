import { createModuleRouter } from '../../shared/http/router';
import { idParams } from '../../shared/validation';
import { ordersController as c } from './orders.controller';
import { fromProposalsBody, proposalsQuery } from './orders.validation';

/** Order-to-deadline proposals: read-only extraction, then creation only of what the advocate picked. */
const docs = createModuleRouter('/documents', 'Order directions');
docs.get(
  '/:id/order-proposals',
  {
    summary:
      'Directions and dates found in the extracted text of an order on a matter, each with its page and sentence (nothing is created)',
    permission: ['documents:read', 'cases:read'],
    params: idParams,
    query: proposalsQuery,
  },
  c.proposals,
);

const cases = createModuleRouter('/cases', 'Order directions');
cases.post(
  '/:id/obligations/from-proposals',
  {
    summary:
      'Record the directions the advocate selected and checked as duties on the matter (skips ones already open)',
    permission: ['cases:read', 'cases:write'],
    params: idParams,
    body: fromProposalsBody,
  },
  c.createFromProposals,
);

export const orderDocumentsRouter = docs.router;
export const orderCasesRouter = cases.router;
