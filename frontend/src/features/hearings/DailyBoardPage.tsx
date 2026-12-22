import { HEARING_TYPE_LABELS } from '@lexflow/shared';
import { CalendarDays, ChevronLeft, ChevronRight, List, Printer } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { EmptyState, ErrorState, LoadingRows, PageHeader } from '@/components/common';
import { HearingStatusBadge } from '@/components/domain';
import { EntityPicker } from '@/components/EntityPicker';
import { Button } from '@/components/ui/button';
import { Checkbox, Input } from '@/components/ui/form-controls';
import { Card } from '@/components/ui/surfaces';
import { useCourtPickerOptions } from '@/features/courts/api';
import { ReadinessChip } from '@/features/preparation/Readiness';
import { useReadinessList, type HearingReadiness } from '@/features/preparation/api';
import { useLawyerPickerOptions } from '@/features/team/api';
import { useUrlFilters } from '@/lib/url-state';
import { formatDateTime, formatTime, fromDateInput, istDay } from '@/lib/utils';
import { hallLabel, useHearingCalendar, type Hearing } from './api';

// Pure calendar arithmetic on YYYY-MM-DD strings; the day itself is an IST day (see fromDateInput).
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const addDays = (s: string, n: number) => {
  const d = new Date(`${s}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const dayTitle = (d: string) =>
  new Intl.DateTimeFormat('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${d}T00:00:00Z`));

/** Cause-list item numbers are free text ("12", "12A", "S-3"): numeric part first, then the rest. */
function compareItems(a: Hearing, b: Hearing): number {
  const na = parseInt(a.causeListItemNo ?? '', 10);
  const nb = parseInt(b.causeListItemNo ?? '', 10);
  const ha = Number.isFinite(na);
  const hb = Number.isFinite(nb);
  if (ha && hb && na !== nb) return na - nb;
  if (ha !== hb) return ha ? -1 : 1;
  const byItem = (a.causeListItemNo ?? '').localeCompare(b.causeListItemNo ?? '', 'en-IN', { numeric: true });
  return byItem || a.startAt.localeCompare(b.startAt);
}

interface Hall {
  key: string;
  label: string;
  hearings: Hearing[];
}
interface CourtGroup {
  key: string;
  name: string;
  halls: Hall[];
  count: number;
}

/** Court → bench / court hall, the way a cause list is read in the corridor. */
function groupBoard(hearings: Hearing[]): CourtGroup[] {
  const courts = new Map<string, { name: string; halls: Map<string, Hall> }>();
  for (const h of hearings) {
    const courtKey = h.court?.id ?? 'none';
    const court = courts.get(courtKey) ?? {
      name: h.court?.name ?? 'Court not recorded',
      halls: new Map<string, Hall>(),
    };
    courts.set(courtKey, court);
    const hallKey = `${h.courtLocation?.id ?? '-'}|${h.courtroom?.id ?? '-'}`;
    const label =
      [h.courtLocation?.benchName, h.courtroom ? hallLabel(h.courtroom.roomNumber) : null]
        .filter(Boolean)
        .join(' · ') || 'Hall not recorded';
    const hall = court.halls.get(hallKey) ?? { key: hallKey, label, hearings: [] };
    court.halls.set(hallKey, hall);
    hall.hearings.push(h);
  }
  return [...courts.entries()]
    .map(([key, c]) => {
      const halls = [...c.halls.values()]
        .map((hall) => ({ ...hall, hearings: [...hall.hearings].sort(compareItems) }))
        .sort((a, b) => a.label.localeCompare(b.label, 'en-IN', { numeric: true }));
      return { key, name: c.name, halls, count: halls.reduce((n, hall) => n + hall.hearings.length, 0) };
    })
    .sort((a, b) => (a.key === 'none' ? 1 : b.key === 'none' ? -1 : a.name.localeCompare(b.name, 'en-IN')));
}

/**
 * Daily cause-list board: every hearing of the firm (or of one advocate / court) on one IST day,
 * grouped by court and court hall and ordered by cause-list item number — readable on a phone in
 * the court corridor and printable for the notice board. Built only on the firm's own hearing
 * records; it is not the court's official cause list.
 */
