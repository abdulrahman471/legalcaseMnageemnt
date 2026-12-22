import { HEARING_STATUS_LABELS, HEARING_TYPE_LABELS, type HearingStatus } from '@lexflow/shared';
import {
  ArrowLeft,
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  Gavel,
  History,
  MapPin,
  Pencil,
  Printer,
  UserRound,
  XCircle,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  Can,
  Detail,
  EmptyState,
  ErrorState,
  LoadingRows,
  PageHeader,
  Pagination,
} from '@/components/common';
import { EntityPicker } from '@/components/EntityPicker';
import { useCourtPickerOptions } from '@/features/courts/api';
import { PreparationCard } from '@/features/preparation/Readiness';
import { useLawyerPickerOptions } from '@/features/team/api';
import { EnumOptions, HearingStatusBadge } from '@/components/domain';
import { Button } from '@/components/ui/button';
import { Checkbox, Select } from '@/components/ui/form-controls';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/overlays';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from '@/components/ui/surfaces';
import { useAuth } from '@/lib/auth';
import { useUrlFilters } from '@/lib/url-state';
import { cn, formatDateTime, formatFullDate, formatTime, fromDateInput, istDay } from '@/lib/utils';
import { hallLabel, useHearing, useHearings, type Hearing, type HearingDetail } from './api';
import { CancelHearingDialog, OutcomeDialog, ScheduleHearingDialog } from './HearingDialogs';

/** Midnight IST today, fixed for the life of the page so query keys stay stable. */
function useTodayStart(): string {
  const [v] = useState(() => fromDateInput(istDay(new Date()))!);
  return v;
}

const venue = (h: Pick<Hearing, 'court' | 'courtLocation' | 'courtroom'>) =>
  [
    h.court?.shortName ?? h.court?.name,
    h.courtLocation?.benchName,
    h.courtroom ? hallLabel(h.courtroom.roomNumber) : null,
  ]
    .filter(Boolean)
    .join(' · ');

// ============================================================================ List

