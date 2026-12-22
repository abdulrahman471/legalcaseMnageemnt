import { createModuleRouter } from '../../shared/http/router';
import { idParams } from '../../shared/validation';
import { relationsController as c } from './relations.controller';
import { createLinkBody, linkParams } from './relations.validation';

/** Case relationship graph. Matter-scoped routes, mounted beside the cases router at /cases. */
const r = createModuleRouter('/cases', 'Case relationships');
r.get(
  '/:id/links',
  {
    summary:
      'Matters linked to this one (appeal of, connected…); ones you cannot open are shown as restricted',
    permission: 'cases:read',
    params: idParams,
  },
  c.list,
);
r.post(
  '/:id/links',
  {
    summary: 'Link this matter to another matter you can open',
    permission: ['cases:read', 'cases:write'],
    params: idParams,
    body: createLinkBody,
  },
  c.create,
);
r.delete(
  '/:id/links/:linkId',
  { summary: 'Remove a link between matters', permission: ['cases:read', 'cases:write'], params: linkParams },
  c.remove,
);
r.get(
  '/:id/graph',
  {
    summary:
      'Relationship graph of a matter: linked matters, parties, advocates, hearings, papers, open duties and matters sharing a party',
    permission: 'cases:read',
    params: idParams,
  },
  c.graph,
);

export const caseRelationsRouter = r.router;
