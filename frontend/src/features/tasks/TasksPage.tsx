import { DndContext, KeyboardSensor, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent, type KeyboardCoordinateGetter } from '@dnd-kit/core';
import { useMutation } from '@tanstack/react-query';
import { PRIORITY_LABELS, TASK_STATUSES, TASK_STATUS_LABELS, type Priority, type TaskStatus } from '@lexflow/shared';
import { AlertTriangle, Columns3, Link2, List, MessageSquare, Plus } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Can, EmptyState, ErrorState, LoadingRows, PageHeader, Pagination, SearchInput } from '@/components/common';
import { EnumOptions, PriorityBadge, TaskStatusBadge } from '@/components/domain';
import { Button } from '@/components/ui/button';
import { Checkbox, Select } from '@/components/ui/form-controls';
import { Dialog, Tabs, TabsList, TabsTrigger } from '@/components/ui/overlays';
import { Card, Skeleton, Table, TBody, TD, TH, THead, TR } from '@/components/ui/surfaces';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useUrlFilters } from '@/lib/url-state';
import { cn, formatDate } from '@/lib/utils';
import { useTaskBoard, useTasks, type Task, type TaskFilters } from './api';
import { blockedMessage, TaskDetailPanel, TaskFormDialog, useInvalidateTasks } from './TaskDialogs';

const COLUMN_ACCENT: Record<TaskStatus, string> = {
  TODO: 'bg-muted-foreground/40',
  IN_PROGRESS: 'bg-primary',
  IN_REVIEW: 'bg-warning',
  DONE: 'bg-success',
};

/**
 * Keyboard moves jump a whole column per arrow press (the default moves 25px, which never reaches the
 * next column). Right/Down = next status, Left/Up = previous status, independent of the grid layout.
 */
const columnKeyboardCoordinates: KeyboardCoordinateGetter = (event, { context: { droppableRects, collisionRect } }) => {
  const step = event.code === 'ArrowRight' || event.code === 'ArrowDown' ? 1 : event.code === 'ArrowLeft' || event.code === 'ArrowUp' ? -1 : 0;
  if (!step || !collisionRect) return undefined;
  event.preventDefault();
  const cx = collisionRect.left + collisionRect.width / 2;
  const cy = collisionRect.top + collisionRect.height / 2;
  const cols = TASK_STATUSES.map((id) => droppableRects.get(id));
  let current = 0;
  let best = Infinity;
  cols.forEach((r, i) => {
    if (!r) return;
    const d = Math.hypot(r.left + r.width / 2 - cx, r.top + Math.min(r.height, 120) / 2 - cy);
    if (d < best) [best, current] = [d, i];
  });
  const target = cols[current + step];
  if (!target) return undefined;
  return { x: target.left + target.width / 2 - collisionRect.width / 2, y: target.top + 8 };
};

export function TasksPage() {
  const { can } = useAuth();
  const { values, page, set } = useUrlFilters(['view', 'q', 'priority', 'scope', 'overdue', 'task', 'new'] as const);
  const view = values.view === 'list' ? 'list' : 'board';
  const seeAll = can('tasks:read_all');
  const filters: TaskFilters = {
    q: values.q || undefined,
    priority: (values.priority as Priority) || undefined,
    // Without tasks:read_all the server already limits to own/created tasks.
    mine: seeAll ? values.scope !== 'all' || undefined : undefined,
    overdue: values.overdue === '1' || undefined,
  };

  return (
    <>
      <PageHeader
        title="Tasks"
        description="Drafting, filing and hearing preparation. A task cannot be marked done while its prerequisites are still open."
        actions={
          <Can permission="tasks:write">
            <Button onClick={() => set({ new: '1' })}>
              <Plus /> New task
            </Button>
          </Can>
        }
      />
      <Card className="mb-4">
        <div className="flex flex-col gap-3 p-3 lg:flex-row lg:items-center">
          <Tabs value={view} onValueChange={(v) => set({ view: v === 'list' ? 'list' : null })}>
            <TabsList>
              <TabsTrigger value="board">
                <Columns3 className="size-4" /> Board
              </TabsTrigger>
              <TabsTrigger value="list">
                <List className="size-4" /> List
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <SearchInput value={values.q} onChange={(v) => set({ q: v })} placeholder="Search tasks" className="lg:max-w-xs lg:flex-1" />
          <Select aria-label="Priority" value={values.priority} onChange={(e) => set({ priority: e.target.value })} className="sm:w-40">
            <EnumOptions labels={PRIORITY_LABELS} placeholder="Any priority" />
          </Select>
          {seeAll ? (
            <Select aria-label="Whose tasks" value={values.scope || 'mine'} onChange={(e) => set({ scope: e.target.value === 'mine' ? null : e.target.value })} className="sm:w-44">
              <option value="mine">Assigned to me</option>
              <option value="all">Whole firm</option>
            </Select>
          ) : null}
          <label className="flex items-center gap-2 text-sm whitespace-nowrap">
            <Checkbox checked={values.overdue === '1'} onChange={(e) => set({ overdue: e.target.checked ? '1' : null })} />
            Overdue only
          </label>
        </div>
      </Card>

      {view === 'board' ? <Board filters={filters} onOpen={(id) => set({ task: id })} /> : <TaskList filters={filters} page={page} onPage={(p) => set({ page: p })} onOpen={(id) => set({ task: id })} />}

      <Dialog open={!!values.task} onOpenChange={(o) => !o && set({ task: null })}>
        {values.task ? <TaskDetailPanel taskId={values.task} onClose={() => set({ task: null })} /> : null}
      </Dialog>
      <TaskFormDialog open={values.new === '1'} onOpenChange={(o) => !o && set({ new: null })} onSaved={(t) => set({ new: null, task: t.id })} />
    </>
  );
}

