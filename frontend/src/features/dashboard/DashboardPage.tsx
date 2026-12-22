import { CASE_CATEGORY_LABELS, CASE_STATUS_LABELS, HEARING_TYPE_LABELS, TASK_STATUS_LABELS } from '@lexflow/shared';
import { AlertTriangle, Briefcase, CalendarClock, ListChecks, UserRound } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { EmptyState, ErrorState, PageHeader } from '@/components/common';
import { PriorityBadge, TaskStatusBadge } from '@/components/domain';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Skeleton } from '@/components/ui/surfaces';
import { useAuth } from '@/lib/auth';
import { cn, formatDate, formatFullDate, formatTime, formatWeekday, relativeTime } from '@/lib/utils';
import { useDashboard, type CountByKey, type DashboardDto } from './api';
import { NeedsAttention } from '@/features/insights/NeedsAttention';
import { PreparationWidget } from '@/features/preparation/Readiness';

export function DashboardPage() {
  const { user } = useAuth();
  const q = useDashboard();
  const firstName = user?.fullName.split(' ')[0] ?? '';

  return (
    <>
      <PageHeader title={`Good ${greeting()}, ${firstName}`} description={`${formatFullDate(new Date())} · India Standard Time`} />
      {q.isPending ? (
        <DashboardSkeleton />
      ) : q.isError ? (
        <Card>
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        </Card>
      ) : (
        <DashboardBody data={q.data} />
      )}
    </>
  );
}

