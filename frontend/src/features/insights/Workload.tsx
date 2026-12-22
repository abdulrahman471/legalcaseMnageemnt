import { useQuery } from '@tanstack/react-query';
import { WORKLOAD_BAND_LABELS, type WorkloadBand } from '@lexflow/shared';
import { useState } from 'react';
import { Link } from 'react-router';
import { EmptyState, ErrorState, LoadingRows } from '@/components/common';
import { Select } from '@/components/ui/form-controls';
import { Badge, Table, TBody, TD, TH, THead, TR } from '@/components/ui/surfaces';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';

/** Mirrors backend `modules/insights/insights.types.ts` (WorkloadDto). */
export interface AdvocateWorkload {
  lawyerId: string;
  userId: string;
  fullName: string;
  designation: string | null;
  maxActiveCases: number | null;
  activeMatters: number;
  leadMatters: number;
  assistingMatters: number;
  hearings: number;
  busyDays: number;
  openTasks: number | null;
  overdueTasks: number | null;
  openObligations: number;
  band: WorkloadBand;
  reasons: string[];
}
export interface Workload {
  days: number;
  from: string;
  to: string;
  generatedAt: string;
  scope: 'FIRM' | 'ASSIGNED_MATTERS';
  advocates: AdvocateWorkload[];
  totals: {
    activeMatters: number;
    hearings: number;
    busyDays: number;
    openTasks: number | null;
    overdueTasks: number | null;
    openObligations: number;
    unassignedHearings: number;
    bands: Record<WorkloadBand, number>;
  };
  rules: Record<string, number>;
}

export function useWorkload(days: number) {
  return useQuery({
    queryKey: ['insights', 'workload', days],
    queryFn: ({ signal }) => api.get<Workload>('/insights/workload', { days }, signal),
    staleTime: 60_000,
  });
}

const TONE: Record<WorkloadBand, 'neutral' | 'success' | 'warning' | 'danger'> = {
  LIGHT: 'neutral',
  BALANCED: 'success',
  HEAVY: 'warning',
  OVERLOADED: 'danger',
};
const BAR: Record<WorkloadBand, string> = {
  LIGHT: 'bg-muted-foreground/40',
  BALANCED: 'bg-success',
  HEAVY: 'bg-warning',
  OVERLOADED: 'bg-destructive',
};

/** A labelled bar: the number is always written next to it, so the bar is only a visual aid. */
function Bar({ value, max, band, label }: { value: number; max: number; band: WorkloadBand; label: string }) {
  const pct = max ? Math.round((value / max) * 100) : 0;
  return (
    <div className="flex items-center gap-2">
      <span className="w-6 text-right tabular-nums">{value}</span>
      <div className="h-2 w-24 rounded-full bg-muted" role="img" aria-label={`${label}: ${value}`}>
        <div className={cn('h-2 rounded-full', BAR[band])} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** Workload view of the Team page: one row per advocate, heaviest first, with the reasons for each band. */
export function WorkloadView() {
  const [days, setDays] = useState(14);
  const q = useWorkload(days);
  return (
    <div className="grid gap-3 p-3">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm">
          Hearings in the next
          <Select
            aria-label="Window"
            value={String(days)}
            onChange={(e) => setDays(Number(e.target.value))}
            className="w-28"
          >
            {[7, 14, 30, 60].map((d) => (
              <option key={d} value={d}>
                {d} days
              </option>
            ))}
          </Select>
        </label>
        {q.data ? (
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {q.data.totals.activeMatters} active matters · {q.data.totals.hearings} hearings
            {q.data.totals.unassignedHearings
              ? ` (${q.data.totals.unassignedHearings} without an advocate)`
              : ''}
            {q.data.totals.overdueTasks !== null ? ` · ${q.data.totals.overdueTasks} overdue tasks` : ''} ·{' '}
            {q.data.totals.openObligations} open duties
          </p>
        ) : null}
      </div>
      {q.isPending ? (
        <LoadingRows rows={5} />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : q.data.advocates.length === 0 ? (
        <EmptyState
          title="No active advocates"
          description="Workload appears once members have advocate profiles."
        />
      ) : (
        <>
          {q.data.scope === 'ASSIGNED_MATTERS' ? (
            <p className="rounded-md border bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
              Counts cover only the matters you are assigned to.
            </p>
          ) : null}
          <WorkloadTable w={q.data} />
          <p className="text-xs text-muted-foreground">
            Bands by fixed rules: heavy from {q.data.rules.heavyActiveMatters} active matters,{' '}
            {q.data.rules.heavyHearingsPerWeek} hearings a week, a day with {q.data.rules.busyDayHearings}+
            hearings or {q.data.rules.heavyOverdueTasks} overdue tasks; overloaded from{' '}
            {q.data.rules.overloadedActiveMatters} matters, {q.data.rules.overloadedHearingsPerWeek} hearings
            a week or {q.data.rules.overloadedBusyDays} crowded days. Above an advocate&apos;s stated capacity
            counts too.
          </p>
        </>
      )}
    </div>
  );
}

function WorkloadTable({ w }: { w: Workload }) {
  const maxMatters = Math.max(1, ...w.advocates.map((a) => a.activeMatters));
  const maxHearings = Math.max(1, ...w.advocates.map((a) => a.hearings));
  return (
    <Table>
      <caption className="sr-only">Workload per advocate over the next {w.days} days</caption>
      <THead>
        <TR>
          <TH scope="col">Advocate</TH>
          <TH scope="col">Load</TH>
          <TH scope="col">Active matters</TH>
          <TH scope="col" className="hidden sm:table-cell">
            Hearings ({w.days} days)
          </TH>
          <TH scope="col" className="hidden md:table-cell">
            Days with {w.rules.busyDayHearings}+ hearings
          </TH>
          <TH scope="col" className="hidden md:table-cell">
            Tasks (overdue)
          </TH>
          <TH scope="col" className="hidden lg:table-cell">
            Open duties
          </TH>
        </TR>
      </THead>
      <TBody>
        {w.advocates.map((a) => (
          <TR key={a.lawyerId}>
            <TD>
              <Link to={`/team/${a.lawyerId}`} className="font-medium hover:underline">
                {a.fullName}
              </Link>
              <div className="text-xs text-muted-foreground">{a.designation ?? 'Advocate'}</div>
            </TD>
            <TD>
              <Badge tone={TONE[a.band]}>{WORKLOAD_BAND_LABELS[a.band]}</Badge>
              <ul className="mt-1 text-xs text-muted-foreground">
                {a.reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </TD>
            <TD>
              <Bar value={a.activeMatters} max={maxMatters} band={a.band} label="Active matters" />
              <div className="text-xs text-muted-foreground">
                {a.leadMatters} lead · {a.assistingMatters} assisting
                {a.maxActiveCases ? ` · capacity ${a.maxActiveCases}` : ''}
              </div>
            </TD>
            <TD className="hidden sm:table-cell">
              <Bar value={a.hearings} max={maxHearings} band={a.band} label="Hearings" />
            </TD>
            <TD className="hidden md:table-cell tabular-nums">{a.busyDays}</TD>
            <TD className="hidden md:table-cell tabular-nums">
              {a.openTasks === null ? '—' : `${a.openTasks} (${a.overdueTasks ?? 0})`}
            </TD>
            <TD className="hidden lg:table-cell tabular-nums">{a.openObligations}</TD>
          </TR>
        ))}
      </TBody>
    </Table>
  );
}