export function DailyBoardPage() {
  const { values, set } = useUrlFilters([
    'd',
    'lawyer',
    'lawyerName',
    'court',
    'courtName',
    'cancelled',
  ] as const);
  const [today] = useState(() => istDay(new Date()));
  const day = DAY_RE.test(values.d) ? values.d : today;
  const q = useHearingCalendar({
    from: fromDateInput(day)!,
    to: fromDateInput(addDays(day, 1))!,
    lawyerId: values.lawyer || undefined,
    courtId: values.court || undefined,
    includeCancelled: values.cancelled === '1' || undefined,
  });
  const hearings = useMemo(() => q.data ?? [], [q.data]);
  // Preparation scores cover scheduled hearings from now up to 30 days ahead: one request for the board's day.
  const ahead = Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  const prep = useReadinessList({ days: Math.max(1, ahead) }, ahead >= 0 && ahead <= 30);
  const readiness = useMemo(() => new Map((prep.data?.data ?? []).map((r) => [r.hearing.id, r])), [prep.data]);
  const groups = useMemo(() => groupBoard(hearings), [hearings]);
  const advocates = useMemo(
    () => new Set(hearings.map((h) => h.assignedLawyer?.id).filter(Boolean)).size,
    [hearings],
  );
  const unassigned = hearings.filter((h) => !h.assignedLawyer).length;
  const filtered = !!(values.lawyer || values.court);
  const goTo = (d: string) => set({ d: d === today ? null : d });

  return (
    <div className="print:text-[11pt]">
      <PageHeader
        title="Daily board"
        description={
          <>
            <span className="font-medium text-foreground">{dayTitle(day)}</span>
            {day === today ? ' · Today' : null}
            <span className="print:hidden">
              {' '}
              · The firm&rsquo;s own hearings grouped by court and hall. Always check the court&rsquo;s
              official cause list.
            </span>
          </>
        }
        actions={
          <div className="flex flex-wrap gap-2 print:hidden">
            <Button variant="outline" asChild>
              <Link to="/hearings">
                <List /> List
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to={`/calendar?m=${day.slice(0, 7)}`}>
                <CalendarDays /> Calendar
              </Link>
            </Button>
            <Button
              onClick={() => window.print()}
              disabled={q.isLoading || hearings.length === 0}
              title={hearings.length === 0 ? 'Nothing to print for this day' : undefined}
            >
              <Printer /> Print
            </Button>
          </div>
        }
      />

      <Card className="mb-4 print:hidden">
        <div className="flex flex-col gap-3 p-3 lg:flex-row lg:flex-wrap lg:items-center">
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon"
              aria-label="Previous day"
              onClick={() => goTo(addDays(day, -1))}
            >
              <ChevronLeft />
            </Button>
            <Input
              type="date"
              aria-label="Board date"
              className="w-40"
              value={day}
              onChange={(e) => {
                if (DAY_RE.test(e.target.value)) goTo(e.target.value);
              }}
            />
            <Button variant="outline" size="icon" aria-label="Next day" onClick={() => goTo(addDays(day, 1))}>
              <ChevronRight />
            </Button>
            <Button variant="ghost" onClick={() => goTo(today)} disabled={day === today}>
              Today
            </Button>
          </div>
          <div className="lg:w-52">
            <EntityPicker
              id="board-advocate"
              value={values.lawyer}
              selectedLabel={values.lawyerName || undefined}
              useOptions={useLawyerPickerOptions}
              placeholder="All advocates"
              clearable
              onChange={(o) => set({ lawyer: o?.id ?? null, lawyerName: o?.label ?? null })}
            />
          </div>
          <div className="lg:w-56">
            <EntityPicker
              id="board-court"
              value={values.court}
              selectedLabel={values.courtName || undefined}
              useOptions={useCourtPickerOptions}
              placeholder="All courts"
              clearable
              onChange={(o) => set({ court: o?.id ?? null, courtName: o?.label ?? null })}
            />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={values.cancelled === '1'}
              onChange={(e) => set({ cancelled: e.target.checked ? '1' : null })}
            />
            Show cancelled
          </label>
        </div>
      </Card>

      {q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : q.isLoading ? (
        <LoadingRows rows={6} />
      ) : hearings.length === 0 ? (
        <Card>
          <EmptyState
            icon={<CalendarDays />}
            title={filtered ? 'No hearings match these filters on this day' : 'No hearings on this day'}
            description={
              filtered
                ? 'Clear the advocate or court filter to see the whole firm.'
                : 'Pick another date, or schedule a hearing from a case.'
            }
          />
        </Card>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground" aria-live="polite">
            <strong className="text-foreground">{hearings.length}</strong> hearing
            {hearings.length === 1 ? '' : 's'} across{' '}
            <strong className="text-foreground">{groups.length}</strong> court{groups.length === 1 ? '' : 's'}
            {advocates ? (
              <>
                {' '}
                · <strong className="text-foreground">{advocates}</strong> advocate
                {advocates === 1 ? '' : 's'}
              </>
            ) : null}
            {unassigned ? (
              <span className="text-destructive"> · {unassigned} without an advocate</span>
            ) : null}
          </p>
          {groups.map((g) => (
            <section key={g.key} aria-labelledby={`court-${g.key}`} className="break-inside-avoid-page">
              <h2
                id={`court-${g.key}`}
                className="mb-2 flex flex-wrap items-baseline gap-x-2 font-serif text-lg font-semibold"
              >
                {g.name}
                <span className="font-sans text-xs font-normal whitespace-nowrap text-muted-foreground">
                  {g.count} hearing{g.count === 1 ? '' : 's'}
                </span>
              </h2>
              <div className="space-y-3">
                {g.halls.map((hall) => (
                  <Card key={hall.key} className="overflow-hidden print:rounded-none print:shadow-none">
                    <h3 className="border-b bg-muted/40 px-3 py-2 text-sm font-semibold">{hall.label}</h3>
                    <BoardTable hearings={hall.hearings} readiness={readiness} />
                    <BoardList hearings={hall.hearings} readiness={readiness} />
                  </Card>
                ))}
              </div>
            </section>
          ))}
          <p className="hidden text-xs text-muted-foreground print:block">
            Printed {formatDateTime(new Date())} IST from LEXFLOW. This is the firm&rsquo;s internal board,
            not the court&rsquo;s official cause list.
          </p>
        </div>
      )}
    </div>
  );
}

