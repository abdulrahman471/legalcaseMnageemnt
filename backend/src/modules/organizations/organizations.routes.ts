import { exportRateLimit } from '../../middleware/security';
import { createModuleRouter } from '../../shared/http/router';
import { organizationsController } from './organizations.controller';
import { updateOrganizationBody } from './organizations.validation';

const r = createModuleRouter('/organizations', 'Organizations');

r.get(
  '/current/access',
  { summary: 'My role and effective permissions in the active organization' },
  organizationsController.access,
);
r.get(
  '/current',
  { summary: 'Active organization profile', permission: 'org:read' },
  organizationsController.current,
);
r.get(
  '/current/export',
  {
    summary: 'Owner-only: download all firm data as one JSON file (secrets removed; audited)',
    permission: 'org:manage',
    before: [exportRateLimit],
  },
  organizationsController.exportData,
);
r.get(
  '/current/integrations',
  {
    summary: 'Admin: status of external integrations (email, storage, malware scan, monitoring) — no hosts, keys or DSNs',
    permission: 'org:manage',
  },
  organizationsController.integrations,
);
r.patch(
  '/current',
  {
    summary: 'Update organization profile & settings',
    permission: 'org:manage',
    body: updateOrganizationBody,
  },
  organizationsController.update,
);

export const organizationsRouter = r.router;
