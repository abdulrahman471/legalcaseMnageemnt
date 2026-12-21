import { createModuleRouter } from '../../shared/http/router';
import { auditController } from './audit.controller';
import { listAuditLogsQuery } from './audit.validation';

const r = createModuleRouter('/audit-logs', 'Audit');

// Read-only by design: there are deliberately NO POST/PATCH/DELETE routes for audit logs.
r.get(
  '/',
  { summary: 'List audit log entries (filterable)', permission: 'audit:read', query: listAuditLogsQuery },
  auditController.list,
);
r.get('/resource-types', { summary: 'Distinct audited resource types', permission: 'audit:read' }, auditController.resourceTypes);

export const auditRouter = r.router;
