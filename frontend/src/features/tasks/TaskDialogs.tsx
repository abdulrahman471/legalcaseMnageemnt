import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { PRIORITIES, PRIORITY_LABELS, TASK_STATUSES, TASK_STATUS_LABELS, type TaskStatus } from '@lexflow/shared';
import { Link2, Lock, MessageSquare, Pencil, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { z } from 'zod';
import { ConfirmDialog, ErrorState, FormAlert, LoadingRows } from '@/components/common';
import { EnumOptions, PriorityBadge } from '@/components/domain';
import { EntityPicker } from '@/components/EntityPicker';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/form-controls';
import { Dialog, DialogContent, DialogFooter, SheetContent } from '@/components/ui/overlays';
import { Avatar, Badge } from '@/components/ui/surfaces';
import { ApiError, api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { applyServerErrors } from '@/lib/forms';
import { cn, formatDate, relativeTime, toDateInput } from '@/lib/utils';
import { useCasePickerOptions } from '@/features/cases/api';
import { useMemberPickerOptions } from '@/features/settings/api';
import { useTask, makeTaskPickerOptions, type Task, type TaskDetail } from './api';

export function useInvalidateTasks() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ['tasks'] });
    void qc.invalidateQueries({ queryKey: ['dashboard'] });
    void qc.invalidateQueries({ queryKey: ['cases'] });
    void qc.invalidateQueries({ queryKey: ['lawyers'] });
  };
}

/** Due dates are calendar days; stored as 6 pm IST that day (end of the court working day). */
const dueToIso = (d: string) => (d ? new Date(`${d}T18:00:00+05:30`).toISOString() : null);

// ============================================================================ Create / edit

const taskSchema = z.object({
  title: z.string().trim().min(2, 'Must be at least 2 characters').max(200),
  description: z.string().trim().max(5000),
  caseId: z.string(),
  assigneeId: z.string(),
  priority: z.enum(PRIORITIES),
  status: z.enum(['TODO', 'IN_PROGRESS', 'IN_REVIEW']),
  dueDate: z.string(),
});
type TaskForm = z.infer<typeof taskSchema>;

