import { createModuleRouter } from '../../shared/http/router';
import { idParams } from '../../shared/validation';
import { notesController as c } from './notes.controller';
import { createNoteBody, updateNoteBody } from './notes.validation';

/** Case-scoped note routes, mounted alongside the cases router at /cases. */
const caseNotes = createModuleRouter('/cases', 'Case notes');
caseNotes.get('/:id/notes', { summary: 'Threaded case notes', permission: ['cases:read', 'notes:read'], params: idParams }, c.listForCase);
caseNotes.post(
  '/:id/notes',
  { summary: 'Post a note (internal by default)', permission: ['cases:read', 'notes:write'], params: idParams, body: createNoteBody },
  c.create,
);

const notes = createModuleRouter('/notes', 'Case notes');
notes.patch('/:id', { summary: 'Edit / pin / publish a note', permission: ['cases:read', 'notes:write'], params: idParams, body: updateNoteBody }, c.update);
notes.delete('/:id', { summary: 'Delete own note (soft)', permission: ['cases:read', 'notes:write'], params: idParams }, c.remove);

export const caseNotesRouter = caseNotes.router;
export const notesRouter = notes.router;
