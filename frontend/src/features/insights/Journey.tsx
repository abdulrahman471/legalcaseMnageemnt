import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Check, Info, OctagonAlert, Route } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ErrorState } from '@/components/common';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Skeleton,
} from '@/components/ui/surfaces';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { InsightSeverity } from './NeedsAttention';

/** Mirrors backend `modules/insights/insights.types.ts` (CaseJourneyDto). */
export type JourneyStageStatus = 'done' | 'current' | 'upcoming';
export interface JourneyAction {
  code: string;
  severity: InsightSeverity;
  title: string;
  detail: string;
  href: string;
}
export interface CaseJourney {
  caseId: string;
  status: 'OPEN' | 'ON_HOLD' | 'CLOSED';
  archived: boolean;
  lifecycle: { key: string; name: string };
  stages: { key: string; label: string; status: JourneyStageStatus }[];
  currentIndex: number;
  nextActions: JourneyAction[];
  generatedAt: string;
  disclaimer: string;
}

// Under the case key, so any change to the matter (stage, hearing, document, duty) refreshes it.
export function useCaseJourney(caseId: string) {
  return useQuery({
    queryKey: ['cases', caseId, 'journey'],
    queryFn: ({ signal }) => api.get<CaseJourney>(`/cases/${caseId}/journey`, undefined, signal),
    staleTime: 30_000,
  });
}

const STAGE_TEXT: Record<JourneyStageStatus, string> = {
  done: 'Done',
  current: 'Current stage',
  upcoming: 'Upcoming',
};
const ICON: Record<InsightSeverity, ReactNode> = {
  high: <OctagonAlert className="size-4 shrink-0 text-destructive" aria-hidden />,
  medium: <AlertTriangle className="size-4 shrink-0 text-warning" aria-hidden />,
  low: <Info className="size-4 shrink-0 text-muted-foreground" aria-hidden />,
};
const SEVERITY_TEXT: Record<InsightSeverity, string> = {
  high: 'Important',
  medium: 'Should do',
  low: 'Worth doing',
};

/** Journey card: compact lifecycle stepper (text states, not colour alone) and rule-based next steps. */
export function JourneyCard({ caseId, className }: { caseId: string; className?: string }) {
  const q = useCaseJourney(caseId);
  if (q.isPending) return <Skeleton className={cn('h-36 w-full', className)} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} className={className} />;
  const j = q.data;
  const total = j.stages.length;
  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Route className="size-4" aria-hidden /> Journey
        </CardTitle>
        <CardDescription>
          {j.lifecycle.name} ·{' '}
          {j.status === 'CLOSED'
            ? 'disposed of'
            : `stage ${j.currentIndex + 1} of ${total}: ${j.stages[j.currentIndex]?.label ?? ''}`}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <ol className="flex items-start overflow-x-auto pb-1" aria-label="Lifecycle stages">
          {j.stages.map((s, i) => (
            <li
              key={s.key}
              className="flex min-w-[5.5rem] flex-1 flex-col items-center text-center"
              aria-current={s.status === 'current' ? 'step' : undefined}
            >
              <div className="flex w-full items-center">
                <span
                  className={cn(
                    'h-0.5 flex-1',
                    i === 0 ? 'invisible' : s.status === 'upcoming' ? 'bg-border' : 'bg-primary',
                  )}
                />
                <span
                  className={cn(
                    'grid size-6 place-items-center rounded-full border text-[11px] font-semibold',
                    s.status === 'done' && 'border-primary bg-primary text-primary-foreground',
                    s.status === 'current' &&
                      'border-primary bg-background text-primary ring-2 ring-primary/30',
                    s.status === 'upcoming' && 'border-border bg-muted text-muted-foreground',
                  )}
                >
                  {s.status === 'done' ? <Check className="size-3.5" aria-hidden /> : i + 1}
                </span>
                <span
                  className={cn(
                    'h-0.5 flex-1',
                    i === total - 1
                      ? 'invisible'
                      : j.stages[i + 1]?.status === 'upcoming'
                        ? 'bg-border'
                        : 'bg-primary',
                  )}
                />
              </div>
              <span
                className={cn(
                  'mt-1 px-1 text-[11px] leading-tight',
                  s.status === 'current' ? 'font-semibold' : 'text-muted-foreground',
                )}
              >
                {s.label}
              </span>
              <span className="sr-only">{STAGE_TEXT[s.status]}</span>
            </li>
          ))}
        </ol>
        <div>
          <h4 className="mb-2 text-sm font-medium">Next steps</h4>
          {j.nextActions.length === 0 ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Check className="size-4 text-success" aria-hidden /> Nothing pending from the record.
            </p>
          ) : (
            <ul className="grid gap-2">
              {j.nextActions.map((a) => (
                <li key={a.code} className="flex items-start gap-2 text-sm">
                  {ICON[a.severity]}
                  <div className="min-w-0">
                    <Link to={a.href} className="font-medium hover:underline">
                      {a.title}
                    </Link>
                    <span className="sr-only"> ({SEVERITY_TEXT[a.severity]})</span>
                    <p className="text-xs text-muted-foreground">{a.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
        <p className="text-xs text-muted-foreground">{j.disclaimer}</p>
      </CardContent>
    </Card>
  );
}
