import { createModuleRouter } from '../../shared/http/router';
import { idParams } from '../../shared/validation';
import { tasksController as c } from './tasks.controller';
import {
  boardQuery,
  commentBody,
  createTaskBody,
  dependencyBody,
  dependencyParams,
  listTasksQuery,
  moveTaskBody,
  updateTaskBody,
} from './tasks.validation';

const r = createModuleRouter('/tasks', 'Tasks');
const WRITE = ['tasks:read', 'tasks:write'] as const;

r.get('/', { summary: 'List tasks (own/created unless tasks:read_all)', permission: 'tasks:read', query: listTasksQuery }, c.list);
r.get('/board', { summary: 'Kanban board grouped by status', permission: 'tasks:read', query: boardQuery }, c.board);
r.post('/', { summary: 'Create a task', permission: [...WRITE], body: createTaskBody }, c.create);
r.get('/:id', { summary: 'Task detail with dependencies and comments', permission: 'tasks:read', params: idParams }, c.get);
r.patch('/:id', { summary: 'Edit a task', permission: [...WRITE], params: idParams, body: updateTaskBody }, c.update);
r.post(
  '/:id/move',
  { summary: 'Move on the board (DONE is blocked by unfinished prerequisites)', permission: [...WRITE], params: idParams, body: moveTaskBody, successStatus: 200 },
  c.move,
);
r.delete('/:id', { summary: 'Delete a task (creator or team lead)', permission: [...WRITE], params: idParams }, c.remove);
r.post('/:id/dependencies', { summary: 'Add a prerequisite (cycle-checked)', permission: [...WRITE], params: idParams, body: dependencyBody }, c.addDependency);
r.delete('/:id/dependencies/:dependencyId', { summary: 'Remove a prerequisite', permission: [...WRITE], params: dependencyParams }, c.removeDependency);
r.post('/:id/comments', { summary: 'Comment on a task', permission: [...WRITE], params: idParams, body: commentBody }, c.addComment);

export const tasksRouter = r.router;
