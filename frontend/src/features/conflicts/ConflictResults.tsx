import { CASE_STATUS_LABELS, PARTY_ROLE_LABELS } from '@lexflow/shared';
import { AlertTriangle, CheckCircle2, Lock, ShieldAlert } from 'lucide-react';
import { Link } from 'react-router';
import { Badge } from '@/components/ui/surfaces';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/utils';
import { SIDE_LABELS, type ConflictMatch, type ConflictNameResult, type ConflictRisk, type MatchLevel } from './api';

const RISK: Record<ConflictRisk, { label: string; tone: 'danger' | 'warning' | 'success'; Icon: typeof ShieldAlert }> = {
  CONFLICT: { label: 'Conflict', tone: 'danger', Icon: ShieldAlert },
  REVIEW: { label: 'Review', tone: 'warning', Icon: AlertTriangle },
  CLEAR: { label: 'Clear', tone: 'success', Icon: CheckCircle2 },
};

/** Risk is always icon + text, never colour alone. */
export function RiskBadge({ risk, className }: { risk: ConflictRisk; className?: string }) {
  const r = RISK[risk];
  return (
    <Badge tone={r.tone} className={className}>
      <r.Icon className="size-3" aria-hidden />
      {r.label}
    </Badge>
  );
}

const LEVEL_LABEL: Record<MatchLevel, string> = { EXACT: 'Exact', STRONG: 'Strong', POSSIBLE: 'Possible' };
const SOURCE_LABEL: Record<ConflictMatch['source'], string> = {
  CLIENT: 'Client record',
  CLIENT_CONTACT: 'Contact person of a client',
  CASE_PARTY: 'Party on a matter',
};

function MatchItem({ m }: { m: ConflictMatch }) {
  const { can } = useAuth();
  return (
    <li className="grid gap-1 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <RiskBadge risk={m.risk} />
        <span className="font-medium">{m.matchedName}</span>
        <Badge tone="outline">
          {LEVEL_LABEL[m.level]} match · {m.score}%
        </Badge>
      </div>
      <p className="text-sm">{m.reason}</p>
      <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
        <span>{SOURCE_LABEL[m.source]}</span>
        {m.partyRole ? (
          <span>
            {PARTY_ROLE_LABELS[m.partyRole]}
            {m.ourSide === true ? ' · our client on that matter' : m.ourSide === false ? ' · not our client there' : ''}
          </span>
        ) : null}
        {m.client ? (
          <span>
            Client:{' '}
            {can('clients:read') ? (
              <Link to={`/clients/${m.client.id}`} className="font-medium text-primary hover:underline">
                {m.client.name}
              </Link>
            ) : (
              m.client.name
            )}
            {m.client.status !== 'ACTIVE' ? ' (inactive)' : ''}
          </span>
        ) : null}
        {m.case ? (
          <span>
            Matter:{' '}
            <Link to={`/cases/${m.case.id}?tab=parties`} className="font-medium text-primary hover:underline">
              {m.case.caseRef}
            </Link>{' '}
            {m.case.title} ({CASE_STATUS_LABELS[m.case.status]})
          </span>
        ) : null}
      </p>
      {m.restricted ? (
        <p className="inline-flex items-center gap-1.5 text-xs">
          <Lock className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          On a matter you are not assigned to. Ask a partner to review it.
        </p>
      ) : null}
    </li>
  );
}

/** Results for one searched name. */
export function NameResult({ r, compact }: { r: ConflictNameResult; compact?: boolean }) {
  return (
    <section aria-label={`Results for ${r.name}`} className={cn('rounded-lg border', r.risk === 'CONFLICT' && 'border-destructive/40', r.risk === 'REVIEW' && 'border-warning/50')}>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/30 px-3 py-2">
        <div className="min-w-0">
          <p className="font-medium break-words">{r.name}</p>
          <p className="text-xs text-muted-foreground">Searched as: {SIDE_LABELS[r.side]}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">
            {r.matches.length} match{r.matches.length === 1 ? '' : 'es'}
          </span>
          <RiskBadge risk={r.risk} />
        </div>
      </header>
      {r.matches.length === 0 ? (
        <p className="px-3 py-2.5 text-sm text-muted-foreground">No client, contact or matter party with a similar name.</p>
      ) : (
        <ul className={cn('divide-y px-3', compact && 'max-h-64 overflow-y-auto')}>
          {r.matches.map((m, i) => (
            <MatchItem key={`${m.source}-${m.client?.id ?? ''}-${m.case?.id ?? ''}-${i}`} m={m} />
          ))}
        </ul>
      )}
    </section>
  );
}

/** The disclaimer the API sends with every result: shown in full, never hidden. */
export function Disclaimer({ text, className }: { text: string; className?: string }) {
  return (
    <p role="note" className={cn('rounded-md border border-primary/20 bg-primary/5 px-3 py-2 text-xs leading-relaxed', className)}>
      <span className="font-semibold">Important: </span>
      {text}
    </p>
  );
}
