import { formatINR, INVOICE_STATUS_LABELS, type InvoiceStatus } from '@lexflow/shared';
import { AlertTriangle, Clock, Download, FileText, IndianRupee, Plus, Settings, Wallet } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { toast } from 'sonner';
import { EmptyState, ErrorState, LoadingRows, PageHeader, Pagination, SearchInput } from '@/components/common';
import { EnumOptions } from '@/components/domain';
import { EntityPicker } from '@/components/EntityPicker';
import { Button } from '@/components/ui/button';
import { Label, Select } from '@/components/ui/form-controls';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Skeleton } from '@/components/ui/surfaces';
import { useClientPickerOptions } from '@/features/clients/api';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/utils';
import { useUrlFilters } from '@/lib/url-state';
import { exportInvoices, useBillingSummary, useInvoices, type BillingSummary, type InvoiceListParams } from './api';
import { durationLabel, inr, positive, serverMessage, wireToPaise } from './format';
import { InvoiceTable, NewInvoiceDialog } from './InvoiceBits';

const FILTERS = ['status', 'client', 'clientName', 'show', 'q'] as const;

/** Receivables, collections and the invoice register (billing:read). */
export function BillingPage() {
  const { can } = useAuth();
  const manage = can('billing:manage');
  const summary = useBillingSummary();
  const { values, page, set } = useUrlFilters(FILTERS);
  const [creating, setCreating] = useState(false);
  const [exporting, setExporting] = useState(false);

  const params: InvoiceListParams = {
    page,
    limit: 20,
    status: values.status as InvoiceStatus | '',
    clientId: values.client || undefined,
    open: values.show === 'open',
    overdue: values.show === 'overdue',
    q: values.q,
  };
  const list = useInvoices(params);
  const { page: _p, limit: _l, ...exportParams } = params;
  const filtered = !!(values.status || values.client || values.show || values.q);

  const runExport = async () => {
    setExporting(true);
    try {
      await exportInvoices(exportParams);
      toast.success('Invoice register downloaded', { description: 'It holds client names and amounts: store it securely.' });
    } catch (e) {
      toast.error(serverMessage(e, 'Export failed'));
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Billing"
        description={summary.data ? `Invoices, GST, receipts and receivables · financial year ${summary.data.financialYear}` : 'Invoices, GST, receipts and receivables'}
        actions={
          <>
            <Button variant="outline" asChild>
              <Link to="/time">
                <Clock /> Time & expenses
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to="/settings/billing">
                <Settings /> Billing settings
              </Link>
            </Button>
            {manage ? (
              <Button onClick={() => setCreating(true)}>
                <Plus /> New invoice
              </Button>
            ) : null}
          </>
        }
      />

      {summary.isPending ? (
        <SummarySkeleton />
      ) : summary.isError ? (
        <Card className="mb-4">
          <ErrorState error={summary.error} onRetry={() => void summary.refetch()} />
        </Card>
      ) : (
        <SummaryPanels s={summary.data} onFilter={(patch) => set(patch)} onNew={manage ? () => setCreating(true) : undefined} />
      )}

      <Card className="mt-4">
        <CardHeader className="flex-row flex-wrap items-start justify-between gap-2">
          <div className="grid gap-1">
            <CardTitle>Invoices</CardTitle>
            <CardDescription>Newest first. Drafts have no number until they are issued.</CardDescription>
          </div>
          <Button variant="outline" size="sm" loading={exporting} onClick={() => void runExport()}>
            <Download /> Export CSV
          </Button>
        </CardHeader>
        <div className="flex flex-wrap items-end gap-3 border-t px-4 py-3 sm:px-5" role="group" aria-label="Invoice filters">
          <div className="grid w-full gap-1 sm:w-60">
            <span aria-hidden className="text-xs font-medium text-muted-foreground">
              Search
            </span>
            <SearchInput value={values.q} onChange={(q) => set({ q })} placeholder="Invoice number or client" />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="inv-status" className="text-xs text-muted-foreground">
              Status
            </Label>
            <Select id="inv-status" className="w-40" value={values.status} onChange={(e) => set({ status: e.target.value })}>
              <EnumOptions labels={INVOICE_STATUS_LABELS} placeholder="All statuses" />
            </Select>
          </div>
          <div className="grid gap-1">
            <Label htmlFor="inv-show" className="text-xs text-muted-foreground">
              Payment
            </Label>
            <Select id="inv-show" className="w-44" value={values.show} onChange={(e) => set({ show: e.target.value })}>
              <option value="">Any</option>
              <option value="open">Balance due</option>
              <option value="overdue">Overdue</option>
            </Select>
          </div>
          {can('clients:read') ? (
            <div className="grid w-full gap-1 sm:w-60">
              <Label htmlFor="inv-client" className="text-xs text-muted-foreground">
                Client
              </Label>
              <EntityPicker id="inv-client" value={values.client} selectedLabel={values.clientName || undefined} useOptions={useClientPickerOptions} onChange={(o) => set({ client: o?.id ?? null, clientName: o?.label ?? null })} placeholder="All clients" />
            </div>
          ) : null}
          {filtered ? (
            <Button variant="ghost" size="sm" className="h-9" onClick={() => set({ status: null, client: null, clientName: null, show: null, q: null })}>
              Clear filters
            </Button>
          ) : null}
        </div>
        {list.isPending ? (
          <LoadingRows rows={5} />
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        ) : list.data.data.length === 0 ? (
          <EmptyState
            icon={<FileText />}
            title={filtered ? 'No invoices match these filters' : 'No invoices yet'}
            description={filtered ? undefined : 'Start a draft for a client; their unbilled time and expenses are added for you.'}
            action={
              !filtered && manage ? (
                <Button onClick={() => setCreating(true)}>
                  <Plus /> New invoice
                </Button>
              ) : undefined
            }
            className="border-t"
          />
        ) : (
          <div className="border-t">
            <InvoiceTable rows={list.data.data} dim={list.isPlaceholderData} />
            <Pagination meta={list.data.meta} onPage={(p) => set({ page: p })} />
          </div>
        )}
      </Card>

      {creating ? <NewInvoiceDialog onClose={() => setCreating(false)} /> : null}
    </>
  );
}

// ============================================================================ Summary

type FilterPatch = Partial<Record<(typeof FILTERS)[number], string | null>>;

function SummaryPanels({ s, onFilter, onNew }: { s: BillingSummary; onFilter: (patch: FilterPatch) => void; onNew?: () => void }) {
  const { can } = useAuth();
  const unbilled = wireToPaise(s.unbilledTime) + wireToPaise(s.unbilledExpenses) > 0;
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          label="Outstanding"
          value={inr(s.outstanding)}
          icon={<Wallet />}
          note={`${s.openInvoices} open invoice${s.openInvoices === 1 ? '' : 's'}`}
          onClick={() => onFilter({ show: 'open', status: null })}
          actionLabel="Show invoices with a balance due"
        />
        <Kpi
          label="Overdue"
          value={inr(s.overdue)}
          icon={<AlertTriangle />}
          danger={positive(s.overdue)}
          note={s.overdueInvoices ? `${s.overdueInvoices} past the due date` : 'Nothing overdue'}
          onClick={() => onFilter({ show: 'overdue', status: null })}
          actionLabel="Show overdue invoices"
        />
        <Kpi label={`Collected · FY ${s.financialYear}`} value={inr(s.collectedThisYear)} icon={<IndianRupee />} note={`${inr(s.collectedThisMonth)} this month · ${inr(s.invoicedThisYear)} invoiced`} />
        <Kpi
          label="Drafts"
          value={String(s.draftInvoices)}
          icon={<FileText />}
          note={s.draftInvoices ? 'Not yet issued' : 'No drafts waiting'}
          onClick={() => onFilter({ status: 'DRAFT', show: null })}
          actionLabel="Show draft invoices"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Collections by month</CardTitle>
            <CardDescription>Payments received in FY {s.financialYear}, April to March</CardDescription>
          </CardHeader>
          <CardContent>
            <CollectionsChart months={s.monthlyCollections} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Receivables ageing</CardTitle>
            <CardDescription>Balance due on issued invoices, by days past the due date</CardDescription>
          </CardHeader>
          <CardContent>
            <Aging s={s} />
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Largest balances</CardTitle>
            <CardDescription>Clients with the most outstanding</CardDescription>
          </CardHeader>
          <CardContent className="px-0">
            {s.topDebtors.length === 0 ? (
              <EmptyState title="No outstanding balances" description="Every issued invoice is paid." className="py-8" />
            ) : (
              <table className="w-full text-sm">
                <caption className="sr-only">Clients with the largest outstanding balances</caption>
                <thead className="border-y bg-muted/40 text-xs text-muted-foreground uppercase">
                  <tr>
                    <th scope="col" className="px-5 py-2 text-left font-medium tracking-wide">
                      Client
                    </th>
                    <th scope="col" className="px-3 py-2 text-right font-medium tracking-wide">
                      Outstanding
                    </th>
                    <th scope="col" className="px-5 py-2 text-right font-medium tracking-wide">
                      Of which overdue
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {s.topDebtors.map((d) => (
                    <tr key={d.clientId}>
                      <th scope="row" className="px-5 py-2.5 text-left font-medium">
                        {can('clients:read') ? (
                          <Link to={`/clients/${d.clientId}`} className="hover:underline">
                            {d.name}
                          </Link>
                        ) : (
                          d.name
                        )}
                      </th>
                      <td className="px-3 py-2.5 text-right tabular-nums">{inr(d.outstanding)}</td>
                      <td className={cn('px-5 py-2.5 text-right tabular-nums', positive(d.overdue) ? 'font-medium text-destructive' : 'text-muted-foreground')}>{inr(d.overdue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Ready to bill</CardTitle>
            <CardDescription>Billable work not yet on any invoice</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            <dl className="grid gap-2 text-sm">
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-muted-foreground">Time{s.unbilledTimeMinutes ? ` (${durationLabel(s.unbilledTimeMinutes)})` : ''}</dt>
                <dd className="font-medium tabular-nums">{inr(s.unbilledTime)}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-muted-foreground">Expenses</dt>
                <dd className="font-medium tabular-nums">{inr(s.unbilledExpenses)}</dd>
              </div>
            </dl>
            {s.unbilledTimeMinutes > 0 && !positive(s.unbilledTime) ? (
              <p className="text-xs text-muted-foreground">Some time has no rate yet: set a default hourly rate in billing settings.</p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" asChild>
                <Link to="/time">Review</Link>
              </Button>
              {onNew && unbilled ? (
                <Button size="sm" onClick={onNew}>
                  <Plus /> Invoice it
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Kpi({ label, value, icon, note, danger, onClick, actionLabel }: { label: string; value: string; icon: ReactNode; note?: string; danger?: boolean; onClick?: () => void; actionLabel?: string }) {
  const body = (
    <>
      <div className="flex items-center justify-between text-muted-foreground [&_svg]:size-4">
        <span className="text-xs font-medium">{label}</span>
        {icon}
      </div>
      <p className={cn('mt-2 font-serif text-2xl font-semibold tabular-nums sm:text-3xl', danger && 'text-destructive')}>{value}</p>
      {note ? <p className="mt-1 text-xs text-muted-foreground">{note}</p> : null}
    </>
  );
  const cls = 'rounded-xl border bg-card p-4 text-left shadow-xs';
  return onClick ? (
    <button type="button" onClick={onClick} title={actionLabel} className={cn(cls, 'transition-colors hover:border-primary/40 focus-visible:outline-2 focus-visible:outline-ring')}>
      {body}
      {actionLabel ? <span className="sr-only">. {actionLabel}</span> : null}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

const AGING_ROWS: { key: keyof BillingSummary['aging']; label: string; bar: string }[] = [
  { key: 'notYetDue', label: 'Not yet due', bar: 'bg-primary' },
  { key: 'days1to30', label: '1–30 days', bar: 'bg-warning' },
  { key: 'days31to60', label: '31–60 days', bar: 'bg-warning' },
  { key: 'days61to90', label: '61–90 days', bar: 'bg-destructive/70' },
  { key: 'over90', label: 'Over 90 days', bar: 'bg-destructive' },
];

/** One bar per bucket, the amount printed beside it (no colour-only encoding). */
function Aging({ s }: { s: BillingSummary }) {
  const values = AGING_ROWS.map((r) => wireToPaise(s.aging[r.key]));
  const max = Math.max(1, ...values);
  if (values.every((v) => v === 0)) return <p className="text-sm text-muted-foreground">Nothing outstanding.</p>;
  return (
    <table className="w-full text-sm">
      <caption className="sr-only">Outstanding balance by days past due</caption>
      <thead className="sr-only">
        <tr>
          <th scope="col">Days past due</th>
          <th scope="col">Share</th>
          <th scope="col">Amount</th>
        </tr>
      </thead>
      <tbody>
        {AGING_ROWS.map((r, i) => (
          <tr key={r.key}>
            <th scope="row" className="w-24 py-1.5 pr-2 text-left font-normal whitespace-nowrap text-muted-foreground">
              {r.label}
            </th>
            <td className="py-1.5" aria-hidden>
              <span className="block h-2 rounded-full bg-muted">
                <span className={cn('block h-2 rounded-full', r.bar)} style={{ width: `${(values[i]! / max) * 100}%` }} />
              </span>
            </td>
            <td className="w-28 py-1.5 pl-2 text-right font-medium whitespace-nowrap tabular-nums">{inr(s.aging[r.key])}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const MONTH = new Intl.DateTimeFormat('en-IN', { month: 'short', timeZone: 'UTC' });
const MONTH_YEAR = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const COMPACT = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1 });

function CollectionsChart({ months }: { months: BillingSummary['monthlyCollections'] }) {
  const rows = months.map((m) => {
    const at = new Date(`${m.month}-01T00:00:00Z`);
    return { month: m.month, label: MONTH.format(at), full: MONTH_YEAR.format(at), rupees: wireToPaise(m.amount) / 100, amount: m.amount };
  });
  const total = rows.reduce((sum, r) => sum + wireToPaise(r.amount), 0);
  if (total === 0) return <EmptyState title="No payments received yet this year" description="Record payments on issued invoices to see collections here." className="py-8" />;
  return (
    <figure>
      <div className="h-56" role="img" aria-label={`Collections by month: ${formatINR(total)} received this financial year. A table follows.`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 4, right: 4, bottom: 0, left: 4 }} barCategoryGap={6}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="label" tickLine={false} axisLine={false} interval={0} tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} />
            <YAxis width={56} tickLine={false} axisLine={false} tickFormatter={(v: number) => COMPACT.format(v)} tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} />
            <Tooltip
              cursor={{ fill: 'var(--muted)' }}
              content={({ active, payload }) => {
                const row = active ? (payload?.[0]?.payload as (typeof rows)[number] | undefined) : undefined;
                return row ? (
                  <div className="rounded-md border bg-popover px-3 py-2 text-xs shadow-md">
                    <p className="font-medium">{row.full}</p>
                    <p className="text-muted-foreground tabular-nums">{inr(row.amount)} received</p>
                  </div>
                ) : null;
              }}
            />
            <Bar dataKey="rupees" name="Collected" fill="var(--primary)" radius={[4, 4, 0, 0]} maxBarSize={32} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-2 text-xs text-muted-foreground">
        <summary className="cursor-pointer select-none">View as table</summary>
        <table className="mt-2 w-full">
          <thead className="sr-only">
            <tr>
              <th scope="col">Month</th>
              <th scope="col">Collected</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.month} className="border-b last:border-0">
                <th scope="row" className="py-1 text-left font-normal">
                  {r.full}
                </th>
                <td className="py-1 text-right text-foreground tabular-nums">{inr(r.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

function SummarySkeleton() {
  return (
    <div className="grid gap-4" aria-busy aria-label="Loading billing summary">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-xl" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Skeleton className="h-72 rounded-xl lg:col-span-2" />
        <Skeleton className="h-72 rounded-xl" />
      </div>
    </div>
  );
}
