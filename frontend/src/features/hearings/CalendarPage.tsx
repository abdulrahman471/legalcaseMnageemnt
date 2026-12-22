import { HEARING_TYPE_LABELS } from '@lexflow/shared';
import { CalendarPlus, ChevronDown, ChevronLeft, ChevronRight, Download, List, Printer } from 'lucide-react';
import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router';
import { Can, EmptyState, ErrorState, PageHeader } from '@/components/common';
import { HearingStatusBadge } from '@/components/domain';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/form-controls';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/overlays';
import { downloadFile, errorMessage } from '@/lib/api';
import { toast } from 'sonner';
import { Card, CardContent, CardHeader, CardTitle, Skeleton } from '@/components/ui/surfaces';
import { useAuth } from '@/lib/auth';
import { useUrlFilters } from '@/lib/url-state';
import { cn, formatTime, fromDateInput, istDay } from '@/lib/utils';
import { hallLabel, useHearingCalendar, type Hearing } from './api';
import { ScheduleHearingDialog } from './HearingDialogs';

// Pure calendar arithmetic on YYYY-MM-DD strings (no time zone involved).
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const parse = (s: string) => new Date(`${s}T00:00:00Z`);
const addDays = (s: string, n: number) => {
  const d = parse(s);
  d.setUTCDate(d.getUTCDate() + n);
  return ymd(d);
};
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const monthTitle = (m: string) =>
  new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    parse(`${m}-01`),
  );
const dayTitle = (d: string) =>
  new Intl.DateTimeFormat('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(parse(d));

function shiftMonth(m: string, n: number): string {
  const [y, mo] = m.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, mo - 1 + n, 1));
  return ymd(d).slice(0, 7);
}

