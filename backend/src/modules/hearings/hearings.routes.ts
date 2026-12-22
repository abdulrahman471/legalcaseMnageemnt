import { createModuleRouter } from '../../shared/http/router';
import { idParams } from '../../shared/validation';
import { hearingsController as c } from './hearings.controller';
import {
  attendanceBody,
  calendarExportQuery,
  calendarQuery,
  cancelBody,
  conflictsQuery,
  createHearingBody,
  listHearingsQuery,
  outcomeBody,
  participantBody,
  participantParams,
  updateHearingBody,
} from './hearings.validation';

const r = createModuleRouter('/hearings', 'Hearings');
const READ = ['hearings:read', 'cases:read'] as const;
const WRITE = ['hearings:read', 'hearings:write', 'cases:read'] as const;

// Static paths first so they are not captured by /:id.
r.get('/', { summary: 'List hearings (filters, pagination; scoped to accessible cases)', permission: [...READ], query: listHearingsQuery }, c.list);
r.get('/calendar.ics', { summary: 'Download hearings in a date range as an iCalendar file (party names only with detail=full; audited)', permission: [...READ], query: calendarExportQuery }, c.calendarIcs);
r.get('/calendar', { summary: 'Hearings in a date range (max 100 days) for calendar views', permission: [...READ], query: calendarQuery }, c.calendar);
r.get(
  '/conflicts',
  { summary: 'Check advocate (blocking) and courtroom (informational) overlaps before scheduling', permission: [...READ], query: conflictsQuery },
  c.conflicts,
);
r.post(
  '/',
  { summary: 'Schedule a hearing (409 HEARING_CONFLICT on advocate overlap unless overridden with a reason)', permission: [...WRITE], body: createHearingBody },
  c.create,
);
r.get('/:id', { summary: 'Hearing detail with participants and adjournment chain', permission: [...READ], params: idParams }, c.get);
r.patch('/:id', { summary: 'Edit / reschedule a scheduled hearing', permission: [...WRITE], params: idParams, body: updateHearingBody }, c.update);
r.post(
  '/:id/outcome',
  { summary: 'Record outcome; adjournment creates the next hearing', permission: [...WRITE], params: idParams, body: outcomeBody, successStatus: 200 },
  c.outcome,
);
r.post('/:id/cancel', { summary: 'Cancel a scheduled hearing', permission: [...WRITE], params: idParams, body: cancelBody, successStatus: 200 }, c.cancel);
r.post('/:id/participants', { summary: 'Add a participant', permission: [...WRITE], params: idParams, body: participantBody }, c.addParticipant);
r.patch(
  '/:id/participants/:participantId',
  { summary: 'Mark participant attendance', permission: [...WRITE], params: participantParams, body: attendanceBody },
  c.setAttendance,
);
r.delete('/:id/participants/:participantId', { summary: 'Remove a participant', permission: [...WRITE], params: participantParams }, c.removeParticipant);

export const hearingsRouter = r.router;
