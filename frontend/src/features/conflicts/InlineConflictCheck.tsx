import { ShieldQuestion } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useConflictCheck, type ConflictCheck, type ConflictCheckInput } from './api';
import { Disclaimer, NameResult, RiskBadge } from './ConflictResults';

/**
 * "Check conflicts" inside a form (new client, add party). Advisory only: it never blocks saving —
 * the advocate decides. Hidden for members without clients:read (the API would refuse).
 */
export function InlineConflictCheck({ names, excludeCaseId, excludeClientId }: Omit<ConflictCheckInput, 'names'> & { names: ConflictCheckInput['names'] }) {
  const { can } = useAuth();
  const check = useConflictCheck();
  const [result, setResult] = useState<{ data: ConflictCheck; key: string } | null>(null);
  const usable = names.map((n) => ({ ...n, name: n.name.trim() })).filter((n) => n.name.length >= 2);
  const key = JSON.stringify(usable);
  if (!can('clients:read')) return null;

  const run = () => check.mutate({ names: usable, excludeCaseId, excludeClientId }, { onSuccess: (data) => setResult({ data, key }) });
  const stale = result && result.key !== key;
  const data = result?.data;

  return (
    <div className="grid gap-2 rounded-lg border border-dashed p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm">
          <ShieldQuestion className="size-4 text-muted-foreground" aria-hidden />
          {data && !stale ? (
            <>
              Conflict check <RiskBadge risk={data.risk} />
            </>
          ) : (
            <span className="text-muted-foreground">Search the firm's records for this name before saving.</span>
          )}
        </p>
        <Button type="button" size="sm" variant="outline" loading={check.isPending} disabled={!usable.length} onClick={run}>
          {data ? 'Check again' : 'Check conflicts'}
        </Button>
      </div>
      <div aria-live="polite" className="grid gap-2">
        {check.isError ? (
          <p role="alert" className="text-sm text-destructive">
            {errorMessage(check.error, 'The conflict check could not be run')}
          </p>
        ) : null}
        {stale ? <p className="text-xs text-muted-foreground">The name has changed since the last check: run it again.</p> : null}
        {data && !stale ? (
          <>
            {data.risk === 'CLEAR' ? (
              <p className="text-sm text-muted-foreground">No similar names among the firm's clients, contacts or matter parties.</p>
            ) : (
              <>
                <p role="status" className="text-sm">
                  {data.risk === 'CONFLICT' ? 'Possible conflict of interest.' : 'This name appears in the firm\'s records.'} Review the matches; you can still save. An advocate decides.
                </p>
                {data.results
                  .filter((r) => r.matches.length)
                  .map((r, i) => (
                    <NameResult key={`${r.name}-${i}`} r={r} compact />
                  ))}
              </>
            )}
            <Disclaimer text={data.disclaimer} />
            <Link to="/clients/conflict-check" className="text-xs text-primary hover:underline">
              Full conflict check (several names, printable record)
            </Link>
          </>
        ) : null}
      </div>
    </div>
  );
}
