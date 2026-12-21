import { createModuleRouter } from '../../shared/http/router';
import { idParams } from '../../shared/validation';
import { courtsController as c } from './courts.controller';
import {
  createCourtBody,
  createCourtroomBody,
  createLocationBody,
  listCourtsQuery,
  locationParams,
  updateCourtBody,
} from './courts.validation';

const r = createModuleRouter('/courts', 'Indian courts');

// Manual-entry directory only: LEXFLOW never scrapes eCourts or fabricates government APIs.
r.get('/types', { summary: 'Court hierarchy types (Supreme, High, District, ...)', permission: 'courts:read' }, c.types);
r.get('/', { summary: 'List courts (global directory + firm-added)', permission: 'courts:read', query: listCourtsQuery }, c.list);
r.post('/', { summary: 'Add a court to the firm directory', permission: 'courts:manage', body: createCourtBody }, c.create);
r.post(
  '/locations/:locationId/courtrooms',
  { summary: 'Add a courtroom / court hall to a bench', permission: 'courts:manage', params: locationParams, body: createCourtroomBody },
  c.addCourtroom,
);
r.get('/:id', { summary: 'Court detail with benches & courtrooms', permission: 'courts:read', params: idParams }, c.get);
r.patch('/:id', { summary: 'Update a firm-added court', permission: 'courts:manage', params: idParams, body: updateCourtBody }, c.update);
r.post('/:id/locations', { summary: 'Add a bench / court complex', permission: 'courts:manage', params: idParams, body: createLocationBody }, c.addLocation);

export const courtsRouter = r.router;
