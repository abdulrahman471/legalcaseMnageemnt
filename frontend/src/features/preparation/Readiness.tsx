import { AlertTriangle, CheckCircle2, ClipboardList, XCircle } from 'lucide-react';
import { Link } from 'react-router';
import { EmptyState, ErrorState, LoadingRows } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/surfaces';
import { useAuth } from '@/lib/auth';
import { cn, formatDateTime, formatTime, formatWeekday } from '@/lib/utils';
import { useHearingReadiness, useReadinessList, type CheckStatus, type HearingReadiness, type ReadinessCheck, type ReadinessLevel } from './api';

const LEVEL: Record<ReadinessLevel, { label: string; tone: 'success' | 'warning' | 'danger'; Icon: typeof CheckCircle2 }> = {
  READY: { label: 'Ready', tone: 'success', Icon: CheckCircle2 },
  NEEDS_WORK: { label: 'Needs work', tone: 'warning', Icon: AlertTriangle },
  AT_RISK: { label: 'At risk', tone: 'danger', Icon: XCircle },
};

/** Level is always icon + text. */
export function LevelBadge({ level, className }: { level: ReadinessLevel; className?: string }) {
  const l = LEVEL[level];
  return (
    <Badge tone={l.tone} className={className}>
      <l.Icon className="size-3" aria-hidden />
      {l.label}
    </Badge>
  );
}

/** Compact chip for lists and the daily board: level icon + score. */
export function ReadinessChip({ r, className }: { r: HearingReadiness; className?: string }) {
  const l = LEVEL[r.level];
  return (
    <Badge tone={l.tone} className={className} title={`Preparation: ${l.label}, ${r.score} of 100`}>
      <l.Icon className="size-3" aria-hidden />
      <span className="sr-only">Preparation: {l.label},</span>
      <span className="tabular-nums">{r.score}</span>
      <span className="sr-only">of 100</span>
    </Badge>
  );
}