export function HearingsPage() {
  const { access, can } = useAuth();
  const today = useTodayStart();
  const navigate = useNavigate();
  const { values, page, set } = useUrlFilters([
    'view',
    'status',
    'mine',
    'lawyer',
    'lawyerName',
    'court',
    'courtName',
    'new',
  ] as const);
  const view = (values.view || 'upcoming') as 'upcoming' | 'past' | 'all';
  const q = useHearings({
    page,
    limit: 25,
    from: view === 'upcoming' ? today : undefined,
    to: view === 'past' ? today : undefined,
    status: (values.status as HearingStatus) || undefined,
    mine: values.mine === '1' || undefined,
    lawyerId: values.lawyer || undefined,
    courtId: values.court || undefined,
    sortBy: 'startAt',
    sortOrder: view === 'upcoming' ? 'asc' : 'desc',
  });
  const filtered = !!(values.status || values.mine || values.lawyer || values.court);

  // Group rows by IST day so a cause-list style read is natural.
  const groups: { day: string; items: Hearing[] }[] = [];
  for (const h of q.data?.data ?? []) {
    const day = istDay(h.startAt);
    const last = groups.at(-1);
    if (last?.day === day) last.items.push(h);
    else groups.push({ day, items: [h] });
  }

  return (
    <>
      <PageHeader
        title="Hearings"
        description="Every listing across your matters, with outcomes and adjournment history."
        actions={
          <>
            <Button variant="outline" asChild>
              <Link to="/hearings/board">
                <Printer /> Daily board
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to="/calendar">
                <CalendarDays /> Calendar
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
      <Card>
        <div className="flex flex-col gap-3 border-b p-3 lg:flex-row lg:flex-wrap lg:items-center">
          <Tabs value={view} onValueChange={(v) => set({ view: v === 'upcoming' ? null : v })}>
            <TabsList>
              <TabsTrigger value="upcoming">Upcoming</TabsTrigger>
              <TabsTrigger value="past">Past</TabsTrigger>
              <TabsTrigger value="all">All</TabsTrigger>
            </TabsList>
          </Tabs>
          <Select
            aria-label="Status"
            value={values.status}
            onChange={(e) => set({ status: e.target.value })}
            className="lg:w-36"
          >
            <EnumOptions labels={HEARING_STATUS_LABELS} placeholder="Any status" />
          </Select>
          <div className="lg:w-52">
            <EntityPicker
              id="filter-advocate"
              value={values.lawyer}
              selectedLabel={values.lawyerName || undefined}
              useOptions={useLawyerPickerOptions}
              placeholder="Any advocate"
              clearable
              onChange={(o) => set({ lawyer: o?.id ?? null, lawyerName: o?.label ?? null, mine: null })}
            />
          </div>
          <div className="lg:w-56">
            <EntityPicker
              id="filter-court"
              value={values.court}
              selectedLabel={values.courtName || undefined}
              useOptions={useCourtPickerOptions}
              placeholder="Any court"
              clearable
              onChange={(o) => set({ court: o?.id ?? null, courtName: o?.label ?? null })}
            />
          </div>
          {access?.lawyerProfileId ? (
            <label className="flex items-center gap-2 text-sm whitespace-nowrap">
              <Checkbox
                checked={values.mine === '1'}
                onChange={(e) => set({ mine: e.target.checked ? '1' : null, lawyer: null, lawyerName: null })}
              />
              Only my hearings
            </label>
          ) : null}
        </div>
        {q.isPending ? (
          <LoadingRows rows={8} />
        ) : q.isError ? (
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        ) : q.data.data.length === 0 ? (
          <EmptyState
            icon={<CalendarClock />}
            title={
              filtered
                ? 'No hearings match these filters'
                : view === 'upcoming'
                  ? 'Nothing listed from today onwards'
                  : 'No hearings recorded'
            }
            description={
              view === 'upcoming' && !filtered
                ? 'Schedule a hearing from a matter, or here, once a date is given.'
                : undefined
            }
            action={
              can('hearings:write') && !filtered ? (
                <Button variant="outline" onClick={() => set({ new: '1' })}>
                  <CalendarPlus /> Schedule hearing
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <Table>
              <THead>
                <TR>
                  <TH className="w-28">Time</TH>
                  <TH>Matter</TH>
                  <TH className="hidden md:table-cell">Venue</TH>
                  <TH className="hidden lg:table-cell">Advocate</TH>
                  <TH>Status</TH>
                </TR>
              </THead>
              {groups.map((g) => (
                <TBody key={g.day}>
                  <tr className="border-b bg-muted/30">
                    <th
                      colSpan={5}
                      scope="rowgroup"
                      className="px-3 py-1.5 text-left text-xs font-semibold tracking-wide text-muted-foreground uppercase"
                    >
                      {formatFullDate(g.items[0]!.startAt)}
                      {g.day === istDay(new Date()) ? (
                        <span className="ml-2 text-primary normal-case">Today</span>
                      ) : null}
                    </th>
                  </tr>
                  {g.items.map((h) => (
                    <TR key={h.id} className="cursor-pointer" onClick={() => navigate(`/hearings/${h.id}`)}>
                      <TD className="whitespace-nowrap tabular-nums">
                        <Link
                          to={`/hearings/${h.id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="font-medium hover:underline"
                        >
                          {formatTime(h.startAt)}
                        </Link>
                        {h.causeListItemNo ? (
                          <div className="text-xs text-muted-foreground">Item {h.causeListItemNo}</div>
                        ) : null}
                      </TD>
                      <TD className="max-w-[20rem]">
                        <div className="font-medium">{h.case.caseRef}</div>
                        <div className="truncate text-sm">{h.case.title}</div>
                        <div className="truncate text-xs text-muted-foreground">
                          {HEARING_TYPE_LABELS[h.hearingType]}
                          {h.purpose ? ` · ${h.purpose}` : ''}
                        </div>
                      </TD>
                      <TD className="hidden md:table-cell text-sm">{venue(h) || '—'}</TD>
                      <TD className="hidden lg:table-cell text-sm">{h.assignedLawyer?.fullName ?? '—'}</TD>
                      <TD>
                        <HearingStatusBadge status={h.status} />
                      </TD>
                    </TR>
                  ))}
                </TBody>
              ))}
            </Table>
            <Pagination meta={q.data.meta} onPage={(p) => set({ page: p })} />
          </>
        )}
      </Card>
      <ScheduleHearingDialog
        open={values.new === '1'}
        onOpenChange={(o) => !o && set({ new: null })}
        onSaved={(h) => navigate(`/hearings/${h.id}`)}
      />
    </>
  );
}

// ============================================================================ Detail

export function HearingDetailPage() {
  const { id } = useParams();
  const q = useHearing(id);
  if (q.isPending) return <LoadingRows rows={10} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  return <HearingView h={q.data} />;
}

function HearingView({ h }: { h: HearingDetail }) {
  const { can } = useAuth();
  const [dialog, setDialog] = useState<'outcome' | 'edit' | 'cancel' | null>(null);
  const writable = can('hearings:write') && h.status === 'SCHEDULED';
  const [now] = useState(Date.now);
  const isPast = new Date(h.startAt).getTime() < now;

  return (
    <>
      <div className="mb-2">
        <Link
          to="/hearings"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" /> Hearings
        </Link>
      </div>
      <PageHeader
        title={`${formatFullDate(h.startAt)} · ${formatTime(h.startAt)}`}
        description={
          <span>
            {HEARING_TYPE_LABELS[h.hearingType]} in{' '}
            <Link to={`/cases/${h.case.id}`} className="font-medium text-foreground hover:underline">
              {h.case.caseRef} — {h.case.title}
            </Link>
          </span>
        }
        actions={
          writable ? (
            <>
              <Button variant="outline" onClick={() => setDialog('cancel')}>
                <XCircle /> Cancel
              </Button>
              <Button variant="outline" onClick={() => setDialog('edit')}>
                <Pencil /> Edit / reschedule
              </Button>
              <Button onClick={() => setDialog('outcome')}>
                <Gavel /> Record outcome
              </Button>
            </>
          ) : null
        }
      >
        <HearingStatusBadge status={h.status} />
      </PageHeader>

      {writable && isPast ? (
        <p role="status" className="mb-4 rounded-md border border-warning/40 bg-warning/10 px-4 py-2 text-sm">
          This listing has passed. Record what happened — the outcome, or the adjournment and next date — so
          the case diary stays accurate.
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Listing</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <Detail label="Date & time">
                {formatDateTime(h.startAt)} – {formatTime(h.endAt)}
              </Detail>
              <Detail label="Type">{HEARING_TYPE_LABELS[h.hearingType]}</Detail>
              <Detail label="Purpose">{h.purpose ?? '—'}</Detail>
              <Detail label="Cause list item">{h.causeListItemNo ?? '—'}</Detail>
              <Detail label="Venue">
                <span className="inline-flex items-start gap-1">
                  <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  {h.court ? (
                    <Link to={`/courts/${h.court.id}`} className="hover:underline">
                      {venue(h)}
                    </Link>
                  ) : (
                    'Not recorded'
                  )}
                </span>
              </Detail>
              <Detail label="Bench / Judge">{h.judgeName ?? '—'}</Detail>
              <Detail label="Appearing advocate">
                {h.assignedLawyer ? (
                  <Link
                    to={`/team/${h.assignedLawyer.id}`}
                    className="inline-flex items-center gap-1 hover:underline"
                  >
                    <UserRound className="size-4 text-muted-foreground" /> {h.assignedLawyer.fullName}
                  </Link>
                ) : (
                  'Unassigned'
                )}
              </Detail>
              {h.conflictOverrideReason ? (
                <Detail label="Scheduled despite a diary clash">{h.conflictOverrideReason}</Detail>
              ) : null}
            </CardContent>
          </Card>

          {h.status === 'SCHEDULED' ? <PreparationCard hearingId={h.id} onEditHearing={writable ? () => setDialog('edit') : undefined} /> : null}

          {h.status !== 'SCHEDULED' ? (
            <Card>
              <CardHeader>
                <CardTitle>{h.status === 'CANCELLED' ? 'Cancellation' : 'Proceedings'}</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4">
                {h.adjournmentReason ? (
                  <Detail label={h.status === 'CANCELLED' ? 'Reason' : 'Adjournment reason'}>
                    {h.adjournmentReason}
                  </Detail>
                ) : null}
                {h.outcomeSummary ? (
                  <Detail label="What happened">
                    {<p className="whitespace-pre-wrap">{h.outcomeSummary}</p>}
                  </Detail>
                ) : null}
                {h.orderSummary ? (
                  <Detail label="Order / directions">
                    {<p className="whitespace-pre-wrap">{h.orderSummary}</p>}
                  </Detail>
                ) : null}
                {h.nextHearingDate ? (
                  <Detail label="Next date">{formatDateTime(h.nextHearingDate)}</Detail>
                ) : null}
                {!h.adjournmentReason && !h.outcomeSummary && !h.orderSummary ? (
                  <p className="text-sm text-muted-foreground">No details were recorded.</p>
                ) : null}
              </CardContent>
            </Card>
          ) : null}
        </div>

        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <History className="size-4" /> Date history
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="relative flex flex-col gap-3 border-l pl-4">
                {h.rescheduledFrom ? (
                  <ChainItem
                    id={h.rescheduledFrom.id}
                    startAt={h.rescheduledFrom.startAt}
                    status={h.rescheduledFrom.status}
                    label="Previous date"
                  />
                ) : null}
                <ChainItem startAt={h.startAt} status={h.status} label="This listing" current />
                {h.followUps.map((f) => (
                  <ChainItem key={f.id} id={f.id} startAt={f.startAt} status={f.status} label="Next date" />
                ))}
              </ol>
              {!h.rescheduledFrom && h.followUps.length === 0 ? (
                <p className="mt-3 text-xs text-muted-foreground">
                  No earlier or later dates are linked to this listing.
                </p>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Participants</CardTitle>
            </CardHeader>
            <CardContent>
              {h.participants.length === 0 ? (
                <p className="text-sm text-muted-foreground">No participants recorded.</p>
              ) : (
                <ul className="flex flex-col gap-2 text-sm">
                  {h.participants.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-2">
                      <span>
                        {p.user?.fullName ?? p.caseParty?.name ?? 'Unknown'}
                        <span className="text-xs text-muted-foreground">
                          {' '}
                          · {p.role.replaceAll('_', ' ').toLowerCase()}
                        </span>
                      </span>
                      {p.attended ? (
                        <span className="inline-flex items-center gap-1 text-xs text-success">
                          <CheckCircle2 className="size-3.5" /> Attended
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Stays mounted after the outcome is saved so its follow-up (re-date related tasks) can show. */}
      {can('hearings:write') ? (
        <OutcomeDialog
          hearing={h}
          open={writable && dialog === 'outcome'}
          onOpenChange={(o) => setDialog(o ? 'outcome' : null)}
        />
      ) : null}
      {writable ? (
        <>
          <CancelHearingDialog
            hearing={h}
            open={dialog === 'cancel'}
            onOpenChange={(o) => setDialog(o ? 'cancel' : null)}
          />
          <ScheduleHearingDialog
            hearing={h}
            open={dialog === 'edit'}
            onOpenChange={(o) => setDialog(o ? 'edit' : null)}
          />
        </>
      ) : null}
    </>
  );
}

function ChainItem({
  id,
  startAt,
  status,
  label,
  current,
}: {
  id?: string;
  startAt: string;
  status: HearingStatus;
  label: string;
  current?: boolean;
}) {
  const body = (
    <>
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className={cn('text-sm', current && 'font-semibold')}>{formatDateTime(startAt)}</span>
      <HearingStatusBadge status={status} />
    </>
  );
  return (
    <li className="relative flex flex-col items-start gap-0.5">
      <span
        aria-hidden
        className={cn(
          'absolute top-1.5 -left-[1.3rem] size-2.5 rounded-full border-2 border-background',
          current ? 'bg-primary' : 'bg-muted-foreground/50',
        )}
      />
      {id ? (
        <Link to={`/hearings/${id}`} className="flex flex-col items-start gap-0.5 hover:underline">
          {body}
        </Link>
      ) : (
        body
      )}
    </li>
  );
}