/** Monday-start 6-week grid covering the month. */
function monthGrid(m: string): string[] {
  const first = `${m}-01`;
  const dow = (parse(first).getUTCDay() + 6) % 7; // 0 = Monday
  const start = addDays(first, -dow);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

export function CalendarPage() {
  const { access } = useAuth();
  const navigate = useNavigate();
  const today = istDay(new Date());
  const { values, set } = useUrlFilters(['m', 'd', 'mine', 'new'] as const);
  const month = MONTH_RE.test(values.m) ? values.m : today.slice(0, 7);
  const selected =
    DAY_RE.test(values.d) && values.d.startsWith(month)
      ? values.d
      : month === today.slice(0, 7)
        ? today
        : `${month}-01`;
  const grid = monthGrid(month);

  const q = useHearingCalendar({
    from: fromDateInput(grid[0]!)!,
    to: fromDateInput(addDays(grid.at(-1)!, 1))!,
    mine: values.mine === '1' || undefined,
  });

  /** Calendar apps sync to third-party clouds, so the default file names matters by reference only. */
  const exportMonth = (detail: 'minimal' | 'full') => {
    const params = new URLSearchParams({
      from: fromDateInput(`${month}-01`)!,
      to: fromDateInput(`${shiftMonth(month, 1)}-01`)!,
      detail,
      ...(values.mine === '1' ? { mine: 'true' } : {}),
    });
    downloadFile(`/hearings/calendar.ics?${params.toString()}`, `lexflow-hearings-${month}.ics`).then(
      () =>
        toast.success('Calendar file downloaded', {
          description: 'Import it into Google Calendar, Outlook or your phone. It does not update itself.',
        }),
      (err: unknown) => toast.error(errorMessage(err, 'Export failed')),
    );
  };

  const byDay = useMemo(() => {
    const map = new Map<string, Hearing[]>();
    for (const h of q.data ?? []) {
      const k = istDay(h.startAt);
      map.set(k, [...(map.get(k) ?? []), h]);
    }
    for (const list of map.values()) list.sort((a, b) => a.startAt.localeCompare(b.startAt));
    return map;
  }, [q.data]);
  const dayItems = byDay.get(selected) ?? [];
  const monthCount = (q.data ?? []).filter(
    (h) => istDay(h.startAt).startsWith(month) && h.status !== 'CANCELLED',
  ).length;

  return (
    <>
      <PageHeader
        title="Calendar"
        description="Court diary in Indian Standard Time. Cancelled listings are hidden."
        actions={
          <>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline">
                  <Download /> Export <ChevronDown />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem onSelect={() => exportMonth('minimal')}>
                  This month (.ics) — case numbers only
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => exportMonth('full')}>
                  This month (.ics) — with party names
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button variant="outline" asChild>
              <Link to="/hearings">
                <List /> List view
              </Link>
            </Button>
            <Can permission="hearings:write">
              <Button onClick={() => set({ new: '1' })}>
                <CalendarPlus /> Schedule hearing
              </Button>
            </Can>
          </>
        }
      />
      <div className="grid gap-4 xl:grid-cols-[1fr_22rem]">
        <Card>
          <div className="flex flex-wrap items-center gap-2 border-b p-3">
            <Button
              variant="outline"
              size="icon-sm"
              aria-label="Previous month"
              onClick={() => set({ m: shiftMonth(month, -1), d: null })}
            >
              <ChevronLeft />
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              aria-label="Next month"
              onClick={() => set({ m: shiftMonth(month, 1), d: null })}
            >
              <ChevronRight />
            </Button>
            <h2 className="min-w-40 font-serif text-lg font-semibold" aria-live="polite">
              {monthTitle(month)}
            </h2>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => set({ m: null, d: null })}
              disabled={month === today.slice(0, 7) && selected === today}
            >
              Today
            </Button>
            <span className="text-sm text-muted-foreground">
              {q.isFetching ? 'Loading…' : `${monthCount} listing${monthCount === 1 ? '' : 's'}`}
            </span>
            {access?.lawyerProfileId ? (
              <label className="ml-auto flex items-center gap-2 text-sm">
                <Checkbox
                  checked={values.mine === '1'}
                  onChange={(e) => set({ mine: e.target.checked ? '1' : null })}
                />
                Only my diary
              </label>
            ) : null}
          </div>
          {q.isError ? (
            <ErrorState error={q.error} onRetry={() => void q.refetch()} />
          ) : (
            <div role="grid" aria-label={`Hearings in ${monthTitle(month)}`} className="p-2">
              <div
                role="row"
                className="grid grid-cols-7 text-center text-xs font-medium text-muted-foreground"
              >
                {WEEKDAYS.map((w) => (
                  <div role="columnheader" key={w} className="py-1.5">
                    {w}
                  </div>
                ))}
              </div>
              {Array.from({ length: 6 }, (_, row) => (
                <div role="row" key={row} className="grid grid-cols-7 gap-1">
                  {grid.slice(row * 7, row * 7 + 7).map((day) => {
                    const items = (byDay.get(day) ?? []).filter((h) => h.status !== 'CANCELLED');
                    const inMonth = day.startsWith(month);
                    const isSel = day === selected;
                    return (
                      <button
                        role="gridcell"
                        aria-selected={isSel}
                        aria-label={`${dayTitle(day)}: ${items.length} hearing${items.length === 1 ? '' : 's'}`}
                        key={day}
                        type="button"
                        onClick={() =>
                          set({
                            m: inMonth ? (month === today.slice(0, 7) ? null : month) : day.slice(0, 7),
                            d: day,
                          })
                        }
                        className={cn(
                          'flex min-h-14 min-w-0 flex-col items-stretch gap-0.5 rounded-md border border-border/60 p-1 text-left transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:min-h-24',
                          !inMonth && 'border-transparent text-muted-foreground/60',
                          inMonth && /^(Sat|Sun)/.test(dayTitle(day)) && 'bg-muted/30',
                          isSel && 'border-primary bg-primary/5',
                        )}
                      >
                        <span
                          className={cn(
                            'inline-flex size-6 items-center justify-center self-end rounded-full text-xs tabular-nums',
                            day === today && 'bg-primary font-semibold text-primary-foreground',
                          )}
                        >
                          {Number(day.slice(8))}
                        </span>
                        {q.isPending ? (
                          inMonth && row % 2 === 0 ? (
                            <Skeleton className="h-3" />
                          ) : null
                        ) : (
                          <>
                            <span className="hidden w-full min-w-0 flex-col gap-0.5 sm:flex">
                              {items.slice(0, 3).map((h) => (
                                <span
                                  key={h.id}
                                  title={`${formatTime(h.startAt)} · ${h.case.caseRef} — ${h.case.title}${h.court ? ` · ${h.court.shortName ?? h.court.name}` : ''}`}
                                  className={cn(
                                    'block w-full truncate rounded border-l-2 px-1 text-[11px] leading-5',
                                    h.status === 'SCHEDULED'
                                      ? 'border-primary bg-primary/10'
                                      : 'border-muted-foreground/40 bg-muted text-muted-foreground',
                                  )}
                                >
                                  <span className="font-semibold tabular-nums">
                                    {formatTime(h.startAt).replace(/\s?(am|pm)$/i, (m) =>
                                      m.trim()[0]!.toLowerCase(),
                                    )}
                                  </span>{' '}
                                  {h.case.title}
                                </span>
                              ))}
                              {items.length > 3 ? (
                                <span className="px-1 text-[11px] text-muted-foreground">
                                  +{items.length - 3} more
                                </span>
                              ) : null}
                            </span>
                            {items.length > 0 ? (
                              <span className="flex justify-center sm:hidden">
                                <span className="rounded-full bg-primary px-1.5 text-[10px] font-medium text-primary-foreground">
                                  {items.length}
                                </span>
                              </span>
                            ) : null}
                          </>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="self-start">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle>{dayTitle(selected)}</CardTitle>
            <Button variant="ghost" size="sm" asChild>
              <Link to={`/hearings/board?d=${selected}`}>
                <Printer /> Day board
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="px-0">
            {q.isPending ? (
              <div className="flex flex-col gap-2 px-5">
                <Skeleton className="h-12" />
                <Skeleton className="h-12" />
              </div>
            ) : dayItems.length === 0 ? (
              <EmptyState
                title="No listings"
                description="Nothing in the diary for this day."
                className="py-6"
              />
            ) : (
              <ul className="divide-y border-t">
                {dayItems.map((h) => (
                  <li key={h.id}>
                    <Link
                      to={`/hearings/${h.id}`}
                      className={cn(
                        'flex gap-3 px-5 py-3 hover:bg-muted/50',
                        h.status === 'CANCELLED' && 'opacity-60',
                      )}
                    >
                      <span className="w-14 shrink-0 pt-0.5 text-sm font-medium tabular-nums">
                        {formatTime(h.startAt)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium">{h.case.caseRef}</span>
                        <span className="block truncate text-sm">{h.case.title}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {HEARING_TYPE_LABELS[h.hearingType]}
                          {h.court ? ` · ${h.court.shortName ?? h.court.name}` : ''}
                          {h.courtroom ? ` · ${hallLabel(h.courtroom.roomNumber)}` : ''}
                          {h.assignedLawyer ? ` · ${h.assignedLawyer.fullName}` : ''}
                        </span>
                        <span className="mt-1 block">
                          <HearingStatusBadge status={h.status} />
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
      <ScheduleHearingDialog
        open={values.new === '1'}
        onOpenChange={(o) => !o && set({ new: null })}
        onSaved={(h) => navigate(`/hearings/${h.id}`)}
      />
    </>
  );
}