/** Score meter: one hue (the brand colour) on a neutral track; the number is printed in the centre. */
export function ScoreRing({ score, size = 88 }: { score: number; size?: number }) {
  const stroke = 8;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const value = Math.max(0, Math.min(100, score));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={`Preparation score ${value} out of 100`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--muted)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--primary)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${(value / 100) * c} ${c}`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none" aria-hidden>
        <span className="font-serif text-2xl font-semibold tabular-nums">{value}</span>
        <span className="mt-0.5 text-[10px] text-muted-foreground">of 100</span>
      </div>
    </div>
  );
}

const STATUS: Record<CheckStatus, { Icon: typeof CheckCircle2; cls: string; sr: string }> = {
  pass: { Icon: CheckCircle2, cls: 'text-success', sr: 'Done' },
  warn: { Icon: AlertTriangle, cls: 'text-[color-mix(in_oklch,var(--warning),black_35%)] dark:text-warning', sr: 'Needs attention' },
  fail: { Icon: XCircle, cls: 'text-destructive', sr: 'Not done' },
};

/** Where to fix each check: a matter tab, or the hearing itself (edit / reschedule). */
const FIX: Record<ReadinessCheck['key'], { label: string; tab?: string; edit?: boolean }> = {
  advocate: { label: 'Assign an advocate', edit: true },
  clash: { label: 'Reschedule or reassign', edit: true },
  directions: { label: 'Open compliance', tab: 'compliance' },
  tasks: { label: 'Open tasks', tab: 'tasks' },
  previousOutcome: { label: 'Record the earlier outcome', tab: 'hearings' },
  courtroom: { label: 'Set the court hall', edit: true },
  parties: { label: 'Add parties', tab: 'parties' },
  documents: { label: 'Open documents', tab: 'documents' },
  purpose: { label: 'State the purpose', edit: true },
  clientContact: { label: 'Open the matter' },
};

function Checklist({ r, onEditHearing }: { r: HearingReadiness; onEditHearing?: () => void }) {
  const caseId = r.hearing.case.id;
  return (
    <ul className="divide-y">
      {r.checks.map((c) => {
        const s = STATUS[c.status];
        const fix = FIX[c.key];
        return (
          <li key={c.key} className="flex items-start gap-3 py-2.5">
            <s.Icon className={cn('mt-0.5 size-4 shrink-0', s.cls)} aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium">
                <span className="sr-only">{s.sr}: </span>
                {c.label}
                {c.critical ? (
                  <Badge tone="outline" className="text-[10px]">
                    Critical
                  </Badge>
                ) : null}
                <span className="text-xs font-normal text-muted-foreground">{c.weight} pts</span>
              </p>
              <p className="text-sm text-muted-foreground">{c.detail}</p>
            </div>
            {c.status !== 'pass' ? (
              fix.edit ? (
                onEditHearing ? (
                  <Button size="sm" variant="ghost" className="shrink-0" onClick={onEditHearing}>
                    {fix.label}
                  </Button>
                ) : null
              ) : (
                <Button size="sm" variant="ghost" className="shrink-0" asChild>
                  <Link to={fix.tab ? `/cases/${caseId}?tab=${fix.tab}` : `/cases/${caseId}`}>{fix.label}</Link>
                </Button>
              )
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

/** Hearing detail: score, level and the explained checklist with links to fix each gap. */
export function PreparationCard({ hearingId, onEditHearing }: { hearingId: string; onEditHearing?: () => void }) {
  const q = useHearingReadiness(hearingId);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ClipboardList className="size-4" aria-hidden /> Preparation
        </CardTitle>
        <CardDescription>Rule-based checks over the matter record. A failed critical check puts the hearing at risk whatever the score.</CardDescription>
      </CardHeader>
      {q.isPending ? (
        <LoadingRows rows={4} />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <CardContent className="grid gap-3">
          <div className="flex items-center gap-4">
            <ScoreRing score={q.data.score} />
            <div className="grid gap-1.5">
              <LevelBadge level={q.data.level} className="w-fit px-2.5 py-1 text-sm" />
              <p className="text-sm text-muted-foreground">
                {q.data.checks.filter((c) => c.status === 'pass').length} of {q.data.checks.length} checks done
                {q.data.checks.some((c) => c.critical && c.status === 'fail') ? ' · a critical check has failed' : ''}
              </p>
            </div>
          </div>
          <Checklist r={q.data} onEditHearing={onEditHearing} />
        </CardContent>
      )}
    </Card>
  );
}

/** Dashboard: this week's hearings by readiness, and the ones that need attention first. */
export function PreparationWidget() {
  const { can } = useAuth();
  const allowed = can('hearings:read', 'cases:read');
  const q = useReadinessList({ days: 7 }, allowed);
  if (!allowed) return null;
  const counts = q.data?.meta?.counts;
  const attention = (q.data?.data ?? []).filter((r) => r.level !== 'READY').slice(0, 5);
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <div className="grid gap-1">
          <CardTitle>Hearings this week — preparation</CardTitle>
          <CardDescription>Scheduled hearings in the next 7 days, least prepared first</CardDescription>
        </div>
        <Button asChild variant="link" size="sm" className="h-auto p-0">
          <Link to="/hearings/board">Daily board</Link>
        </Button>
      </CardHeader>
      {q.isPending ? (
        <LoadingRows rows={3} />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : q.data.data.length === 0 ? (
        <EmptyState title="No hearings in the next 7 days" className="py-8" />
      ) : (
        <CardContent className="grid gap-4">
          {counts ? (
            <dl className="grid grid-cols-3 gap-2">
              {(['AT_RISK', 'NEEDS_WORK', 'READY'] as const).map((k) => {
                const l = LEVEL[k];
                return (
                  <div key={k} className="rounded-lg border px-3 py-2">
                    <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <l.Icon className={cn('size-3.5', STATUS[k === 'READY' ? 'pass' : k === 'NEEDS_WORK' ? 'warn' : 'fail'].cls)} aria-hidden />
                      {l.label}
                    </dt>
                    <dd className="font-serif text-2xl font-semibold tabular-nums">{counts[k]}</dd>
                  </div>
                );
              })}
            </dl>
          ) : null}
          {attention.length === 0 ? (
            <p className="text-sm text-muted-foreground">Every hearing this week passes its checks.</p>
          ) : (
            <ul className="-mx-4 divide-y border-t sm:-mx-5">
              {attention.map((r) => (
                <li key={r.hearing.id}>
                  <Link to={`/hearings/${r.hearing.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted/50 sm:px-5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">
                        {r.hearing.case.caseRef} · {r.hearing.case.title}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        <time dateTime={r.hearing.startAt} title={formatDateTime(r.hearing.startAt)}>
                          {formatWeekday(r.hearing.startAt)}, {formatTime(r.hearing.startAt)}
                        </time>
                        {' · '}
                        {r.checks.filter((c) => c.status === 'fail').map((c) => c.label).join(', ') || r.checks.filter((c) => c.status === 'warn').map((c) => c.label).join(', ')}
                      </p>
                    </div>
                    <ReadinessChip r={r} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      )}
    </Card>
  );
}
