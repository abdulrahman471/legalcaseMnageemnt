import type { Prisma, TaskStatus } from '@prisma/client';
import type { TenantScope } from '../../shared/db/prisma';
import { pageArgs } from '../../shared/validation';
import type { ListTasksQuery } from './tasks.validation';

const person = { select: { id: true, fullName: true } } as const;

export const taskInclude = {
  case: { select: { id: true, caseRef: true, title: true } },
  assignee: person,
  createdBy: person,
  dependencies: { where: { dependsOn: { status: { not: 'DONE' }, deletedAt: null } }, select: { id: true } },
  _count: { select: { comments: true } },
} satisfies Prisma.TaskInclude;

const live = (scope: TenantScope, where: Prisma.TaskWhereInput): Prisma.TaskWhereInput => ({
  AND: [where, { organizationId: scope.organizationId, deletedAt: null }],
});

export const tasksRepository = {
  async list(scope: TenantScope, where: Prisma.TaskWhereInput, q: ListTasksQuery) {
    const fullWhere = live(scope, where);
    const orderBy: Prisma.TaskOrderByWithRelationInput[] =
      q.sortBy === 'dueDate'
        ? [{ dueDate: { sort: q.sortOrder, nulls: 'last' } }, { createdAt: 'desc' }]
        : [{ [q.sortBy]: q.sortOrder }, { createdAt: 'desc' }];
    const [items, total] = await Promise.all([
      scope.db.task.findMany({ where: fullWhere, include: taskInclude, orderBy, ...pageArgs(q) }),
      scope.db.task.count({ where: fullWhere }),
    ]);
    return { items, total };
  },

  boardColumn: (scope: TenantScope, where: Prisma.TaskWhereInput, status: TaskStatus) =>
    scope.db.task.findMany({
      where: live(scope, { AND: [where, { status }] }),
      include: taskInclude,
      orderBy: [{ boardOrder: 'asc' }, { dueDate: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
      // DONE grows forever; the board shows the most relevant slice, the list view has everything.
      take: 200,
    }),

  caseIsArchived: async (scope: TenantScope, caseId: string) =>
    (await scope.db.case.count({ where: { id: caseId, organizationId: scope.organizationId, archivedAt: { not: null } } })) > 0,

  findVisible: (scope: TenantScope, id: string, access: Prisma.TaskWhereInput) =>
    scope.db.task.findFirst({ where: live(scope, { AND: [access, { id }] }), include: taskInclude }),

  detailRelations: (scope: TenantScope, id: string) =>
    Promise.all([
      scope.db.taskDependency.findMany({
        where: { organizationId: scope.organizationId, taskId: id, dependsOn: { deletedAt: null } },
        include: { dependsOn: { select: { id: true, title: true, status: true } } },
        orderBy: { createdAt: 'asc' },
      }),
      scope.db.taskDependency.findMany({
        where: { organizationId: scope.organizationId, dependsOnTaskId: id, task: { deletedAt: null } },
        include: { task: { select: { id: true, title: true, status: true } } },
        orderBy: { createdAt: 'asc' },
      }),
      scope.db.taskComment.findMany({
        where: { organizationId: scope.organizationId, taskId: id },
        include: { author: person },
        orderBy: { createdAt: 'asc' },
        take: 200,
      }),
    ]),

  maxBoardOrder: async (scope: TenantScope, status: TaskStatus) =>
    (
      await scope.db.task.aggregate({
        where: { organizationId: scope.organizationId, status, deletedAt: null },
        _max: { boardOrder: true },
      })
    )._max.boardOrder ?? 0,

  create: (scope: TenantScope, data: Omit<Prisma.TaskUncheckedCreateInput, 'organizationId'>) =>
    scope.db.task.create({ data: { ...data, organizationId: scope.organizationId }, include: taskInclude }),

  update: (scope: TenantScope, id: string, data: Prisma.TaskUncheckedUpdateInput) =>
    scope.db.task.update({ where: { id, organizationId: scope.organizationId }, data, include: taskInclude }),

  // ---- dependencies
  openPrerequisites: (scope: TenantScope, taskId: string) =>
    scope.db.taskDependency.findMany({
      where: { organizationId: scope.organizationId, taskId, dependsOn: { status: { not: 'DONE' }, deletedAt: null } },
      include: { dependsOn: { select: { id: true, title: true, status: true } } },
    }),
  /** Ids of tasks that the given tasks directly depend on (one BFS step). */
  prerequisiteIdsOf: async (scope: TenantScope, taskIds: string[]) =>
    (
      await scope.db.taskDependency.findMany({
        where: { organizationId: scope.organizationId, taskId: { in: taskIds } },
        select: { dependsOnTaskId: true },
      })
    ).map((d) => d.dependsOnTaskId),
  findDependency: (scope: TenantScope, taskId: string, id: string) =>
    scope.db.taskDependency.findFirst({ where: { id, taskId, organizationId: scope.organizationId } }),
  dependencyExists: async (scope: TenantScope, taskId: string, dependsOnTaskId: string) =>
    (await scope.db.taskDependency.count({ where: { organizationId: scope.organizationId, taskId, dependsOnTaskId } })) > 0,
  addDependency: (scope: TenantScope, taskId: string, dependsOnTaskId: string) =>
    scope.db.taskDependency.create({ data: { organizationId: scope.organizationId, taskId, dependsOnTaskId } }),
  removeDependency: (scope: TenantScope, id: string) =>
    scope.db.taskDependency.delete({ where: { id, organizationId: scope.organizationId } }),
  removeAllDependenciesOf: (scope: TenantScope, taskId: string) =>
    scope.db.taskDependency.deleteMany({
      where: { organizationId: scope.organizationId, OR: [{ taskId }, { dependsOnTaskId: taskId }] },
    }),

  // ---- comments
  addComment: (scope: TenantScope, taskId: string, authorId: string, body: string) =>
    scope.db.taskComment.create({
      data: { organizationId: scope.organizationId, taskId, authorId, body },
      include: { author: person },
    }),
};
