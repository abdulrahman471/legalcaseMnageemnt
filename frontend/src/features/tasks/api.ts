import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { Priority, TaskStatus } from '@lexflow/shared';
import type { OptionsHook } from '@/components/EntityPicker';
import { api } from '@/lib/api';

/** Mirrors backend tasks.types.ts (dates as ISO strings). */
export interface TaskRef {
  id: string;
  title: string;
  status: TaskStatus;
}

export interface Task {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: Priority;
  dueDate: string | null;
  completedAt: string | null;
  boardOrder: number;
  isOverdue: boolean;
  case: { id: string; caseRef: string; title: string } | null;
  assignee: { id: string; fullName: string } | null;
  createdBy: { id: string; fullName: string };
  openDependencyCount: number;
  commentCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface TaskComment {
  id: string;
  body: string;
  author: { id: string; fullName: string };
  createdAt: string;
}

export interface TaskDetail extends Task {
  dependencies: (TaskRef & { dependencyId: string })[];
  dependents: TaskRef[];
  comments: TaskComment[];
  canDelete: boolean;
}

export type TaskBoard = Record<TaskStatus, Task[]>;

export interface TaskFilters {
  q?: string;
  caseId?: string;
  assigneeId?: string;
  priority?: Priority | '';
  mine?: boolean;
  overdue?: boolean;
}

export const taskKeys = { all: ['tasks'] as const };

export function useTaskBoard(filters: TaskFilters) {
  return useQuery({
    queryKey: ['tasks', 'board', filters],
    queryFn: ({ signal }) => api.get<TaskBoard>('/tasks/board', { ...filters }, signal),
    placeholderData: keepPreviousData,
  });
}

export function useTasks(params: TaskFilters & { page?: number; limit?: number; status?: TaskStatus | ''; sortBy?: 'dueDate' | 'createdAt' | 'priority' | 'title'; sortOrder?: 'asc' | 'desc' }, enabled = true) {
  return useQuery({
    queryKey: ['tasks', 'list', params],
    queryFn: ({ signal }) => api.list<Task>('/tasks', { ...params }, signal),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useTask(id: string | null | undefined) {
  return useQuery({
    queryKey: ['tasks', id],
    queryFn: ({ signal }) => api.get<TaskDetail>(`/tasks/${id}`, undefined, signal),
    enabled: !!id,
  });
}

/** Builds the prerequisite picker hook (excludes the task itself). A factory, not a hook. */
export function makeTaskPickerOptions(excludeId: string): OptionsHook {
  return (search, enabled) => {
    const q = useTasks({ q: search || undefined, limit: 20, sortBy: 'dueDate', sortOrder: 'asc' }, enabled);
    return {
      data: q.data?.data.filter((t) => t.id !== excludeId).map((t) => ({ id: t.id, label: t.title, sub: [t.case?.caseRef, t.assignee?.fullName, t.status.replace('_', ' ').toLowerCase()].filter(Boolean).join(' · ') })),
      isFetching: q.isFetching,
      isError: q.isError,
    };
  };
}
