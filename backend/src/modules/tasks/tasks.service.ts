import type { Prisma } from '@prisma/client';
import { TASK_STATUSES, TASK_STATUS_LABELS } from '@lexflow/shared';
import { withTenant, type TenantScope } from '../../shared/db/prisma';
import { forbidden, notFound, unprocessable } from '../../shared/errors';
import { can, type Actor, type MemberAuth } from '../../shared/http/context';
import { pageMeta } from '../../shared/validation';
import { auditService } from '../audit/audit.service';
import { casesService } from '../cases/cases.service';
import { notificationsService } from '../notifications/notifications.service';
import { usersService } from '../users/users.service';
import { tasksRepository } from './tasks.repository';
import type { TaskBoardDto, TaskDetailDto, TaskDto } from './tasks.types';
import type { BoardQuery, CreateTaskBody, ListTasksQuery, MoveTaskBody, UpdateTaskBody } from './tasks.validation';

type TaskRow = NonNullable<Awaited<ReturnType<typeof tasksRepository.findVisible>>>;

const BOARD_GAP = 1000;
/** Upper bound on dependency-graph traversal (a firm's task graph is small; this guards pathological input). */
const MAX_GRAPH_STEPS = 50;

/** Members see tasks assigned to or created by them; tasks:read_all widens this to the whole firm. */
export const taskAccessWhere = (auth: MemberAuth): Prisma.TaskWhereInput =>
  can(auth, 'tasks:read_all') ? {} : { OR: [{ assigneeId: auth.userId }, { createdById: auth.userId }] };

const toDto = (t: TaskRow): TaskDto => ({
  id: t.id,
  title: t.title,
  description: t.description,
  status: t.status,
  priority: t.priority,
  dueDate: t.dueDate,
  completedAt: t.completedAt,
  boardOrder: t.boardOrder,
  isOverdue: !!t.dueDate && t.status !== 'DONE' && t.dueDate.getTime() < Date.now(),
  case: t.case,
  assignee: t.assignee,
  createdBy: t.createdBy,
  openDependencyCount: t.dependencies.length,
  commentCount: t._count.comments,
  createdAt: t.createdAt,
  updatedAt: t.updatedAt,
});

function filterWhere(auth: MemberAuth, q: BoardQuery): Prisma.TaskWhereInput {
  return {
    AND: [
      taskAccessWhere(auth),
      q.caseId ? { caseId: q.caseId } : {},
      q.assigneeId ? { assigneeId: q.assigneeId } : {},
      q.priority ? { priority: q.priority } : {},
      q.mine ? { assigneeId: auth.userId } : {},
      q.overdue ? { dueDate: { lt: new Date() }, status: { not: 'DONE' } } : {},
      q.q
        ? { OR: [{ title: { contains: q.q, mode: 'insensitive' } }, { description: { contains: q.q, mode: 'insensitive' } }] }
        : {},
    ],
  };
}

async function loadVisible(scope: TenantScope, auth: MemberAuth, id: string): Promise<TaskRow> {
  const t = await tasksRepository.findVisible(scope, id, taskAccessWhere(auth));
  if (!t) throw notFound('Task');
  return t;
}

/**
 * Tasks on an archived matter are read-only, like the matter itself (TASK-ARCH). A closed but not
 * archived matter keeps its tasks editable on purpose: certified copies, fees and hand-back follow closure.
 */
async function loadWritable(scope: TenantScope, auth: MemberAuth, id: string): Promise<TaskRow> {
  const t = await loadVisible(scope, auth, id);
  if (t.caseId && (await tasksRepository.caseIsArchived(scope, t.caseId))) {
    throw unprocessable('This task belongs to an archived case, which is read-only. Restore the case first.');
  }
  return t;
}

/** Assignment rule: anyone may take a task themselves; assigning others needs tasks:read_all (team leads). */
async function resolveAssignee(scope: TenantScope, auth: MemberAuth, assigneeId: string | null): Promise<string | null> {
  if (!assigneeId) return null;
  if (assigneeId !== auth.userId && !can(auth, 'tasks:read_all')) {
    throw forbidden('You can only assign tasks to yourself');
  }
  if (!(await usersService.isActiveMember(scope, assigneeId))) throw notFound('Team member');
  return assigneeId;
}

/** A case-linked task may only go to someone who can open that case (otherwise its ref/title leak). */
async function assertAssigneeCanSeeCase(scope: TenantScope, assigneeId: string | null, caseId: string | null) {
  if (!assigneeId || !caseId) return;
  if (!(await casesService.memberCanReadCase(scope, assigneeId, caseId))) {
    throw unprocessable('The assignee does not have access to this case. Assign them to the case first.');
  }
}

async function resolveCase(scope: TenantScope, auth: MemberAuth, caseId: string | null) {
  if (!caseId) return null;
  return casesService.assertCaseAccess(scope, auth, caseId, { write: true });
}

