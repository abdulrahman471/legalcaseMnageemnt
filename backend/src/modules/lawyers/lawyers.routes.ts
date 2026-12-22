import { createModuleRouter } from '../../shared/http/router';
import { idParams } from '../../shared/validation';
import { lawyersController as c } from './lawyers.controller';
import {
  createLawyerBody,
  createStaffBody,
  handoverBody,
  handoverPreviewQuery,
  listLawyersQuery,
  listStaffQuery,
  updateLawyerBody,
  updateStaffBody,
} from './lawyers.validation';

const r = createModuleRouter('/lawyers', 'Advocates & staff');

r.get('/', { summary: 'List advocates with live workload', permission: 'lawyers:read', query: listLawyersQuery }, c.list);
r.post('/', { summary: 'Create an advocate profile for a member', permission: 'lawyers:manage', body: createLawyerBody }, c.create);
r.get('/staff', { summary: 'List non-advocate staff profiles', permission: 'lawyers:read', query: listStaffQuery }, c.listStaff);
r.post('/staff', { summary: 'Create a staff profile for a member', permission: 'lawyers:manage', body: createStaffBody }, c.createStaff);
r.patch('/staff/:id', { summary: 'Update a staff profile', permission: 'lawyers:manage', params: idParams, body: updateStaffBody }, c.updateStaff);
r.get('/:id', { summary: 'Advocate detail: assignments & upcoming hearings', permission: 'lawyers:read', params: idParams }, c.get);
r.patch('/:id', { summary: 'Update an advocate profile', permission: 'lawyers:manage', params: idParams, body: updateLawyerBody }, c.update);
r.get(
  '/:id/handover-preview',
  { summary: 'Preview the work an advocate handover would move', permission: 'lawyers:manage', params: idParams, query: handoverPreviewQuery },
  c.handoverPreview,
);
r.post('/:id/handover', { summary: "Hand over an advocate's matters, future hearings and open tasks to another advocate", permission: 'lawyers:manage', params: idParams, body: handoverBody }, c.handover);

export const lawyersRouter = r.router;
