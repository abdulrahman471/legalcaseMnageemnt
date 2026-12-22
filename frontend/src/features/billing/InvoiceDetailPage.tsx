import { formatINR, INVOICE_TAX_MODE_LABELS, PAYMENT_METHOD_LABELS } from '@lexflow/shared';
import { AlertTriangle, Ban, FilePlus2, Info, ListPlus, Pencil, Printer, Send, Trash2, Wallet, XCircle } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import { ConfirmDialog, Detail, EmptyState, ErrorState, LoadingRows, PageHeader } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Table, TBody, TD, TH, THead, TR } from '@/components/ui/surfaces';
import { useAuth } from '@/lib/auth';
import { cn, formatDate, formatDateTime } from '@/lib/utils';
import { useBillingSettings, useInvoice, useRemoveLine, type Invoice, type InvoiceLine, type Payment } from './api';
import { formatDay, inr, positive, serverMessage, trimDecimal } from './format';
import { InvoiceStatusBadge, TAX_MODE_SHORT } from './InvoiceBits';
import { CancelInvoiceDialog, EditInvoiceDialog, IssueDialog, LineDialog, PaymentDialog, UnbilledDialog, VoidPaymentDialog } from './InvoiceDialogs';
import { documentTitle, InvoicePrint, taxBreakup } from './InvoicePrint';

export function InvoiceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const q = useInvoice(id);
  if (q.isPending) return <LoadingRows rows={10} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  return <InvoiceView inv={q.data} />;
}

type DialogKind = 'edit' | 'line' | 'unbilled' | 'issue' | 'cancel' | 'payment';

