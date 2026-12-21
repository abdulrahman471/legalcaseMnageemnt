import { createModuleRouter } from '../../shared/http/router';
import { organizationsController } from './organizations.controller';
import { updateOrganizationBody } from './organizations.validation';

const r = createModuleRouter('/organizations', 'Organizations');

r.get('/current', { summary: 'Active organization profile', permission: 'org:read' }, organizationsController.current);
r.patch(
  '/current',
  { summary: 'Update organization profile & settings', permission: 'org:manage', body: updateOrganizationBody },
  organizationsController.update,
);

export const organizationsRouter = r.router;