const purposeOf = (h: Hearing) => h.purpose || HEARING_TYPE_LABELS[h.hearingType];

/** Wide screens and paper: a real table. */
type ReadinessMap = Map<string, HearingReadiness>;

function BoardTable({ hearings, readiness }: { hearings: Hearing[]; readiness: ReadinessMap }) {
  return (
    <table className="hidden w-full text-sm md:table print:table">
      <thead className="text-left text-xs text-muted-foreground">
        <tr className="border-b">
          <th scope="col" className="w-14 px-3 py-2 font-medium">
            Item
          </th>
          <th scope="col" className="w-20 px-3 py-2 font-medium">
            Time
          </th>
          <th scope="col" className="px-3 py-2 font-medium">
            Case
          </th>
          <th scope="col" className="px-3 py-2 font-medium">
            Purpose
          </th>
          <th scope="col" className="px-3 py-2 font-medium">
            Advocate
          </th>
          <th scope="col" className="px-3 py-2 font-medium">
            Judge
          </th>
          <th scope="col" className="w-28 px-3 py-2 font-medium">
            Status
          </th>
        </tr>
      </thead>
      <tbody>
        {hearings.map((h) => (
          <tr key={h.id} className="border-b align-top last:border-0 print:break-inside-avoid">
            <td className="px-3 py-2 font-semibold tabular-nums">{h.causeListItemNo ?? '—'}</td>
            <td className="px-3 py-2 whitespace-nowrap tabular-nums">{formatTime(h.startAt)}</td>
            <td className="px-3 py-2">
              <Link to={`/hearings/${h.id}`} className="font-medium hover:underline">
                {h.case.title}
              </Link>
              <div className="text-xs text-muted-foreground">{h.case.caseRef}</div>
            </td>
            <td className="px-3 py-2">{purposeOf(h)}</td>
            <td className={h.assignedLawyer ? 'px-3 py-2' : 'px-3 py-2 text-destructive'}>
              {h.assignedLawyer?.fullName ?? 'Not assigned'}
            </td>
            <td className="px-3 py-2">{h.judgeName ?? '—'}</td>
            <td className="px-3 py-2">
              <span className="inline-flex flex-wrap items-center gap-1">
                <HearingStatusBadge status={h.status} />
                {readiness.get(h.id) ? <ReadinessChip r={readiness.get(h.id)!} className="print:hidden" /> : null}
              </span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Phones: one compact block per hearing, nothing wider than the screen. */
function BoardList({ hearings, readiness }: { hearings: Hearing[]; readiness: ReadinessMap }) {
  return (
    <ul className="divide-y md:hidden print:hidden">
      {hearings.map((h) => (
        <li key={h.id} className="flex gap-3 px-3 py-2.5">
          <div className="w-12 shrink-0 text-center">
            <div className="text-[10px] uppercase text-muted-foreground">Item</div>
            <div className="font-semibold tabular-nums">{h.causeListItemNo ?? '—'}</div>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <Link to={`/hearings/${h.id}`} className="line-clamp-2 min-w-0 font-medium hover:underline">
                {h.case.title}
              </Link>
              <span className="flex shrink-0 flex-col items-end gap-1">
                <HearingStatusBadge status={h.status} />
                {readiness.get(h.id) ? <ReadinessChip r={readiness.get(h.id)!} /> : null}
              </span>
            </div>
            <div className="line-clamp-2 text-xs text-muted-foreground">
              {formatTime(h.startAt)} · {h.case.caseRef} · {purposeOf(h)}
            </div>
            <div className="truncate text-xs">
              <span className={h.assignedLawyer ? undefined : 'text-destructive'}>
                {h.assignedLawyer?.fullName ?? 'No advocate assigned'}
              </span>
              {h.judgeName ? <span className="text-muted-foreground"> · {h.judgeName}</span> : null}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