function InvoiceView({ inv }: { inv: Invoice }) {
  const { can } = useAuth();
  const manage = can('billing:manage');
  const settings = useBillingSettings();
  const draft = inv.status === 'DRAFT';
  const payable = inv.status === 'ISSUED' || inv.status === 'PARTIALLY_PAID';
  const editable = draft && manage;
  const [dialog, setDialog] = useState<DialogKind | null>(null);
  const [line, setLine] = useState<InvoiceLine | null>(null);
  const [removing, setRemoving] = useState<InvoiceLine | null>(null);
  const [voiding, setVoiding] = useState<Payment | null>(null);
  const remove = useRemoveLine(inv.id);
  const title = inv.number ?? (inv.status === 'CANCELLED' ? 'Discarded draft' : 'Draft invoice');

  return (
    <>
      <div className="print:hidden">
        <nav className="mb-2 text-sm text-muted-foreground" aria-label="Breadcrumb">
          <Link to="/billing" className="hover:underline">
            Billing
          </Link>{' '}
          / <span className="text-foreground">{title}</span>
        </nav>
        <PageHeader
          title={title}
          description={
            <span className="inline-flex flex-wrap items-center gap-2">
              <InvoiceStatusBadge status={inv.status} isOverdue={inv.isOverdue} daysOverdue={inv.daysOverdue} />
              <span>{documentTitle(inv)}</span>
              <span aria-hidden>·</span>
              <span>{inv.client.name}</span>
              {inv.case ? (
                <>
                  <span aria-hidden>·</span>
                  <Link to={`/cases/${inv.case.id}?tab=billing`} className="hover:underline">
                    {inv.case.caseRef}
                  </Link>
                </>
              ) : null}
            </span>
          }
          actions={
            <>
              <Button variant="outline" onClick={() => window.print()}>
                <Printer /> Print / PDF
              </Button>
              {editable ? (
                <>
                  <Button variant="outline" onClick={() => setDialog('cancel')}>
                    <Trash2 /> Discard
                  </Button>
                  <Button onClick={() => setDialog('issue')} disabled={inv.lines.length === 0} title={inv.lines.length === 0 ? 'Add at least one line first' : undefined}>
                    <Send /> Issue invoice
                  </Button>
                </>
              ) : null}
              {manage && !draft && inv.status !== 'CANCELLED' ? (
                <Button variant="outline" onClick={() => setDialog('cancel')}>
                  <Ban /> Cancel invoice
                </Button>
              ) : null}
              {manage && payable ? (
                <Button onClick={() => setDialog('payment')}>
                  <Wallet /> Record payment
                </Button>
              ) : null}
            </>
          }
        />

        <Banners inv={inv} />

        <div className="grid gap-4 lg:grid-cols-3">
          <div className="grid content-start gap-4 lg:col-span-2">
            <Card>
              <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
                <CardTitle>Lines</CardTitle>
                {editable ? (
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => setDialog('unbilled')}>
                      <ListPlus /> Add unbilled work
                    </Button>
                    <Button size="sm" onClick={() => (setLine(null), setDialog('line'))}>
                      <FilePlus2 /> Add line
                    </Button>
                  </div>
                ) : null}
              </CardHeader>
              {inv.lines.length === 0 ? (
                <EmptyState
                  title="No lines yet"
                  description={editable ? 'Add unbilled time and expenses, or a fee line such as an appearance fee.' : undefined}
                  className="border-t py-10"
                />
              ) : (
                <div className="border-t">
                  <LinesTable inv={inv} editable={editable} onEdit={(l) => (setLine(l), setDialog('line'))} onRemove={setRemoving} />
                </div>
              )}
              <TotalsBlock inv={inv} />
            </Card>

            {inv.payments.length || payable || inv.status === 'PAID' ? <PaymentsCard inv={inv} canVoid={manage && inv.status !== 'CANCELLED'} onVoid={setVoiding} /> : null}
          </div>

          <div className="grid content-start gap-4">
            <Card>
              <CardHeader className="flex-row items-center justify-between">
                <CardTitle>Bill to</CardTitle>
                {editable ? (
                  <Button size="sm" variant="ghost" onClick={() => setDialog('edit')}>
                    <Pencil /> Edit
                  </Button>
                ) : null}
              </CardHeader>
              <CardContent>
                <dl className="grid gap-3">
                  <Detail label="Client">
                    {can('clients:read') ? (
                      <Link to={`/clients/${inv.client.id}`} className="font-medium hover:underline">
                        {inv.client.name}
                      </Link>
                    ) : (
                      <span className="font-medium">{inv.client.name}</span>
                    )}
                  </Detail>
                  <Detail label="GSTIN">{inv.clientGstin ? <span className="font-mono">{inv.clientGstin}</span> : 'Unregistered'}</Detail>
                  <Detail label="Address">{[inv.client.address, inv.client.city, inv.client.state, inv.client.pincode].filter(Boolean).join(', ') || null}</Detail>
                  <Detail label="Place of supply">{inv.placeOfSupply}</Detail>
                  <Detail label="GST treatment">
                    {INVOICE_TAX_MODE_LABELS[inv.taxMode]}
                    {draft && inv.taxMode !== inv.suggestedTaxMode ? <span className="block text-xs text-muted-foreground">Suggested: {TAX_MODE_SHORT[inv.suggestedTaxMode]}</span> : null}
                  </Detail>
                  {inv.notes ? (
                    <Detail label="Notes">
                      <span className="whitespace-pre-line">{inv.notes}</span>
                    </Detail>
                  ) : null}
                </dl>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Dates</CardTitle>
              </CardHeader>
              <CardContent>
                <dl className="grid grid-cols-2 gap-3">
                  <Detail label="Issued">{formatDay(inv.issueDate, 'Not yet')}</Detail>
                  <Detail label="Due">
                    <span className={cn(inv.isOverdue && 'font-medium text-destructive')}>{formatDay(inv.dueDate, '—')}</span>
                  </Detail>
                  <Detail label="Drafted by">
                    {inv.createdBy.fullName}
                    <span className="block text-xs text-muted-foreground">{formatDate(inv.createdAt)}</span>
                  </Detail>
                  {inv.issuedBy ? (
                    <Detail label="Issued by">
                      {inv.issuedBy.fullName}
                      <span className="block text-xs text-muted-foreground">{formatDateTime(inv.issuedAt)}</span>
                    </Detail>
                  ) : null}
                </dl>
              </CardContent>
            </Card>

            <SellerCard inv={inv} />
          </div>
        </div>
      </div>

      <InvoicePrint inv={inv} />

      {dialog === 'edit' ? <EditInvoiceDialog inv={inv} onClose={() => setDialog(null)} /> : null}
      {dialog === 'line' ? <LineDialog inv={inv} line={line} settings={settings.data} onClose={() => setDialog(null)} /> : null}
      {dialog === 'unbilled' ? <UnbilledDialog inv={inv} onClose={() => setDialog(null)} /> : null}
      {dialog === 'issue' ? <IssueDialog inv={inv} settings={settings.data} onClose={() => setDialog(null)} /> : null}
      {dialog === 'cancel' ? <CancelInvoiceDialog inv={inv} onClose={() => setDialog(null)} /> : null}
      {dialog === 'payment' ? <PaymentDialog inv={inv} onClose={() => setDialog(null)} /> : null}
      {voiding ? <VoidPaymentDialog payment={voiding} onClose={() => setVoiding(null)} /> : null}
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title="Remove this line?"
        description={
          removing
            ? `${removing.description}${removing.timeEntryId || removing.expenseId ? ' — its time entry or expense becomes unbilled again.' : ''}`
            : undefined
        }
        confirmLabel="Remove line"
        destructive
        loading={remove.isPending}
        onConfirm={() =>
          removing &&
          remove.mutate(removing.id, {
            onSuccess: () => (toast.success('Line removed'), setRemoving(null)),
            onError: (e) => (toast.error(serverMessage(e, 'Could not remove the line')), setRemoving(null)),
          })
        }
      />
    </>
  );
}