// ============================================================================ Board

function Board({ filters, onOpen }: { filters: TaskFilters; onOpen: (id: string) => void }) {
  const { can } = useAuth();
  const q = useTaskBoard(filters);
  const invalidate = useInvalidateTasks();
  /** Optimistic column for cards being moved, cleared once the server answers. */
  const [moving, setMoving] = useState<Record<string, TaskStatus>>({});
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: columnKeyboardCoordinates }));
  const move = useMutation({
    mutationFn: (v: { task: Task; status: TaskStatus }) => api.post<Task>(`/tasks/${v.task.id}/move`, { status: v.status }),
    onMutate: (v) => setMoving((m) => ({ ...m, [v.task.id]: v.status })),
    onSuccess: (_d, v) => {
      if (v.status === 'DONE') toast.success(`Done: ${v.task.title}`);
    },
    onError: (err) => toast.error(blockedMessage(err)),
    onSettled: (_d, _e, v) => {
      invalidate();
      setMoving(({ [v.task.id]: _gone, ...rest }) => rest);
    },
  });

  if (q.isPending) {
    return (
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {TASK_STATUSES.map((s) => (
          <Skeleton key={s} className="h-64" />
        ))}
      </div>
    );
  }
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;

  const columns = Object.fromEntries(TASK_STATUSES.map((s) => [s, [] as Task[]])) as Record<TaskStatus, Task[]>;
  for (const s of TASK_STATUSES) for (const t of q.data[s] ?? []) columns[moving[t.id] ?? s].push(t);
  const writable = can('tasks:write');

  const onDragEnd = (e: DragEndEvent) => {
    const task = e.active.data.current?.task as Task | undefined;
    const to = e.over?.id as TaskStatus | undefined;
    if (!task || !to || to === (moving[task.id] ?? task.status)) return;
    move.mutate({ task, status: to });
  };

  return (
    <DndContext
      sensors={sensors}
      onDragEnd={onDragEnd}
      accessibility={{
        announcements: {
          onDragStart: ({ active }) => `Picked up ${(active.data.current?.task as Task | undefined)?.title ?? 'task'}.`,
          onDragOver: ({ over }) => (over ? `Over ${TASK_STATUS_LABELS[over.id as TaskStatus]}.` : 'Not over a column.'),
          onDragEnd: ({ over }) => (over ? `Dropped in ${TASK_STATUS_LABELS[over.id as TaskStatus]}.` : 'Dropped outside a column; nothing changed.'),
          onDragCancel: () => 'Move cancelled.',
        },
      }}
    >
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {TASK_STATUSES.map((s) => (
          <Column key={s} status={s} tasks={columns[s]} writable={writable} onOpen={onOpen} />
        ))}
      </div>
    </DndContext>
  );
}

