import type { Priority, TaskStatus } from '@prisma/client';

export interface TaskRefDto {
  id: string;
  title: string;
  status: TaskStatus;
}

export interface TaskDto {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: Priority;
  dueDate: Date | null;
  completedAt: Date | null;
  boardOrder: number;
  isOverdue: boolean;
  case: { id: string; caseRef: string; title: string } | null;
  assignee: { id: string; fullName: string } | null;
  createdBy: { id: string; fullName: string };
  /** Number of prerequisites that are not yet DONE. */
  openDependencyCount: number;
  commentCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface TaskCommentDto {
  id: string;
  body: string;
  author: { id: string; fullName: string };
  createdAt: Date;
}

export interface TaskDetailDto extends TaskDto {
  /** Tasks this task waits for. */
  dependencies: (TaskRefDto & { dependencyId: string })[];
  /** Tasks waiting for this one. */
  dependents: TaskRefDto[];
  comments: TaskCommentDto[];
  canDelete: boolean;
}

export type TaskBoardDto = Record<TaskStatus, TaskDto[]>;