function Banner({ tone, icon, children }: { tone: 'info' | 'danger' | 'muted'; icon: ReactNode; children: ReactNode }) {
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn(
        'mb-4 flex items-start gap-2 rounded-md border px-3 py-2 text-sm [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0',
        tone === 'danger' && 'border-destructive/30 bg-destructive/10 text-destructive',
        tone === 'info' && 'border-primary/20 bg-primary/5',
        tone === 'muted' && 'bg-muted/50 text-muted-foreground',
      )}
    >
      {icon}
      <div>{children}</div>
    </div>
  );
}

function Banners({ inv }: { inv: Invoice }) {
  if (inv.status === 'CANCELLED')
    return (
      <Banner tone="muted" icon={<XCircle />}>
        {inv.number ? 'Cancelled' : 'Discarded'} on {formatDate(inv.cancelledAt)} by {inv.cancelledBy?.fullName ?? '—'}
        {inv.cancelReason ? `: ${inv.cancelReason}` : ''}. {inv.number ? 'It stays on record and its number is not reused.' : ''}
      </Banner>
    );
  if (inv.status === 'DRAFT')
    return (
      <Banner tone="info" icon={<Info />}>
        A draft is not yet an invoice. Issuing it gives it the next number in the financial year and freezes the lines, totals and the firm's details shown on it.
      </Banner>
    );
  if (inv.isOverdue)
    return (
      <Banner tone="danger" icon={<AlertTriangle />}>
        Overdue by {inv.daysOverdue} day{inv.daysOverdue === 1 ? '' : 's'}: {inr(inv.balance)} is still due.
      </Banner>
    );
  return null;
}

const KIND: Record<InvoiceLine['kind'], { label: string; tone: 'outline' | 'neutral' | 'gold' }> = {
  FEE: { label: 'Fee', tone: 'outline' },
  TIME: { label: 'Time', tone: 'neutral' },
  EXPENSE: { label: 'Disbursement', tone: 'gold' },
};

