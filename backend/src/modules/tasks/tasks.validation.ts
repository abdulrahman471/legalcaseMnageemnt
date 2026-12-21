import { z } from 'zod';
import { PRIORITIES, TASK_STATUSES } from '@lexflow/shared';
import { booleanQuery, optionalDateTime, optionalText, optionalUuid, paginationQuery, searchQuery, text, uuid } from '../../shared/validation';

export const createTaskBody = z.object({
  title: text(200, 2),
  description: optionalText(5000),
  caseId: optionalUuid(),
  /** User id of the assignee (defaults to the creator). */
  assigneeId: optionalUuid(),
  priority: z.enum(PRIORITIES).default('MEDIUM'),
  status: z.enum(['TODO', 'IN_PROGRESS', 'IN_REVIEW']).default('TODO'),
  dueDate: optionalDateTime(),
});
export type CreateTaskBody = z.infer<typeof createTaskBody>;

export const updateTaskBody = z.object({
  title: text(200, 2).optional(),
  description: optionalText(5000),
  caseId: optionalUuid(),
  assigneeId: optionalUuid(),
  priority: z.enum(PRIORITIES).optional(),
  dueDate: optionalDateTime(),
});
export type UpdateTaskBody = z.infer<typeof updateTaskBody>;

/** Kanban move: new column and (optionally) position. */
export const moveTaskBody = z.object({
  status: z.enum(TASK_STATUSES),
  boardOrder: z.coerce.number().int().min(0).max(1_000_000_000).optional(),
});
export type MoveTaskBody = z.infer<typeof moveTaskBody>;

const filters = {
  q: searchQuery(),
  caseId: optionalUuid(),
  assigneeId: optionalUuid(),
  priority: z.enum(PRIORITIES).optional(),
  mine: booleanQuery(),
  overdue: booleanQuery(),
};

export const listTasksQuery = paginationQuery(['dueDate', 'createdAt', 'priority', 'title'], 'dueDate').extend({
  ...filters,
  status: z.enum(TASK_STATUSES).optional(),
  sortOrder: z.enum(['asc', 'desc']).default('asc'),
});
export type ListTasksQuery = z.infer<typeof listTasksQuery>;

export const boardQuery = z.object(filters);
export type BoardQuery = z.infer<typeof boardQuery>;

export const dependencyBody = z.object({ dependsOnTaskId: uuid() });
export const dependencyParams = z.object({ id: uuid(), dependencyId: uuid() });
export const commentBody = z.object({ body: text(4000) });