/** Would adding "taskId depends on dependsOnId" close a cycle? (BFS over prerequisites of dependsOnId.) */
async function createsCycle(scope: TenantScope, taskId: string, dependsOnId: string): Promise<boolean> {
  const seen = new Set<string>([dependsOnId]);
  let frontier = [dependsOnId];
  for (let step = 0; frontier.length > 0; step++) {
    if (step > MAX_GRAPH_STEPS) return true; // refuse rather than risk an unbounded chain
    const next = await tasksRepository.prerequisiteIdsOf(scope, frontier);
    frontier = [];
    for (const id of next) {
      if (id === taskId) return true;
      if (!seen.has(id)) {
        seen.add(id);
        frontier.push(id);
      }
    }
  }
  return false;
}

async function notifyAssignee(scope: TenantScope, actorUserId: string, task: TaskRow) {
  if (!task.assigneeId) return;
  await notificationsService.notify(scope, actorUserId, {
    userId: task.assigneeId,
    type: 'TASK_ASSIGNED',
    title: 'Task assigned to you',
    body: `${task.title.slice(0, 150)}${task.case ? ` (${task.case.caseRef})` : ''}`,
    link: `/tasks?task=${task.id}`,
  });
}

export const tasksService = {
  list: (actor: Actor, q: ListTasksQuery) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const where: Prisma.TaskWhereInput = { AND: [filterWhere(actor.auth, q), q.status ? { status: q.status } : {}] };
      const { items, total } = await tasksRepository.list(scope, where, q);
      return { items: items.map(toDto), meta: pageMeta(q, total) };
    }),

  board: (actor: Actor, q: BoardQuery) =>
    withTenant(actor.auth.organizationId, async (scope): Promise<TaskBoardDto> => {
      const where = filterWhere(actor.auth, q);
      const columns = await Promise.all(TASK_STATUSES.map((status) => tasksRepository.boardColumn(scope, where, status)));
      return Object.fromEntries(TASK_STATUSES.map((status, i) => [status, (columns[i] ?? []).map(toDto)])) as TaskBoardDto;
    }),

  get: (actor: Actor, id: string) =>
    withTenant(actor.auth.organizationId, async (scope): Promise<TaskDetailDto> => {
      const t = await loadVisible(scope, actor.auth, id);
      const [deps, dependents, comments] = await tasksRepository.detailRelations(scope, id);
      return {
        ...toDto(t),
        dependencies: deps.map((d) => ({ dependencyId: d.id, ...d.dependsOn })),
        dependents: dependents.map((d) => d.task),
        comments: comments.map((c) => ({ id: c.id, body: c.body, author: c.author, createdAt: c.createdAt })),
        canDelete: t.createdById === actor.auth.userId || can(actor.auth, 'tasks:read_all'),
      };
    }),

  create: (actor: Actor, body: CreateTaskBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const caseRef = await resolveCase(scope, actor.auth, body.caseId ?? null);
      const assigneeId = await resolveAssignee(scope, actor.auth, body.assigneeId ?? actor.auth.userId);
      await assertAssigneeCanSeeCase(scope, assigneeId, caseRef?.id ?? null);
      const task = await tasksRepository.create(scope, {
        title: body.title,
        description: body.description ?? null,
        caseId: caseRef?.id ?? null,
        assigneeId,
        createdById: actor.auth.userId,
        priority: body.priority,
        status: body.status,
        dueDate: body.dueDate ?? null,
        boardOrder: (await tasksRepository.maxBoardOrder(scope, body.status)) + BOARD_GAP,
      });
      await notifyAssignee(scope, actor.auth.userId, task);
      if (caseRef) {
        await casesService.recordEvent(scope, actor.auth.userId, caseRef.id, 'TASK_CREATED', `Task created: ${task.title.slice(0, 150)}`, {
          taskId: task.id,
        });
      }
      await auditService.record(scope, actor, { action: 'task.create', resourceType: 'Task', resourceId: task.id, after: task });
      return toDto(task);
    }),

  update: (actor: Actor, id: string, body: UpdateTaskBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const before = await loadWritable(scope, actor.auth, id);
      const caseRef = body.caseId !== undefined ? await resolveCase(scope, actor.auth, body.caseId) : undefined;
      const assigneeChanged = body.assigneeId !== undefined && body.assigneeId !== before.assigneeId;
      const assigneeId = assigneeChanged ? await resolveAssignee(scope, actor.auth, body.assigneeId ?? null) : undefined;
      // A form resending the same case must not block an ordinary edit (title, due date).
      const caseChanged = caseRef !== undefined && (caseRef?.id ?? null) !== before.caseId;
      if (assigneeChanged || caseChanged) {
        await assertAssigneeCanSeeCase(
          scope,
          assigneeChanged ? (assigneeId ?? null) : before.assigneeId,
          caseRef !== undefined ? (caseRef?.id ?? null) : before.caseId,
        );
      }

      const updated = await tasksRepository.update(scope, id, {
        ...(body.title !== undefined ? { title: body.title } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.priority ? { priority: body.priority } : {}),
        ...(body.dueDate !== undefined ? { dueDate: body.dueDate } : {}),
        ...(caseRef !== undefined ? { caseId: caseRef?.id ?? null } : {}),
        ...(assigneeChanged ? { assigneeId } : {}),
      });
      if (assigneeChanged) await notifyAssignee(scope, actor.auth.userId, updated);
      await auditService.record(scope, actor, { action: 'task.update', resourceType: 'Task', resourceId: id, before, after: updated });
      return toDto(updated);
    }),

  /** Kanban move. Completing a task is blocked while any prerequisite is unfinished. */
  move: (actor: Actor, id: string, body: MoveTaskBody) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const before = await loadWritable(scope, actor.auth, id);
      if (body.status === 'DONE' && before.status !== 'DONE') {
        const open = await tasksRepository.openPrerequisites(scope, id);
        if (open.length > 0) {
          throw unprocessable(
            `Finish the prerequisite task${open.length > 1 ? 's' : ''} first`,
            open.map((d) => ({ path: 'dependencies', message: `${d.dependsOn.title} (${TASK_STATUS_LABELS[d.dependsOn.status]})` })),
          );
        }
      }
      const statusChanged = body.status !== before.status;
      const boardOrder = body.boardOrder ?? (statusChanged ? (await tasksRepository.maxBoardOrder(scope, body.status)) + BOARD_GAP : before.boardOrder);
      const updated = await tasksRepository.update(scope, id, {
        status: body.status,
        boardOrder,
        ...(statusChanged ? { completedAt: body.status === 'DONE' ? new Date() : null } : {}),
      });
      if (statusChanged) {
        await auditService.record(scope, actor, {
          action: 'task.status_change',
          resourceType: 'Task',
          resourceId: id,
          before: { status: before.status },
          after: { status: body.status },
        });
        if (body.status === 'DONE') {
          await notificationsService.notify(scope, actor.auth.userId, {
            userId: before.createdById,
            type: 'TASK_COMPLETED',
            title: 'Task completed',
            body: before.title.slice(0, 200),
            link: `/tasks?task=${id}`,
          });
          if (before.caseId) {
            await casesService.recordEvent(scope, actor.auth.userId, before.caseId, 'TASK_COMPLETED', `Task completed: ${before.title.slice(0, 150)}`, {
              taskId: id,
            });
          }
        }
      }
      return toDto(updated);
    }),

  remove: (actor: Actor, id: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const t = await loadWritable(scope, actor.auth, id);
      if (t.createdById !== actor.auth.userId && !can(actor.auth, 'tasks:read_all')) {
        throw forbidden('Only the creator or a team lead can delete this task');
      }
      await tasksRepository.removeAllDependenciesOf(scope, id);
      await tasksRepository.update(scope, id, { deletedAt: new Date() });
      await auditService.record(scope, actor, { action: 'task.delete', resourceType: 'Task', resourceId: id, before: t });
      return { id };
    }),

  addDependency: (actor: Actor, id: string, dependsOnTaskId: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const task = await loadWritable(scope, actor.auth, id);
      const prereq = await loadVisible(scope, actor.auth, dependsOnTaskId);
      if (task.id === prereq.id) throw unprocessable('A task cannot depend on itself');
      if (await tasksRepository.dependencyExists(scope, id, dependsOnTaskId)) throw unprocessable('This dependency already exists');
      if (task.status === 'DONE' && prereq.status !== 'DONE') {
        throw unprocessable('A completed task cannot wait on an unfinished task. Reopen it first.');
      }
      if (await createsCycle(scope, id, dependsOnTaskId)) {
        throw unprocessable('This dependency would create a circular chain of tasks');
      }
      const dep = await tasksRepository.addDependency(scope, id, dependsOnTaskId);
      await auditService.record(scope, actor, { action: 'task.dependency_add', resourceType: 'Task', resourceId: id, after: { dependsOnTaskId } });
      return { dependencyId: dep.id, id: prereq.id, title: prereq.title, status: prereq.status };
    }),

  removeDependency: (actor: Actor, id: string, dependencyId: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      await loadWritable(scope, actor.auth, id);
      const dep = await tasksRepository.findDependency(scope, id, dependencyId);
      if (!dep) throw notFound('Dependency');
      await tasksRepository.removeDependency(scope, dependencyId);
      await auditService.record(scope, actor, {
        action: 'task.dependency_remove',
        resourceType: 'Task',
        resourceId: id,
        before: { dependsOnTaskId: dep.dependsOnTaskId },
      });
      return { id: dependencyId };
    }),

  addComment: (actor: Actor, id: string, body: string) =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const task = await loadWritable(scope, actor.auth, id);
      const comment = await tasksRepository.addComment(scope, id, actor.auth.userId, body);
      const recipients = new Set([task.assigneeId, task.createdById].filter((u): u is string => !!u));
      for (const userId of recipients) {
        await notificationsService.notify(scope, actor.auth.userId, {
          userId,
          type: 'TASK_COMMENT',
          title: `New comment on "${task.title.slice(0, 80)}"`,
          body: body.slice(0, 200),
          link: `/tasks?task=${id}`,
        });
      }
      return { id: comment.id, body: comment.body, author: comment.author, createdAt: comment.createdAt };
    }),
};