function LinesTable({ inv, editable, onEdit, onRemove }: { inv: Invoice; editable: boolean; onEdit: (l: InvoiceLine) => void; onRemove: (l: InvoiceLine) => void }) {
  const gst = inv.taxMode !== 'NONE';
  return (
    <Table>
      <THead>
        <TR>
          <TH className="w-8">#</TH>
          <TH>Description</TH>
          <TH className="hidden md:table-cell">SAC</TH>
          <TH className="text-right">Qty</TH>
          <TH className="text-right">Rate</TH>
          {gst ? <TH className="hidden text-right sm:table-cell">GST</TH> : null}
          <TH className="text-right">Amount</TH>
          {editable ? (
            <TH>
              <span className="sr-only">Actions</span>
            </TH>
          ) : null}
        </TR>
      </THead>
      <TBody>
        {inv.lines.map((l, i) => (
          <TR key={l.id}>
            <TD className="text-muted-foreground tabular-nums">{i + 1}</TD>
            <TD className="min-w-48">
              <p className="text-sm leading-snug">{l.description}</p>
              <Badge tone={KIND[l.kind].tone} className="mt-1">
                {KIND[l.kind].label}
              </Badge>
            </TD>
            <TD className="hidden font-mono text-xs md:table-cell">{l.sacCode ?? '—'}</TD>
            <TD className="text-right tabular-nums">{trimDecimal(l.quantity)}</TD>
            <TD className="text-right whitespace-nowrap tabular-nums">{inr(l.unitPrice)}</TD>
            {gst ? <TD className="hidden text-right whitespace-nowrap tabular-nums sm:table-cell">{l.taxable && l.gstRate > 0 ? `${trimDecimal(l.gstRate)}%` : 'Exempt'}</TD> : null}
            <TD className="text-right font-medium whitespace-nowrap tabular-nums">{inr(l.amount)}</TD>
            {editable ? (
              <TD className="w-0">
                <div className="flex justify-end gap-1">
                  <Button variant="ghost" size="icon-sm" aria-label={`Edit line ${i + 1}`} onClick={() => onEdit(l)}>
                    <Pencil />
                  </Button>
                  <Button variant="ghost" size="icon-sm" aria-label={`Remove line ${i + 1}`} onClick={() => onRemove(l)}>
                    <Trash2 />
                  </Button>
                </div>
              </TD>
            ) : null}
          </TR>
        ))}
      </TBody>
    </Table>
  );
}