export function TaskFormDialog({
  open,
  onOpenChange,
  task,
  caseId,
  caseLabel,
  defaultStatus = 'TODO',
  initialTitle,
  initialDescription,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  task?: TaskDetail;
  caseId?: string;
  caseLabel?: string;
  defaultStatus?: 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW';
  /** Prefill for a new task (for example a step suggested by the matter assistant). */
  initialTitle?: string;
  initialDescription?: string;
  onSaved?: (t: Task) => void;
}) {
  const { user, can } = useAuth();
  const invalidate = useInvalidateTasks();
  const canAssignOthers = can('tasks:read_all');
  const [labels, setLabels] = useState<{ case?: string; assignee?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<TaskForm>({
    resolver: zodResolver(taskSchema),
    values: {
      title: task?.title ?? initialTitle ?? '',
      description: task?.description ?? initialDescription ?? '',
      caseId: task?.case?.id ?? caseId ?? '',
      assigneeId: task?.assignee?.id ?? user?.id ?? '',
      priority: task?.priority ?? 'MEDIUM',
      status: defaultStatus,
      dueDate: toDateInput(task?.dueDate),
    },
  });
  const e = form.formState.errors;
  const caseText = labels.case ?? (task?.case ? `${task.case.caseRef} · ${task.case.title}` : caseLabel);
  const assigneeText = labels.assignee ?? (task?.assignee ? task.assignee.fullName : user ? `${user.fullName} (me)` : undefined);

  const save = useMutation({
    mutationFn: (v: TaskForm) => {
      const body = { title: v.title, description: v.description, caseId: v.caseId || null, assigneeId: v.assigneeId || null, priority: v.priority, dueDate: dueToIso(v.dueDate) };
      return task ? api.patch<Task>(`/tasks/${task.id}`, body) : api.post<Task>('/tasks', { ...body, status: v.status });
    },
    onSuccess: (t) => {
      invalidate();
      toast.success(task ? 'Task updated' : 'Task created');
      form.reset();
      setLabels({});
      onOpenChange(false);
      onSaved?.(t);
    },
    onError: (err) => setFormError(applyServerErrors(err, form.setError, Object.keys(taskSchema.shape))),
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) setFormError(null);
        onOpenChange(o);
      }}
    >
      <DialogContent title={task ? 'Edit task' : 'New task'}>
        <form id="task-form" noValidate className="grid gap-4" onSubmit={form.handleSubmit((v) => save.mutate(v))}>
          <FormAlert message={formError} />
          <Field label="Title" htmlFor="task-title" required error={e.title?.message}>
            <Input id="task-title" autoFocus placeholder="e.g. File rejoinder before next date" aria-invalid={!!e.title} {...form.register('title')} />
          </Field>
          <Field label="Matter" htmlFor="task-case" error={e.caseId?.message}>
            <Controller
              control={form.control}
              name="caseId"
              render={({ field }) => (
                <EntityPicker
                  id="task-case"
                  value={field.value}
                  selectedLabel={caseText}
                  disabled={!!caseId}
                  clearable={!caseId}
                  useOptions={useCasePickerOptions}
                  placeholder="Not linked to a matter"
                  onChange={(o) => {
                    field.onChange(o?.id ?? '');
                    setLabels((l) => ({ ...l, case: o?.label }));
                  }}
                />
              )}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Assignee" htmlFor="task-assignee" error={e.assigneeId?.message} hint={canAssignOthers ? undefined : 'You can assign tasks to yourself'}>
              <Controller
                control={form.control}
                name="assigneeId"
                render={({ field }) => (
                  <EntityPicker
                    id="task-assignee"
                    value={field.value}
                    selectedLabel={assigneeText}
                    disabled={!canAssignOthers}
                    useOptions={useMemberPickerOptions}
                    placeholder="Unassigned"
                    onChange={(o) => {
                      field.onChange(o?.id ?? '');
                      setLabels((l) => ({ ...l, assignee: o?.label }));
                    }}
                  />
                )}
              />
            </Field>
            <Field label="Due date" htmlFor="task-due" error={e.dueDate?.message}>
              <Input id="task-due" type="date" {...form.register('dueDate')} />
            </Field>
            <Field label="Priority" htmlFor="task-priority">
              <Select id="task-priority" {...form.register('priority')}>
                <EnumOptions labels={PRIORITY_LABELS} />
              </Select>
            </Field>
            {!task ? (
              <Field label="Column" htmlFor="task-status">
                <Select id="task-status" {...form.register('status')}>
                  <option value="TODO">{TASK_STATUS_LABELS.TODO}</option>
                  <option value="IN_PROGRESS">{TASK_STATUS_LABELS.IN_PROGRESS}</option>
                  <option value="IN_REVIEW">{TASK_STATUS_LABELS.IN_REVIEW}</option>
                </Select>
              </Field>
            ) : null}
          </div>
          <Field label="Details" htmlFor="task-description" error={e.description?.message}>
            <Textarea id="task-description" rows={3} {...form.register('description')} />
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="task-form" loading={save.isPending}>
            {task ? 'Save changes' : 'Create task'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================ Detail panel

export function TaskDetailPanel({ taskId, onClose }: { taskId: string; onClose: () => void }) {
  const q = useTask(taskId);
  return (
    <SheetContent aria-describedby={undefined} className="w-full sm:max-w-xl">
      {q.isPending ? (
        <LoadingRows rows={6} />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <TaskDetailBody task={q.data} onClose={onClose} />
      )}
    </SheetContent>
  );
}

function TaskDetailBody({ task, onClose }: { task: TaskDetail; onClose: () => void }) {
  const { can } = useAuth();
  const invalidate = useInvalidateTasks();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [comment, setComment] = useState('');
  const writable = can('tasks:write');
  const taskOptions = useMemo(() => makeTaskPickerOptions(task.id), [task.id]);

  const move = useMutation({
    mutationFn: (status: TaskStatus) => api.post<Task>(`/tasks/${task.id}/move`, { status }),
    onSuccess: (t) => {
      invalidate();
      toast.success(`Moved to ${TASK_STATUS_LABELS[t.status]}`);
    },
    onError: (err) => toast.error(blockedMessage(err)),
  });
  const addDependency = useMutation({
    mutationFn: (dependsOnTaskId: string) => api.post(`/tasks/${task.id}/dependencies`, { dependsOnTaskId }),
    onSuccess: () => {
      invalidate();
      toast.success('Prerequisite added');
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const removeDependency = useMutation({
    mutationFn: (dependencyId: string) => api.delete(`/tasks/${task.id}/dependencies/${dependencyId}`),
    onSuccess: () => invalidate(),
    onError: (err) => toast.error(errorMessage(err)),
  });
  const addComment = useMutation({
    mutationFn: () => api.post(`/tasks/${task.id}/comments`, { body: comment.trim() }),
    onSuccess: () => {
      setComment('');
      invalidate();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const remove = useMutation({
    mutationFn: () => api.delete(`/tasks/${task.id}`),
    onSuccess: () => {
      invalidate();
      toast.success('Task deleted');
      onClose();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start gap-2 border-b p-4 pr-12">
        <div className="min-w-0 flex-1">
          <h2 className="font-serif text-lg leading-snug font-semibold">{task.title}</h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <PriorityBadge priority={task.priority} />
            {task.isOverdue ? <Badge tone="danger">Overdue</Badge> : null}
            {task.openDependencyCount ? (
              <Badge tone="warning">
                <Lock className="size-3" aria-hidden /> Waiting on {task.openDependencyCount}
              </Badge>
            ) : null}
          </div>
        </div>
      </div>
      <div className="grid flex-1 content-start gap-5 overflow-y-auto p-4">
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <p className="text-xs text-muted-foreground">Status</p>
            {writable ? (
              <Select aria-label="Move task" value={task.status} disabled={move.isPending} onChange={(e) => move.mutate(e.target.value as TaskStatus)} className="mt-1">
                {TASK_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {TASK_STATUS_LABELS[s]}
                  </option>
                ))}
              </Select>
            ) : (
              <p className="mt-1">{TASK_STATUS_LABELS[task.status]}</p>
            )}
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Due</p>
            <p className={cn('mt-2', task.isOverdue && 'font-medium text-destructive')}>{task.dueDate ? formatDate(task.dueDate) : '—'}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Assignee</p>
            <p className="mt-1">{task.assignee?.fullName ?? 'Unassigned'}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Matter</p>
            <p className="mt-1">
              {task.case ? (
                <Link to={`/cases/${task.case.id}`} className="text-primary hover:underline">
                  {task.case.caseRef}
                </Link>
              ) : (
                '—'
              )}
            </p>
          </div>
        </div>
        {task.description ? <p className="text-sm whitespace-pre-wrap">{task.description}</p> : null}
        <p className="text-xs text-muted-foreground">
          Created by {task.createdBy.fullName} · {relativeTime(task.createdAt)}
          {task.completedAt ? ` · completed ${formatDate(task.completedAt)}` : ''}
        </p>

        <section>
          <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
            <Link2 className="size-4" aria-hidden /> Prerequisites
          </h3>
          <p className="mb-2 text-xs text-muted-foreground">This task cannot be marked done until these are done.</p>
          {task.dependencies.length ? (
            <ul className="mb-2 grid gap-1">
              {task.dependencies.map((d) => (
                <li key={d.dependencyId} className="flex items-center gap-2 rounded-md border px-2 py-1.5 text-sm">
                  <span className={cn('size-2 shrink-0 rounded-full', d.status === 'DONE' ? 'bg-success' : 'bg-warning')} aria-hidden />
                  <span className={cn('flex-1 truncate', d.status === 'DONE' && 'text-muted-foreground line-through')}>{d.title}</span>
                  <span className="text-xs text-muted-foreground">{TASK_STATUS_LABELS[d.status]}</span>
                  {writable ? (
                    <Button variant="ghost" size="icon-sm" aria-label={`Remove prerequisite ${d.title}`} onClick={() => removeDependency.mutate(d.dependencyId)}>
                      <X />
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
          {writable ? <EntityPicker id="add-dependency" value={null} useOptions={taskOptions} placeholder="Add a prerequisite task…" onChange={(o) => o && addDependency.mutate(o.id)} /> : null}
          {task.dependents.length ? (
            <p className="mt-2 text-xs text-muted-foreground">
              Blocking: {task.dependents.map((d) => d.title).join(', ')}
            </p>
          ) : null}
        </section>

        <section>
          <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
            <MessageSquare className="size-4" aria-hidden /> Comments ({task.comments.length})
          </h3>
          <ul className="grid gap-3">
            {task.comments.map((c) => (
              <li key={c.id} className="flex gap-2">
                <Avatar name={c.author.fullName} className="size-7 text-[10px]" />
                <div className="min-w-0 flex-1 rounded-md bg-muted/50 px-3 py-2">
                  <p className="text-xs">
                    <span className="font-medium">{c.author.fullName}</span> <span className="text-muted-foreground">· {relativeTime(c.createdAt)}</span>
                  </p>
                  <p className="mt-0.5 text-sm whitespace-pre-wrap">{c.body}</p>
                </div>
              </li>
            ))}
          </ul>
          {writable ? (
            <form
              className="mt-3 grid gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (comment.trim()) addComment.mutate();
              }}
            >
              <Textarea rows={2} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Add a comment — the assignee and creator are notified" aria-label="Comment" maxLength={2000} />
              <div>
                <Button size="sm" type="submit" loading={addComment.isPending} disabled={!comment.trim()}>
                  Comment
                </Button>
              </div>
            </form>
          ) : null}
        </section>
      </div>
      {writable ? (
        <div className="flex gap-2 border-t p-3">
          <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
            <Pencil /> Edit
          </Button>
          {task.canDelete ? (
            <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setDeleting(true)}>
              <Trash2 /> Delete
            </Button>
          ) : null}
        </div>
      ) : null}
      <TaskFormDialog open={editing} onOpenChange={setEditing} task={task} />
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title="Delete task?"
        description="The task, its prerequisites and comments are removed from the board."
        confirmLabel="Delete"
        destructive
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </div>
  );
}

/** Explains a refused move to DONE (open prerequisites) in plain words. */
export function blockedMessage(err: unknown): string {
  if (err instanceof ApiError && err.status === 422 && Array.isArray(err.details) && err.details.length) {
    const titles = (err.details as { title?: string; message?: string }[]).map((d) => d.title ?? d.message).filter(Boolean);
    if (titles.length) return `${err.message}: ${titles.join(', ')}`;
  }
  return errorMessage(err);
}

