import { Plus, Printer, Search, ShieldCheck, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { FormAlert, PageHeader } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Input, Label, Select } from '@/components/ui/form-controls';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/surfaces';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDateTime } from '@/lib/utils';
import { SIDE_LABELS, useConflictCheck, type ConflictCheck, type ConflictSide } from './api';
import { Disclaimer, NameResult, RiskBadge } from './ConflictResults';

interface Row {
  key: number;
  name: string;
  side: ConflictSide;
}

const MAX = 20;
const SUMMARY: Record<ConflictCheck['risk'], string> = {
  CONFLICT: 'Possible conflict of interest found. An advocate must review the matches before the matter is accepted.',
  REVIEW: 'Some names appear in the firm\'s records. Review the matches before accepting the matter.',
  CLEAR: 'No similar names in the firm\'s clients, contacts or matter parties.',
};

/** Conflict-of-interest search over the firm's own records (clients:read), printable as a record of the check. */
export function ConflictCheckPage() {
  const { user, activeMembership } = useAuth();
  const check = useConflictCheck();
  const nextKey = useRef(2);
  const [rows, setRows] = useState<Row[]>([
    { key: 0, name: '', side: 'CLIENT' },
    { key: 1, name: '', side: 'OPPOSING' },
  ]);
  const [result, setResult] = useState<{ data: ConflictCheck; searched: Row[] } | null>(null);
  const valid = rows.filter((r) => r.name.trim().length >= 2);
  const tooShort = rows.some((r) => r.name.trim().length === 1);

  const update = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const addRow = () => {
    const key = nextKey.current++;
    setRows((rs) => (rs.length >= MAX ? rs : [...rs, { key, name: '', side: 'OPPOSING' }]));
    requestAnimationFrame(() => document.getElementById(`cc-name-${key}`)?.focus());
  };
  const run = () => {
    if (!valid.length) return;
    const searched = valid.map((r) => ({ ...r, name: r.name.trim() }));
    check.mutate({ names: searched.map(({ name, side }) => ({ name, side })) }, { onSuccess: (data) => setResult({ data, searched }) });
  };

  return (
    <>
      <div className="print:hidden">
        <nav className="mb-2 text-sm text-muted-foreground" aria-label="Breadcrumb">
          <Link to="/clients" className="hover:underline">
            Clients
          </Link>{' '}
          / <span className="text-foreground">Conflict check</span>
        </nav>
        <PageHeader
          title="Conflict check"
          description="Before taking a matter, search the prospective client, the other side and related persons against the firm's clients, their contacts and every matter party."
          actions={
            result ? (
              <Button variant="outline" onClick={() => window.print()}>
                <Printer /> Print / save record
              </Button>
            ) : null
          }
        />

        <Card className="mb-4">
          <CardHeader>
            <CardTitle>Names to search</CardTitle>
            <CardDescription>Up to {MAX} names. Add company names, directors and family members where relevant.</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              noValidate
              className="grid gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                run();
              }}
            >
              <FormAlert message={check.isError ? errorMessage(check.error, 'The check could not be run') : null} />
              <ol className="grid gap-2">
                {rows.map((r, i) => (
                  <li key={r.key} className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[1fr_14rem_auto]">
                    <div className="col-span-2 grid gap-1 sm:col-span-1">
                      <Label htmlFor={`cc-name-${r.key}`} className={i === 0 ? undefined : 'sr-only'}>
                        Name {i + 1}
                      </Label>
                      <Input id={`cc-name-${r.key}`} maxLength={200} autoComplete="off" value={r.name} onChange={(e) => update(r.key, { name: e.target.value })} placeholder="Full name of a person or organisation" />
                    </div>
                    <div className="grid gap-1">
                      <Label htmlFor={`cc-side-${r.key}`} className={i === 0 ? undefined : 'sr-only'}>
                        Role in the new matter{i === 0 ? '' : ` (name ${i + 1})`}
                      </Label>
                      <Select id={`cc-side-${r.key}`} value={r.side} onChange={(e) => update(r.key, { side: e.target.value as ConflictSide })}>
                        {(Object.keys(SIDE_LABELS) as ConflictSide[]).map((s) => (
                          <option key={s} value={s}>
                            {SIDE_LABELS[s]}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div className="flex items-end">
                      <Button type="button" variant="ghost" size="icon" aria-label={`Remove name ${i + 1}`} disabled={rows.length === 1} onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}>
                        <Trash2 />
                      </Button>
                    </div>
                  </li>
                ))}
              </ol>
              {tooShort ? <p className="text-xs text-muted-foreground">Names of one character are skipped.</p> : null}
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={addRow} disabled={rows.length >= MAX}>
                  <Plus /> Add name
                </Button>
                <Button type="submit" loading={check.isPending} disabled={!valid.length}>
                  <Search /> Run conflict check
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>

      {result ? (
        <section aria-labelledby="cc-result" className="grid gap-4" aria-live="polite">
          <div className="hidden print:block">
            <p className="font-serif text-xl font-semibold">Conflict check record</p>
            <p className="text-sm">
              {activeMembership?.organizationName} · run by {user?.fullName} · {formatDateTime(result.data.checkedAt)} IST
            </p>
          </div>
          <Card>
            <CardContent className="grid gap-3 pt-4 sm:pt-5">
              <div className="flex flex-wrap items-center gap-3">
                <h2 id="cc-result" className="text-base font-semibold">
                  Result
                </h2>
                <RiskBadge risk={result.data.risk} className="px-2.5 py-1 text-sm" />
                <span className="text-xs text-muted-foreground">Checked {formatDateTime(result.data.checkedAt)}</span>
              </div>
              <p className="text-sm">{SUMMARY[result.data.risk]}</p>
              <Disclaimer text={result.data.disclaimer} className="text-sm" />
              <p className="text-xs text-muted-foreground">
                Searched: {result.searched.map((r) => `${r.name} (${SIDE_LABELS[r.side].toLowerCase()})`).join('; ')}
              </p>
            </CardContent>
          </Card>
          {result.data.results.map((r, i) => (
            <NameResult key={`${r.name}-${i}`} r={r} />
          ))}
          <p className="hidden text-xs print:block">Printed {formatDateTime(new Date())} IST from LEXFLOW. Keep this record with the matter file.</p>
        </section>
      ) : (
        <Card className="print:hidden">
          <CardContent className="flex items-start gap-3 pt-4 text-sm text-muted-foreground sm:pt-5">
            <ShieldCheck className="mt-0.5 size-5 shrink-0" aria-hidden />
            <p>
              Results show each name with a risk: <strong className="text-foreground">Conflict</strong> (likely adverse interest), <strong className="text-foreground">Review</strong> (a
              relationship to look at) or <strong className="text-foreground">Clear</strong>. Matches on matters you are not assigned to are counted without details. Every check is recorded in
              the audit log.
            </p>
          </CardContent>
        </Card>
      )}
    </>
  );
}