function TotalsBlock({ inv }: { inv: Invoice }) {
  const breakup = taxBreakup(inv);
  const single = breakup.length === 1 ? breakup[0]!.rate : null;
  const at = (r: number | null) => (r === null ? '' : ` @ ${trimDecimal(r)}%`);
  const issued = inv.status === 'ISSUED' || inv.status === 'PARTIALLY_PAID' || inv.status === 'PAID';
  const rows: { label: string; value: string; strong?: boolean; tone?: string }[] = [{ label: 'Subtotal', value: inr(inv.subtotal) }];
  if (inv.taxMode !== 'NONE') rows.push({ label: 'Taxable value', value: inr(inv.taxableAmount) });
  if (inv.taxMode === 'INTRA_STATE') {
    rows.push({ label: `CGST${at(single === null ? null : single / 2)}`, value: inr(inv.cgst) });
    rows.push({ label: `SGST${at(single === null ? null : single / 2)}`, value: inr(inv.sgst) });
  }
  if (inv.taxMode === 'INTER_STATE') rows.push({ label: `IGST${at(single)}`, value: inr(inv.igst) });
  rows.push({ label: 'Total', value: inr(inv.total), strong: true });
  if (issued) {
    rows.push({ label: 'Received', value: inr(inv.amountPaid) });
    rows.push({ label: 'Balance due', value: inr(inv.balance), strong: true, tone: positive(inv.balance) ? (inv.isOverdue ? 'text-destructive' : undefined) : 'text-success' });
  }

  return (
    <div className="flex flex-col gap-3 border-t p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
      <div className="max-w-sm text-sm text-muted-foreground">
        {inv.taxMode === 'REVERSE_CHARGE' ? (
          <p>
            <span className="font-medium text-foreground">Reverse charge.</span> GST of {inr(inv.reverseChargeTax)} on these legal services is payable by the client to the government and is not part
            of the total.
          </p>
        ) : inv.taxMode === 'NONE' ? (
          <p>No GST is charged on this invoice.</p>
        ) : breakup.length > 1 ? (
          <p>GST is worked out per rate: {breakup.map((b) => `${trimDecimal(b.rate)}% on ${formatINR(b.base)}`).join(', ')}.</p>
        ) : null}
      </div>
      <dl className="grid w-full max-w-xs gap-1 self-end text-sm sm:self-auto">
        {rows.map((r) => (
          <div key={r.label} className={cn('flex items-baseline justify-between gap-4', r.strong && 'border-t pt-1.5 text-base font-semibold')}>
            <dt className={r.strong ? undefined : 'text-muted-foreground'}>{r.label}</dt>
            <dd className={cn('tabular-nums', r.tone)}>{r.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function PaymentsCard({ inv, canVoid, onVoid }: { inv: Invoice; canVoid: boolean; onVoid: (p: Payment) => void }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Payments</CardTitle>
        <CardDescription>Each payment gets a receipt number. A mistaken one is voided, never deleted.</CardDescription>
      </CardHeader>
      {inv.payments.length === 0 ? (
        <EmptyState title="No payments yet" className="border-t py-8" />
      ) : (
        <div className="border-t">
          <Table>
            <THead>
              <TR>
                <TH>Receipt</TH>
                <TH>Received</TH>
                <TH className="hidden sm:table-cell">Method</TH>
                <TH className="text-right">Amount</TH>
                <TH className="hidden md:table-cell">Recorded by</TH>
                <TH>
                  <span className="sr-only">Actions</span>
                </TH>
              </TR>
            </THead>
            <TBody>
              {inv.payments.map((p) => (
                <TR key={p.id} className={p.voidedAt ? 'text-muted-foreground' : undefined}>
                  <TD className="whitespace-nowrap">
                    <span className={cn('font-mono text-sm', p.voidedAt && 'line-through')}>{p.receiptNumber}</span>
                    {p.voidedAt ? (
                      <span className="block text-xs">
                        <Badge tone="danger">Void</Badge> {p.voidReason}
                      </span>
                    ) : null}
                  </TD>
                  <TD className="whitespace-nowrap">{formatDay(p.receivedOn)}</TD>
                  <TD className="hidden sm:table-cell">
                    {PAYMENT_METHOD_LABELS[p.method]}
                    {p.reference ? <span className="block text-xs text-muted-foreground">{p.reference}</span> : null}
                  </TD>
                  <TD className={cn('text-right font-medium whitespace-nowrap tabular-nums', p.voidedAt && 'line-through')}>{inr(p.amount)}</TD>
                  <TD className="hidden text-sm md:table-cell">
                    {p.recordedBy.fullName}
                    {p.note ? <span className="block text-xs text-muted-foreground">{p.note}</span> : null}
                  </TD>
                  <TD className="w-0 text-right">
                    {canVoid && !p.voidedAt ? (
                      <Button size="sm" variant="ghost" onClick={() => onVoid(p)} aria-label={`Void receipt ${p.receiptNumber}`}>
                        Void
                      </Button>
                    ) : null}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </div>
      )}
    </Card>
  );
}

function SellerCard({ inv }: { inv: Invoice }) {
  const s = inv.seller;
  const draft = inv.status === 'DRAFT';
  const charging = inv.taxMode === 'INTRA_STATE' || inv.taxMode === 'INTER_STATE';
  return (
    <Card>
      <CardHeader>
        <CardTitle>From</CardTitle>
        <CardDescription>{draft ? 'From billing settings now; frozen on the invoice when it is issued.' : 'As printed on the issued invoice.'}</CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="grid gap-3">
          <Detail label="Firm">
            {s.name}
            {s.legalName && s.legalName !== s.name ? <span className="block text-xs text-muted-foreground">{s.legalName}</span> : null}
          </Detail>
          <Detail label="GSTIN">{s.gstRegistered && s.gstin ? <span className="font-mono">{s.gstin}</span> : 'Not registered'}</Detail>
          <Detail label="Address">{[s.address, s.city, s.state].filter(Boolean).join(', ') || null}</Detail>
          {s.sacCode ? <Detail label="Default SAC">{s.sacCode}</Detail> : null}
        </dl>
        {draft && charging && !(s.gstRegistered && s.gstin) ? (
          <p role="status" className="mt-3 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs">
            This draft charges GST but the firm has no GSTIN in billing settings. Add it before issuing, or change the GST treatment.
          </p>
        ) : null}
        {draft && sellerIncomplete(s) ? (
          <Link to="/settings/billing" className="mt-3 inline-block text-xs text-primary hover:underline">
            Billing settings
          </Link>
        ) : null}
      </CardContent>
    </Card>
  );
}

/** Show the settings link on drafts while the seller details are incomplete. */
const sellerIncomplete = (s: Invoice['seller']) => !s.address || !s.bankDetails || (s.gstRegistered && !s.gstin);