function greeting() {
  const h = Number(new Intl.DateTimeFormat('en-IN', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Kolkata' }).format(new Date()));
  return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
}

function DashboardBody({ data }: { data: DashboardDto }) {
  const k = data.kpis;
  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {k.activeCases !== null ? <Kpi label="Active matters" value={k.activeCases} icon={<Briefcase />} to="/cases" /> : null}
        {k.hearingsNext7Days !== null ? <Kpi label="Hearings · next 7 days" value={k.hearingsNext7Days} icon={<CalendarClock />} to="/calendar" /> : null}
        {k.myOpenTasks !== null ? (
          <Kpi
            label="My open tasks"
            value={k.myOpenTasks}
            icon={<ListChecks />}
            to="/tasks"
            note={k.myOverdueTasks ? <span className="inline-flex items-center gap-1 text-destructive"><AlertTriangle className="size-3" aria-hidden />{k.myOverdueTasks} overdue</span> : 'None overdue'}
          />
        ) : null}
        {k.activeClients !== null ? <Kpi label="Active clients" value={k.activeClients} icon={<UserRound />} to="/clients" /> : null}
      </div>

      {k.activeCases !== null ? <NeedsAttention /> : null}

      <PreparationWidget />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {data.hearingsByDay ? (
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Hearing load · next 14 days</CardTitle>
              <CardDescription>Scheduled hearings per day on matters you can access</CardDescription>
            </CardHeader>
            <CardContent>
              <HearingLoadChart days={data.hearingsByDay} />
            </CardContent>
          </Card>
        ) : null}
        {data.casesByStatus ? (
          <Card>
            <CardHeader>
              <CardTitle>Matters by status</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-5">
              <BarList items={data.casesByStatus} labels={CASE_STATUS_LABELS} link={(key) => `/cases?status=${key}`} />
              {data.casesByCategory?.length ? (
                <div>
                  <p className="mb-2 text-xs font-medium text-muted-foreground">By practice area</p>
                  <BarList items={data.casesByCategory} labels={CASE_CATEGORY_LABELS} link={(key) => `/cases?category=${key}`} />
                </div>
              ) : null}
            </CardContent>
          </Card>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {data.upcomingHearings ? (
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Upcoming hearings</CardTitle>
              <Button asChild variant="link" size="sm" className="h-auto p-0">
                <Link to="/hearings">View all</Link>
              </Button>
            </CardHeader>
            <CardContent className="px-0">
              {data.upcomingHearings.length === 0 ? (
                <EmptyState title="No hearings scheduled" description="Hearings you schedule on your matters appear here." className="py-8" />
              ) : (
                <ul className="divide-y">
                  {data.upcomingHearings.map((h) => (
                    <li key={h.id}>
                      <Link to={`/hearings/${h.id}`} className="flex gap-3 px-5 py-3 hover:bg-muted/50">
                        <div className="w-14 shrink-0 rounded-md border bg-muted/40 py-1 text-center leading-tight">
                          <div className="text-[11px] text-muted-foreground uppercase">{formatWeekday(h.startAt)}</div>
                          <div className="text-sm font-semibold">{formatDate(h.startAt).split(' ').slice(0, 2).join(' ')}</div>
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">
                            {h.case.caseRef} · {h.case.title}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            {formatTime(h.startAt)} · {HEARING_TYPE_LABELS[h.hearingType]}
                            {h.court ? ` · ${h.court.name}` : ''}
                            {h.assignedLawyerName ? ` · ${h.assignedLawyerName}` : ''}
                          </p>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        ) : null}

        {data.myTasks ? (
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>My tasks</CardTitle>
              <Button asChild variant="link" size="sm" className="h-auto p-0">
                <Link to="/tasks">Open board</Link>
              </Button>
            </CardHeader>
            <CardContent className="px-0">
              {data.myTasks.length === 0 ? (
                <EmptyState title="Nothing assigned to you" description="Tasks assigned to you appear here, soonest due first." className="py-8" />
              ) : (
                <ul className="divide-y">
                  {data.myTasks.map((t) => (
                    <li key={t.id}>
                      <Link to={`/tasks?task=${t.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-muted/50">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{t.title}</p>
                          <p className={cn('text-xs', t.isOverdue ? 'font-medium text-destructive' : 'text-muted-foreground')}>
                            {t.dueDate ? `${t.isOverdue ? 'Overdue · ' : 'Due '}${formatDate(t.dueDate)}` : 'No due date'}
                            {t.case ? ` · ${t.case.caseRef}` : ''}
                          </p>
                        </div>
                        <PriorityBadge priority={t.priority} />
                        <TaskStatusBadge status={t.status} />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {data.recentActivity ? (
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Recent activity</CardTitle>
              <CardDescription>Latest timeline events across your matters</CardDescription>
            </CardHeader>
            <CardContent className="px-0">
              {data.recentActivity.length === 0 ? (
                <EmptyState title="No activity yet" className="py-8" />
              ) : (
                <ol className="divide-y">
                  {data.recentActivity.map((a) => (
                    <li key={a.id} className="flex gap-3 px-5 py-2.5 text-sm">
                      <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary/60" aria-hidden />
                      <div className="min-w-0 flex-1">
                        <p>
                          {a.title}{' '}
                          <Link to={`/cases/${a.case.id}`} className="font-medium text-primary hover:underline">
                            {a.case.caseRef}
                          </Link>
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {a.actor?.fullName ?? 'System'} · <time dateTime={a.occurredAt}>{relativeTime(a.occurredAt)}</time>
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>
        ) : null}
        {data.tasksByStatus ? (
          <Card>
            <CardHeader>
              <CardTitle>Task pipeline</CardTitle>
              <CardDescription>Tasks visible to you</CardDescription>
            </CardHeader>
            <CardContent>
              <BarList items={data.tasksByStatus} labels={TASK_STATUS_LABELS} link={() => '/tasks'} />
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}

function Kpi({ label, value, icon, to, note }: { label: string; value: number; icon: ReactNode; to: string; note?: ReactNode }) {
  return (
    <Link to={to} className="group rounded-xl border bg-card p-4 shadow-xs transition-colors hover:border-primary/40">
      <div className="flex items-center justify-between text-muted-foreground [&_svg]:size-4">
        <span className="text-xs font-medium">{label}</span>
        {icon}
      </div>
      <p className="mt-2 font-serif text-3xl font-semibold tabular-nums">{value.toLocaleString('en-IN')}</p>
      {note ? <p className="mt-1 text-xs text-muted-foreground">{note}</p> : null}
    </Link>
  );
}

/** Single-series magnitude list: one hue, value printed beside each bar (no colour-only encoding). */
function BarList<K extends string>({ items, labels, link }: { items: CountByKey<K>[]; labels: Record<K, string>; link: (key: K) => string }) {
  const max = Math.max(1, ...items.map((i) => i.count));
  if (items.every((i) => i.count === 0)) return <p className="text-sm text-muted-foreground">No data yet.</p>;
  return (
    <ul className="grid gap-2">
      {items.map((i) => (
        <li key={i.key}>
          <Link to={link(i.key)} className="group grid grid-cols-[minmax(0,7.5rem)_1fr_2.5rem] items-center gap-2 text-sm">
            <span className="truncate text-muted-foreground group-hover:text-foreground">{labels[i.key] ?? i.key}</span>
            <span className="h-2 rounded-full bg-muted" aria-hidden>
              <span className="block h-2 rounded-full bg-primary" style={{ width: `${(i.count / max) * 100}%` }} />
            </span>
            <span className="text-right font-medium tabular-nums">{i.count}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function HearingLoadChart({ days }: { days: { date: string; count: number }[] }) {
  const rows = days.map((d) => {
    const at = new Date(`${d.date}T12:00:00+05:30`);
    return { ...d, label: `${formatWeekday(at).slice(0, 2)} ${d.date.slice(8)}`, full: `${formatWeekday(at)}, ${formatDate(at)}` };
  });
  const total = rows.reduce((s, r) => s + r.count, 0);
  return (
    <figure>
      <div className="h-56" role="img" aria-label={`${total} hearings scheduled over the next 14 days`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 4, right: 4, bottom: 0, left: -24 }} barCategoryGap={2}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="label" tickLine={false} axisLine={false} interval={0} tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} />
            <Tooltip
              cursor={{ fill: 'var(--muted)' }}
              content={({ active, payload }) => {
                const row = active ? (payload?.[0]?.payload as (typeof rows)[number] | undefined) : undefined;
                return row ? (
                  <div className="rounded-md border bg-popover px-3 py-2 text-xs shadow-md">
                    <p className="font-medium">{row.full}</p>
                    <p className="text-muted-foreground">
                      {row.count} hearing{row.count === 1 ? '' : 's'}
                    </p>
                  </div>
                ) : null;
              }}
            />
            <Bar dataKey="count" fill="var(--primary)" radius={[4, 4, 0, 0]} maxBarSize={28} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-2 text-xs text-muted-foreground">
        <summary className="cursor-pointer select-none">View as table</summary>
        <table className="mt-2 w-full">
          <tbody>
            {rows.map((r) => (
              <tr key={r.date} className="border-b last:border-0">
                <td className="py-1">{r.full}</td>
                <td className="py-1 text-right tabular-nums">{r.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

function DashboardSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4" aria-busy aria-label="Loading dashboard">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-xl" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Skeleton className="h-72 rounded-xl lg:col-span-2" />
        <Skeleton className="h-72 rounded-xl" />
      </div>
    </div>
  );
}
