import { OBLIGATION_KIND_LABELS, type ObligationKind } from '@lexflow/shared';
import { ClipboardCheck } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { EmptyState, ErrorState, LoadingRows, PageHeader, Pagination } from '@/components/common';
import { EnumOptions } from '@/components/domain';
import { Checkbox, Label, Select } from '@/components/ui/form-controls';
import { Card, CardContent, Table, TBody, TD, TH, THead, TR } from '@/components/ui/surfaces';
import { formatDate } from '@/lib/utils';
import { useObligationRegister, useObligationSummary } from './api';
import { ObligationStatusBadge } from './ObligationsTab';

/** Firm compliance register (roadmap 54/60): every open duty on the matters you can open. */
export function CompliancePage() {
  const [page, setPage] = useState(1);
  const [kind, setKind] = useState<ObligationKind | ''>('');
  const [overdue, setOverdue] = useState(false);
  const [mine, setMine] = useState(false);
  const summary = useObligationSummary();
  const q = useObligationRegister({ page, limit: 25, open: true, overdue: overdue || undefined, mine: mine || undefined, kind });

  return (
    <div>
      <PageHeader
        title="Compliance register"
        description="Court directions, registry objections, service of process, certified copies and filings that are still open, soonest due first."
      />
      {summary.data ? (
        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          {[
            { label: 'Open', value: summary.data.open },
            { label: 'Overdue', value: summary.data.overdue, warn: summary.data.overdue > 0 },
            { label: 'Due in the next 7 days', value: summary.data.dueThisWeek },
          ].map((s) => (
            <Card key={s.label}>
              <CardContent className="pt-4">
                <p className="text-xs text-muted-foreground">{s.label}</p>
                <p className={s.warn ? 'text-2xl font-semibold text-destructive' : 'text-2xl font-semibold'}>{s.value}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : null}

      <div className="mb-3 flex flex-wrap items-center gap-4">
        <Select aria-label="Type" className="w-52" value={kind} onChange={(e) => (setKind(e.target.value as ObligationKind | ''), setPage(1))}>
          <EnumOptions labels={OBLIGATION_KIND_LABELS} placeholder="All types" />
        </Select>
        <Label className="flex items-center gap-2 font-normal">
          <Checkbox checked={overdue} onChange={(e) => (setOverdue(e.target.checked), setPage(1))} /> Overdue only
        </Label>
        <Label className="flex items-center gap-2 font-normal">
          <Checkbox checked={mine} onChange={(e) => (setMine(e.target.checked), setPage(1))} /> Mine
        </Label>
      </div>

      {q.isPending ? (
        <LoadingRows />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : q.data.data.length === 0 ? (
        <EmptyState icon={<ClipboardCheck />} title="Nothing open" description="Obligations are recorded on each matter's Compliance tab." />
      ) : (
        <Card>
          <Table>
            <THead>
              <TR>
                <TH>Due</TH>
                <TH>Matter</TH>
                <TH>Type</TH>
                <TH>What must be done</TH>
                <TH>Owner</TH>
                <TH>Status</TH>
              </TR>
            </THead>
            <TBody>
              {q.data.data.map((o) => (
                <TR key={o.id}>
                  <TD className="whitespace-nowrap">{o.dueDate ? formatDate(o.dueDate) : '—'}</TD>
                  <TD>
                    <Link to={`/cases/${o.case.id}?tab=compliance`} className="font-medium hover:underline">
                      {o.case.caseRef}
                    </Link>
                    <div className="max-w-56 truncate text-xs text-muted-foreground">{o.case.title}</div>
                  </TD>
                  <TD className="whitespace-nowrap">{OBLIGATION_KIND_LABELS[o.kind]}</TD>
                  <TD>{o.title}</TD>
                  <TD>{o.owner?.fullName ?? '—'}</TD>
                  <TD>
                    <ObligationStatusBadge o={o} />
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </Card>
      )}
      <Pagination meta={q.data?.meta} onPage={setPage} />
    </div>
  );
}
