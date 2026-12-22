import { createModuleRouter } from '../../shared/http/router';
import { idParams } from '../../shared/validation';
import { casesController as c } from './cases.controller';
import {
  assignLawyerBody,
  assignmentParams,
  changeStageBody,
  changeStatusBody,
  createCaseBody,
  duplicateCheckBody,
  eventsQuery,
  listCasesQuery,
  partyBody,
  partyParams,
  referenceBody,
  referenceParams,
  updateCaseBody,
} from './cases.validation';

const r = createModuleRouter('/cases', 'Cases');

r.get('/', { summary: 'List cases (search, filter, sort, paginate; assigned-only unless cases:read_all)', permission: 'cases:read', query: listCasesQuery }, c.list);
r.post('/', { summary: 'Register a case with parties and lead advocate', permission: 'cases:write', body: createCaseBody }, c.create);
r.post('/duplicate-check', { summary: 'Soft duplicate warning: same CNR or court case number in this firm', permission: 'cases:write', body: duplicateCheckBody, successStatus: 200 }, c.duplicateCheck);
r.get('/:id', { summary: 'Case workspace detail', permission: 'cases:read', params: idParams }, c.get);
r.patch('/:id', { summary: 'Update case details', permission: 'cases:write', params: idParams, body: updateCaseBody }, c.update);
r.get('/:id/closure-check', { summary: 'Closure checklist: open tasks and future hearings before disposal', permission: 'cases:read', params: idParams }, c.closureCheck);
r.post('/:id/status', { summary: 'Transition status (closing requires an outcome; optional disposal date and future-hearing cancellation)', permission: 'cases:write', params: idParams, body: changeStatusBody, successStatus: 200 }, c.changeStatus);
r.post('/:id/stage', { summary: 'Move to a lifecycle stage', permission: 'cases:write', params: idParams, body: changeStageBody, successStatus: 200 }, c.changeStage);
r.post('/:id/archive', { summary: 'Archive a closed case', permission: 'cases:archive', params: idParams, successStatus: 200 }, c.archive);
r.post('/:id/restore', { summary: 'Restore an archived case', permission: 'cases:archive', params: idParams, successStatus: 200 }, c.restore);

r.get('/:id/parties', { summary: 'List parties', permission: 'cases:read', params: idParams }, c.listParties);
r.post('/:id/parties', { summary: 'Add a party / opposing counsel', permission: 'cases:write', params: idParams, body: partyBody }, c.addParty);
r.patch('/:id/parties/:partyId', { summary: 'Update a party', permission: 'cases:write', params: partyParams, body: partyBody }, c.updateParty);
r.delete('/:id/parties/:partyId', { summary: 'Remove a party', permission: 'cases:write', params: partyParams }, c.removeParty);

r.get('/:id/lawyers', { summary: 'List assigned advocates', permission: 'cases:read', params: idParams }, c.listAssignments);
r.post('/:id/lawyers', { summary: 'Assign an advocate', permission: ['cases:read', 'cases:assign'], params: idParams, body: assignLawyerBody }, c.assignLawyer);
r.delete('/:id/lawyers/:assignmentId', { summary: 'Unassign an advocate', permission: ['cases:read', 'cases:assign'], params: assignmentParams }, c.unassignLawyer);

r.get('/:id/references', { summary: 'List court references (CNR, filing, registration)', permission: 'cases:read', params: idParams }, c.listReferences);
r.post('/:id/references', { summary: 'Add a court reference number', permission: 'cases:write', params: idParams, body: referenceBody }, c.addReference);
r.delete('/:id/references/:referenceId', { summary: 'Remove a court reference', permission: 'cases:write', params: referenceParams }, c.removeReference);

r.get('/:id/events', { summary: 'Chronological case timeline (append-only)', permission: 'cases:read', params: idParams, query: eventsQuery }, c.events);

export const casesRouter = r.router;
