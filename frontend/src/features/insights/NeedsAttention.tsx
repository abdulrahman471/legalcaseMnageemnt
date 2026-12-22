import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, ChevronDown, Info, OctagonAlert } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { ErrorState } from '@/components/common';
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Skeleton } from '@/components/ui/surfaces';
import { api } from '@/lib/api';
import { cn, formatDate } from '@/lib/utils';

/** Mirrors backend `modules/insights/insights.types.ts`. */
export type InsightSeverity = 'high' | 'medium' | 'low';
export interface InsightLink {
  kind: 'case' | 'hearing' | 'task';
  id: string;
  caseId: string | null;
  caseRef: string | null;
  label: string;
  date: string | null;
}
export interface Insight {
  code: string;
  severity: InsightSeverity;
  title: string;
  detail: string;
  count: number;
  links: InsightLink[];
}
export interface Insights {
  generatedAt: string;
  caseId: string | null;
  items: Insight[];
}

export function useInsights(caseId?: string) {
  return useQuery({
    queryKey: ['insights', caseId ?? 'firm'],
    queryFn: ({ signal }) => api.get<Insights>('/insights', caseId ? { caseId } : undefined, signal),
    staleTime: 60_000,
  });
}

const TONE = { high: 'danger', medium: 'warning', low: 'neutral' } as const;
const ICON = {
  high: <OctagonAlert className="size-4 text-destructive" />,
  medium: <AlertTriangle className="size-4 text-warning" />,
  low: <Info className="size-4 text-muted-foreground" />,
};

const hrefOf = (l: InsightLink) =>
  l.kind === 'hearing' ? `/hearings/${l.id}` : l.kind === 'task' ? (l.caseId ? `/cases/${l.caseId}?tab=tasks` : '/tasks') : `/cases/${l.id}`;

/**
 * Rule-based "needs attention" list. `caseId` limits it to one matter (and hides it when clear);
 * without it, it covers every matter the user can open.
 */
export function NeedsAttention({ caseId, className }: { caseId?: string; className?: string }) {
  const q = useInsights(caseId);
  const [open, setOpen] = useState<string | null>(null);

  if (q.isPending) return caseId ? null : <Skeleton className={cn('h-40 w-full', className)} />;
  if (q.isError) return caseId ? null : <ErrorState error={q.error} onRetry={() => void q.refetch()} className={className} />;
  const items = q.data.items;
  if (caseId && items.length === 0) return null;

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Needs attention
          {items.length ? <Badge tone={items.some((i) => i.severity === 'high') ? 'danger' : 'warning'}>{items.reduce((n, i) => n + i.count, 0)}</Badge> : null}
        </CardTitle>
        <CardDescription>
          {caseId ? 'Checks on this matter’s records.' : 'Checks across the matters you can open.'} Each item links to the records behind it.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CheckCircle2 className="size-4 text-success" /> Nothing needs attention right now.
          </p>
        ) : (
          <ul className="grid gap-2">
            {items.map((item) => {
              const expanded = open === item.code;
              return (
                <li key={item.code} className="rounded-lg border">
                  <button
                    type="button"
                    className="flex w-full items-start gap-3 px-3 py-2 text-left"
                    aria-expanded={expanded}
                    onClick={() => setOpen(expanded ? null : item.code)}
                  >
                    <span className="mt-0.5">{ICON[item.severity]}</span>
                    <span className="grid flex-1 gap-0.5">
                      <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                        {item.title}
                        <Badge tone={TONE[item.severity]}>{item.count}</Badge>
                      </span>
                      <span className="text-xs text-muted-foreground">{item.detail}</span>
                    </span>
                    <ChevronDown className={cn('mt-1 size-4 shrink-0 text-muted-foreground transition-transform', expanded && 'rotate-180')} />
                  </button>
                  {expanded ? (
                    <ul className="grid gap-1 border-t px-3 py-2">
                      {item.links.map((l) => (
                        <li key={`${l.kind}-${l.id}`} className="flex flex-wrap items-baseline gap-x-2 text-sm">
                          <Link to={hrefOf(l)} className="text-primary hover:underline">
                            {l.label}
                          </Link>
                          {l.caseRef && !caseId ? <span className="font-mono text-xs text-muted-foreground">{l.caseRef}</span> : null}
                          {l.date && l.kind !== 'hearing' ? <span className="text-xs text-muted-foreground">{formatDate(l.date)}</span> : null}
                        </li>
                      ))}
                      {item.count > item.links.length ? (
                        <li className="text-xs text-muted-foreground">and {item.count - item.links.length} more</li>
                      ) : null}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
