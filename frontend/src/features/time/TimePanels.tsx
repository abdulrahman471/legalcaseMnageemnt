import { EXPENSE_CATEGORY_LABELS, type ExpenseCategory } from '@lexflow/shared';
import { Clock, Lock, Pencil, Plus, Receipt, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { ConfirmDialog, EmptyState, ErrorState, LoadingRows, Pagination } from '@/components/common';
import { EnumOptions } from '@/components/domain';
import { EntityPicker } from '@/components/EntityPicker';
import { Button } from '@/components/ui/button';
import { Checkbox, Input, Label, Select } from '@/components/ui/form-controls';
import { Badge, Card, CardDescription, CardHeader, CardTitle, Table, TBody, TD, TH, THead, TR } from '@/components/ui/surfaces';
import { formatDay, formatHm, inr, serverMessage } from '@/features/billing/format';
import { useCasePickerOptions } from '@/features/cases/api';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/utils';
import { useDeleteExpense, useDeleteTimeEntry, useExpenses, useTimeEntries, type BilledOn, type Expense, type TimeEntry, type TimeListParams } from './api';
import { ExpenseDialog, TimeEntryDialog, type MatterRef } from './TimeDialogs';

const PAGE_SIZE = 25;

// ============================================================================ Filters

interface Filters {
  matter: MatterRef | null;
  from: string;
  to: string;
  billable: '' | 'true' | 'false';
  unbilled: boolean;
  mine: boolean;
  category: ExpenseCategory | '';
}

const EMPTY: Filters = { matter: null, from: '', to: '', billable: '', unbilled: false, mine: false, category: '' };

function useFilters(fixedCase?: MatterRef) {
  const [page, setPage] = useState(1);
  const [f, setF] = useState<Filters>(EMPTY);
  const set = (patch: Partial<Filters>) => {
    setF((prev) => ({ ...prev, ...patch }));
    setPage(1);
  };
  const params: TimeListParams = {
    page,
    limit: PAGE_SIZE,
    caseId: fixedCase?.id ?? f.matter?.id,
    from: f.from,
    to: f.to,
    billable: f.billable === '' ? undefined : f.billable === 'true',
    unbilled: f.unbilled,
    mine: f.mine,
    category: f.category,
  };
  const active = JSON.stringify({ ...f, matter: f.matter?.id ?? null }) !== JSON.stringify({ ...EMPTY, matter: null });
  return { f, set, page, setPage, params, active, reset: () => (setF(EMPTY), setPage(1)) };
}

function FilterBar({ filters, fixedCase, kind }: { filters: ReturnType<typeof useFilters>; fixedCase?: MatterRef; kind: 'time' | 'expense' }) {
  const { can } = useAuth();
  const { f, set, active, reset } = filters;
  const id = kind === 'time' ? 'tf' : 'ef';
  return (
    <div className="flex flex-wrap items-end gap-3 border-t px-4 py-3 sm:px-5" role="group" aria-label="Filters">
      {!fixedCase ? (
        <div className="grid w-full gap-1 sm:w-64">
          <Label htmlFor={`${id}-case`} className="text-xs text-muted-foreground">
            Matter
          </Label>
          <EntityPicker id={`${id}-case`} value={f.matter?.id} selectedLabel={f.matter?.label} useOptions={useCasePickerOptions} onChange={(o) => set({ matter: o ? { id: o.id, label: o.label } : null })} placeholder="All matters" />
        </div>
      ) : null}
      <div className="grid gap-1">
        <Label htmlFor={`${id}-from`} className="text-xs text-muted-foreground">
          From
        </Label>
        <Input id={`${id}-from`} type="date" className="w-40" value={f.from} max={f.to || undefined} onChange={(e) => set({ from: e.target.value })} />
      </div>
      <div className="grid gap-1">
        <Label htmlFor={`${id}-to`} className="text-xs text-muted-foreground">
          To
        </Label>
        <Input id={`${id}-to`} type="date" className="w-40" value={f.to} min={f.from || undefined} onChange={(e) => set({ to: e.target.value })} />
      </div>
      <div className="grid gap-1">
        <Label htmlFor={`${id}-billable`} className="text-xs text-muted-foreground">
          Billing
        </Label>
        <Select id={`${id}-billable`} className="w-40" value={f.billable} onChange={(e) => set({ billable: e.target.value as Filters['billable'] })}>
          <option value="">Billable and not</option>
          <option value="true">Billable only</option>
          <option value="false">Non-billable only</option>
        </Select>
      </div>
      {kind === 'expense' ? (
        <div className="grid gap-1">
          <Label htmlFor={`${id}-category`} className="text-xs text-muted-foreground">
            Category
          </Label>
          <Select id={`${id}-category`} className="w-48" value={f.category} onChange={(e) => set({ category: e.target.value as ExpenseCategory | '' })}>
            <EnumOptions labels={EXPENSE_CATEGORY_LABELS} placeholder="All categories" />
          </Select>
        </div>
      ) : null}
      <div className="flex h-9 items-center gap-4">
        <Label className="flex items-center gap-2 font-normal">
          <Checkbox checked={f.unbilled} onChange={(e) => set({ unbilled: e.target.checked })} /> Not yet invoiced
        </Label>
        {can('billing:read') ? (
          <Label className="flex items-center gap-2 font-normal">
            <Checkbox checked={f.mine} onChange={(e) => set({ mine: e.target.checked })} /> Mine only
          </Label>
        ) : null}
        {active ? (
          <Button variant="ghost" size="sm" onClick={reset}>
            Clear
          </Button>
        ) : null}
      </div>
    </div>
  );
}

// ============================================================================ Shared bits

function Totals({ items }: { items: { label: string; value: string; note?: string }[] }) {
  return (
    <dl className={cn('grid gap-px border-t bg-border', items.length === 3 ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-4')}>
      {items.map((i) => (
        <div key={i.label} className="bg-card px-4 py-3 sm:px-5">
          <dt className="text-xs text-muted-foreground">{i.label}</dt>
          <dd className="mt-0.5 text-lg font-semibold tabular-nums">{i.value}</dd>
          {i.note ? <dd className="text-xs text-muted-foreground">{i.note}</dd> : null}
        </div>
      ))}
    </dl>
  );
}

/** Billing state of a row: invoiced (with a link for billing readers), unbilled, or non-billable. */
function BilledState({ billable, invoice }: { billable: boolean; invoice: BilledOn | null }) {
  const { can } = useAuth();
  if (invoice) {
    const label = invoice.number ?? 'Draft invoice';
    return (
      <span className="inline-flex flex-col gap-0.5">
        <Badge tone={invoice.status === 'DRAFT' ? 'gold' : 'success'}>{invoice.status === 'DRAFT' ? 'On a draft' : 'Invoiced'}</Badge>
        {can('billing:read') ? (
          <Link to={`/billing/invoices/${invoice.id}`} className="text-xs font-medium text-primary hover:underline">
            {label}
          </Link>
        ) : (
          <span className="text-xs text-muted-foreground">{label}</span>
        )}
      </span>
    );
  }
  return billable ? <Badge tone="warning">Unbilled</Badge> : <Badge tone="neutral">Non-billable</Badge>;
}

function RowActions({ canEdit, invoiced, label, onEdit, onDelete }: { canEdit: boolean; invoiced: boolean; label: string; onEdit: () => void; onDelete: () => void }) {
  if (canEdit)
    return (
      <div className="flex justify-end gap-1">
        <Button variant="ghost" size="icon-sm" aria-label={`Edit ${label}`} onClick={onEdit}>
          <Pencil />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label={`Delete ${label}`} onClick={onDelete}>
          <Trash2 />
        </Button>
      </div>
    );
  if (invoiced)
    return (
      <span className="flex justify-end text-muted-foreground" title="On an invoice: read-only">
        <Lock className="size-4" aria-hidden />
        <span className="sr-only">On an invoice, read-only</span>
      </span>
    );
  return null;
}

function PanelCard({ title, description, action, children }: { title: string; description?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-2">
        <div className="grid gap-1">
          <CardTitle>{title}</CardTitle>
          {description ? <CardDescription>{description}</CardDescription> : null}
        </div>
        {action}
      </CardHeader>
      {children}
    </Card>
  );
}

// ============================================================================ Time

/** Timesheet: filters, totals over every matching row, and the entries (editable while unbilled). */
export function TimeEntriesPanel({ fixedCase, canLog, title = 'Time' }: { fixedCase?: MatterRef; canLog: boolean; title?: string }) {
  const { can } = useAuth();
  const filters = useFilters(fixedCase);
  const q = useTimeEntries(filters.params);
  const del = useDeleteTimeEntry();
  const [editing, setEditing] = useState<TimeEntry | 'new' | null>(null);
  const [deleting, setDeleting] = useState<TimeEntry | null>(null);
  const totals = q.data?.meta?.totals;
  const firmWide = can('billing:read');

  return (
    <PanelCard
      title={title}
      description={firmWide ? 'Time logged by the firm on matters you can open.' : 'Your own time. Billing staff see the whole firm\'s.'}
      action={
        canLog ? (
          <Button size="sm" onClick={() => setEditing('new')}>
            <Plus /> Log time
          </Button>
        ) : null
      }
    >
      <FilterBar filters={filters} fixedCase={fixedCase} kind="time" />
      {totals ? (
        <Totals
          items={[
            { label: 'Total time', value: formatHm(totals.minutes), note: 'hours:minutes' },
            { label: 'Billable time', value: formatHm(totals.billableMinutes) },
            { label: 'Billable value', value: inr(totals.billableAmount) },
            { label: 'Not yet invoiced', value: inr(totals.unbilledAmount) },
          ]}
        />
      ) : null}
      {q.isPending ? (
        <LoadingRows rows={4} />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : q.data.data.length === 0 ? (
        <EmptyState
          icon={<Clock />}
          title={filters.active ? 'No time matches these filters' : 'No time logged yet'}
          description={canLog ? 'Log drafting, research, conferences and appearances so they can be billed.' : undefined}
          className="border-t py-10"
        />
      ) : (
        <div className={cn('border-t', q.isPlaceholderData && 'opacity-60')}>
          <Table>
            <THead>
              <TR>
                <TH>Date</TH>
                {!fixedCase ? <TH>Matter</TH> : null}
                <TH className="hidden md:table-cell">By</TH>
                <TH>Work done</TH>
                <TH className="text-right">Time</TH>
                <TH className="text-right">Value</TH>
                <TH>Billing</TH>
                <TH>
                  <span className="sr-only">Actions</span>
                </TH>
              </TR>
            </THead>
            <TBody>
              {q.data.data.map((t) => (
                <TR key={t.id}>
                  <TD className="whitespace-nowrap">{formatDay(t.workDate)}</TD>
                  {!fixedCase ? (
                    <TD>
                      <Link to={`/cases/${t.case.id}?tab=billing`} className="font-medium hover:underline">
                        {t.case.caseRef}
                      </Link>
                      <div className="max-w-48 truncate text-xs text-muted-foreground">{t.case.title}</div>
                    </TD>
                  ) : null}
                  <TD className="hidden whitespace-nowrap md:table-cell">{t.user.fullName}</TD>
                  <TD className="max-w-sm">
                    <p className="line-clamp-2 text-sm">{t.description}</p>
                  </TD>
                  <TD className="text-right font-medium tabular-nums">{formatHm(t.minutes)}</TD>
                  <TD className="text-right whitespace-nowrap tabular-nums">
                    {!t.billable ? (
                      <span className="text-muted-foreground">—</span>
                    ) : t.amount ? (
                      <>
                        {inr(t.amount)}
                        <div className="text-xs text-muted-foreground">@ {inr(t.effectiveRate)}/h</div>
                      </>
                    ) : (
                      <span className="text-xs text-muted-foreground">No rate set</span>
                    )}
                  </TD>
                  <TD>
                    <BilledState billable={t.billable} invoice={t.invoice} />
                  </TD>
                  <TD className="w-0">
                    <RowActions canEdit={t.canEdit} invoiced={!!t.invoice} label={`time entry of ${formatDay(t.workDate)}`} onEdit={() => setEditing(t)} onDelete={() => setDeleting(t)} />
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
          <Pagination meta={q.data.meta} onPage={filters.setPage} />
        </div>
      )}
      {editing ? <TimeEntryDialog entry={editing === 'new' ? null : editing} fixedCase={fixedCase} onClose={() => setEditing(null)} /> : null}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete this time entry?"
        description={deleting ? `${formatHm(deleting.minutes)} on ${formatDay(deleting.workDate)}: ${deleting.description}` : undefined}
        confirmLabel="Delete"
        destructive
        loading={del.isPending}
        onConfirm={() =>
          deleting &&
          del.mutate(deleting.id, {
            onSuccess: () => (toast.success('Time entry deleted'), setDeleting(null)),
            onError: (e) => (toast.error(serverMessage(e, 'Could not delete')), setDeleting(null)),
          })
        }
      />
    </PanelCard>
  );
}

// ============================================================================ Expenses

export function ExpensesPanel({ fixedCase, canLog, title = 'Expenses' }: { fixedCase?: MatterRef; canLog: boolean; title?: string }) {
  const { can } = useAuth();
  const filters = useFilters(fixedCase);
  const q = useExpenses(filters.params);
  const del = useDeleteExpense();
  const [editing, setEditing] = useState<Expense | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Expense | null>(null);
  const totals = q.data?.meta?.totals;

  return (
    <PanelCard
      title={title}
      description={can('billing:read') ? 'Court fees, stamp paper, travel and other costs on matters you can open.' : 'Costs you incurred. Billing staff see the whole firm\'s.'}
      action={
        canLog ? (
          <Button size="sm" onClick={() => setEditing('new')}>
            <Plus /> Record expense
          </Button>
        ) : null
      }
    >
      <FilterBar filters={filters} fixedCase={fixedCase} kind="expense" />
      {totals ? (
        <Totals
          items={[
            { label: 'Total', value: inr(totals.amount) },
            { label: 'Recoverable', value: inr(totals.billableAmount) },
            { label: 'Not yet invoiced', value: inr(totals.unbilledAmount) },
          ]}
        />
      ) : null}
      {q.isPending ? (
        <LoadingRows rows={4} />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : q.data.data.length === 0 ? (
        <EmptyState
          icon={<Receipt />}
          title={filters.active ? 'No expenses match these filters' : 'No expenses recorded yet'}
          description={canLog ? 'Record court fees, stamp paper, certified copies and travel so they are recovered on the next invoice.' : undefined}
          className="border-t py-10"
        />
      ) : (
        <div className={cn('border-t', q.isPlaceholderData && 'opacity-60')}>
          <Table>
            <THead>
              <TR>
                <TH>Date</TH>
                {!fixedCase ? <TH>Matter</TH> : null}
                <TH className="hidden md:table-cell">By</TH>
                <TH>Expense</TH>
                <TH className="text-right">Amount</TH>
                <TH>Billing</TH>
                <TH>
                  <span className="sr-only">Actions</span>
                </TH>
              </TR>
            </THead>
            <TBody>
              {q.data.data.map((x) => (
                <TR key={x.id}>
                  <TD className="whitespace-nowrap">{formatDay(x.incurredOn)}</TD>
                  {!fixedCase ? (
                    <TD>
                      <Link to={`/cases/${x.case.id}?tab=billing`} className="font-medium hover:underline">
                        {x.case.caseRef}
                      </Link>
                      <div className="max-w-48 truncate text-xs text-muted-foreground">{x.case.title}</div>
                    </TD>
                  ) : null}
                  <TD className="hidden whitespace-nowrap md:table-cell">{x.incurredBy.fullName}</TD>
                  <TD className="max-w-sm">
                    <p className="text-xs text-muted-foreground">{EXPENSE_CATEGORY_LABELS[x.category]}</p>
                    <p className="line-clamp-2 text-sm">{x.description}</p>
                  </TD>
                  <TD className="text-right font-medium whitespace-nowrap tabular-nums">{inr(x.amount)}</TD>
                  <TD>
                    <BilledState billable={x.billable} invoice={x.invoice} />
                  </TD>
                  <TD className="w-0">
                    <RowActions canEdit={x.canEdit} invoiced={!!x.invoice} label={`expense of ${formatDay(x.incurredOn)}`} onEdit={() => setEditing(x)} onDelete={() => setDeleting(x)} />
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
          <Pagination meta={q.data.meta} onPage={filters.setPage} />
        </div>
      )}
      {editing ? <ExpenseDialog expense={editing === 'new' ? null : editing} fixedCase={fixedCase} onClose={() => setEditing(null)} /> : null}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete this expense?"
        description={deleting ? `${inr(deleting.amount)} on ${formatDay(deleting.incurredOn)}: ${deleting.description}` : undefined}
        confirmLabel="Delete"
        destructive
        loading={del.isPending}
        onConfirm={() =>
          deleting &&
          del.mutate(deleting.id, {
            onSuccess: () => (toast.success('Expense deleted'), setDeleting(null)),
            onError: (e) => (toast.error(serverMessage(e, 'Could not delete')), setDeleting(null)),
          })
        }
      />
    </PanelCard>
  );
}