function Column({ status, tasks, writable, onOpen }: { status: TaskStatus; tasks: Task[]; writable: boolean; onOpen: (id: string) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  return (
    <section aria-label={`${TASK_STATUS_LABELS[status]}, ${tasks.length} task${tasks.length === 1 ? '' : 's'}`} className={cn('flex min-h-48 flex-col rounded-xl border bg-muted/30 transition-colors', isOver && 'border-primary bg-primary/5')}>
      <header className="flex items-center gap-2 px-3 py-2.5">
        <span aria-hidden className={cn('size-2 rounded-full', COLUMN_ACCENT[status])} />
        <h2 className="text-sm font-semibold">{TASK_STATUS_LABELS[status]}</h2>
        <span className="ml-auto rounded-full bg-background px-2 text-xs text-muted-foreground tabular-nums">{tasks.length}</span>
      </header>
      <div ref={setNodeRef} className="flex flex-1 flex-col gap-2 px-2 pb-2">
        {tasks.length === 0 ? <p className="rounded-lg border border-dashed px-3 py-6 text-center text-xs text-muted-foreground">{writable ? 'Drop a task here' : 'Nothing here'}</p> : null}
        {tasks.map((t) => (
          <TaskCard key={t.id} task={t} draggable={writable} onOpen={onOpen} />
        ))}
      </div>
    </section>
  );
}

function TaskCard({ task, draggable, onOpen }: { task: Task; draggable: boolean; onOpen: (id: string) => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: task.id, data: { task }, disabled: !draggable });
  const style = transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined;
  return (
    <article
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      aria-roledescription={draggable ? 'draggable task' : undefined}
      aria-label={`${task.title}. Press Enter to open${draggable ? ', or Space to pick up and move with the arrow keys' : ''}.`}
      onClick={() => onOpen(task.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onOpen(task.id);
        else listeners?.onKeyDown?.(e);
      }}
      className={cn(
        'cursor-pointer rounded-lg border bg-card p-3 shadow-xs transition-shadow hover:shadow-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
        isDragging && 'z-10 cursor-grabbing opacity-80 shadow-lg',
        task.isOverdue && 'border-l-4 border-l-destructive',
      )}
    >
      <p className={cn('text-sm font-medium', task.status === 'DONE' && 'text-muted-foreground line-through')}>{task.title}</p>
      {task.case ? <p className="mt-0.5 truncate text-xs text-muted-foreground">{task.case.caseRef}</p> : null}
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        <PriorityBadge priority={task.priority} />
        {task.dueDate ? (
          <span className={cn('inline-flex items-center gap-1', task.isOverdue && 'font-medium text-destructive')}>
            {task.isOverdue ? <AlertTriangle className="size-3" /> : null}
            {formatDate(task.dueDate)}
          </span>
        ) : null}
        {task.openDependencyCount > 0 ? (
          <span className="inline-flex items-center gap-0.5" title={`${task.openDependencyCount} open prerequisite(s)`}>
            <Link2 className="size-3" /> {task.openDependencyCount}
          </span>
        ) : null}
        {task.commentCount > 0 ? (
          <span className="inline-flex items-center gap-0.5" title={`${task.commentCount} comment(s)`}>
            <MessageSquare className="size-3" /> {task.commentCount}
          </span>
        ) : null}
        <span className="ml-auto truncate">{task.assignee?.fullName ?? 'Unassigned'}</span>
      </div>
    </article>
  );
}

// ============================================================================ List

function TaskList({ filters, page, onPage, onOpen }: { filters: TaskFilters; page: number; onPage: (p: number) => void; onOpen: (id: string) => void }) {
  const q = useTasks({ ...filters, page, limit: 25, sortBy: 'dueDate', sortOrder: 'asc' });
  return (
    <Card>
      {q.isPending ? (
        <LoadingRows rows={8} />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : q.data.data.length === 0 ? (
        <EmptyState title="No tasks match" description="Clear a filter, or create a task from a matter." />
      ) : (
        <>
          <Table>
            <THead>
              <TR>
                <TH>Task</TH>
                <TH className="hidden md:table-cell">Matter</TH>
                <TH className="hidden sm:table-cell">Due</TH>
                <TH className="hidden lg:table-cell">Assignee</TH>
                <TH>Status</TH>
              </TR>
            </THead>
            <TBody>
              {q.data.data.map((t) => (
                <TR key={t.id} className="cursor-pointer" onClick={() => onOpen(t.id)}>
                  <TD className="max-w-[20rem]">
                    <button type="button" className="text-left font-medium hover:underline" onClick={(e) => (e.stopPropagation(), onOpen(t.id))}>
                      {t.title}
                    </button>
                    <div className="mt-0.5">
                      <PriorityBadge priority={t.priority} />
                    </div>
                  </TD>
                  <TD className="hidden md:table-cell text-sm">{t.case?.caseRef ?? '—'}</TD>
                  <TD className={cn('hidden sm:table-cell text-sm whitespace-nowrap', t.isOverdue && 'font-medium text-destructive')}>{t.dueDate ? formatDate(t.dueDate) : '—'}</TD>
                  <TD className="hidden lg:table-cell text-sm">{t.assignee?.fullName ?? 'Unassigned'}</TD>
                  <TD>
                    <TaskStatusBadge status={t.status} />
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
          <Pagination meta={q.data.meta} onPage={onPage} />
        </>
      )}
    </Card>
  );
}
