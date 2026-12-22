import { INVOICE_STATUS_LABELS, INVOICE_TAX_MODE_LABELS, INVOICE_TAX_MODES, type InvoiceStatus, type InvoiceTaxMode } from '@lexflow/shared';
import { AlertTriangle } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { FormAlert } from '@/components/common';
import { EntityPicker } from '@/components/EntityPicker';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input, Label, Select, Textarea } from '@/components/ui/form-controls';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/overlays';
import { Badge, Table, TBody, TD, TH, THead, TR } from '@/components/ui/surfaces';
import { useClient, useClientPickerOptions } from '@/features/clients/api';
import { cn } from '@/lib/utils';
import { makeClientCaseOptions, useBillingSettings, useCreateInvoice, type InvoiceSummary } from './api';
import { formatDay, inr, positive, serverMessage } from './format';

type Tone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'gold' | 'outline';
const STATUS_TONE: Record<InvoiceStatus, Tone> = { DRAFT: 'neutral', ISSUED: 'primary', PARTIALLY_PAID: 'gold', PAID: 'success', CANCELLED: 'outline' };

export function InvoiceStatusBadge({ status, isOverdue, daysOverdue }: { status: InvoiceStatus; isOverdue?: boolean; daysOverdue?: number }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <Badge tone={STATUS_TONE[status]} className={status === 'CANCELLED' ? 'line-through decoration-1' : undefined}>
        {INVOICE_STATUS_LABELS[status]}
      </Badge>
      {isOverdue ? (
        <Badge tone="danger">
          <AlertTriangle className="size-3" aria-hidden />
          Overdue{daysOverdue ? ` ${daysOverdue} d` : ''}
        </Badge>
      ) : null}
    </span>
  );
}

/** Short tax-mode names for tables ("CGST + SGST" rather than the full label). */
export const TAX_MODE_SHORT: Record<InvoiceTaxMode, string> = {
  NONE: 'No GST',
  INTRA_STATE: 'CGST + SGST',
  INTER_STATE: 'IGST',
  REVERSE_CHARGE: 'Reverse charge',
};

export function InvoiceTable({ rows, showClient = true, showMatter = true, dim }: { rows: InvoiceSummary[]; showClient?: boolean; showMatter?: boolean; dim?: boolean }) {
  return (
    <div className={cn(dim && 'opacity-60')}>
      <Table>
        <THead>
          <TR>
            <TH>Invoice</TH>
            {showClient ? <TH>Client</TH> : null}
            {showMatter && !showClient ? <TH>Matter</TH> : null}
            <TH className="hidden md:table-cell">Issued</TH>
            <TH className="hidden sm:table-cell">Due</TH>
            <TH className="text-right">Total</TH>
            <TH className="text-right">Balance</TH>
            <TH>Status</TH>
          </TR>
        </THead>
        <TBody>
          {rows.map((i) => (
            <TR key={i.id}>
              <TD className="whitespace-nowrap">
                <Link to={`/billing/invoices/${i.id}`} className="font-mono text-sm font-medium text-primary hover:underline">
                  {i.number ?? <span className="font-sans italic">Draft</span>}
                </Link>
                <div className="text-xs text-muted-foreground">{TAX_MODE_SHORT[i.taxMode]}</div>
              </TD>
              {showClient ? (
                <TD>
                  <span className="font-medium">{i.client.name}</span>
                  {showMatter && i.case ? <div className="max-w-56 truncate text-xs text-muted-foreground">{i.case.caseRef} · {i.case.title}</div> : null}
                </TD>
              ) : null}
              {showMatter && !showClient ? (
                <TD className="text-sm">{i.case ? i.case.caseRef : <span className="text-muted-foreground">All matters</span>}</TD>
              ) : null}
              <TD className="hidden whitespace-nowrap md:table-cell">{formatDay(i.issueDate)}</TD>
              <TD className={cn('hidden whitespace-nowrap sm:table-cell', i.isOverdue && 'font-medium text-destructive')}>{formatDay(i.dueDate)}</TD>
              <TD className="text-right whitespace-nowrap tabular-nums">{inr(i.total)}</TD>
              <TD className={cn('text-right whitespace-nowrap tabular-nums', positive(i.balance) && i.status !== 'DRAFT' && i.status !== 'CANCELLED' ? 'font-medium' : 'text-muted-foreground')}>
                {i.status === 'DRAFT' || i.status === 'CANCELLED' ? '—' : inr(i.balance)}
              </TD>
              <TD>
                <InvoiceStatusBadge status={i.status} isOverdue={i.isOverdue} daysOverdue={i.daysOverdue} />
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </div>
  );
}

interface Ref {
  id: string;
  label: string;
}

const SUGGESTION_REASON: Record<string, string> = {
  CORPORATE: 'a business client: GST on legal services is usually paid by the client under reverse charge',
  INDIVIDUAL: 'an individual: no GST is usually charged',
};

/**
 * Starts a draft for a client (optionally one matter), adding the unbilled billable work. Mounted
 * only while open. The tax treatment defaults to the API's suggestion; the firm can override it.
 */
export function NewInvoiceDialog({ client: initialClient, matter: initialMatter, onClose }: { client?: Ref; matter?: Ref; onClose: () => void }) {
  const navigate = useNavigate();
  const create = useCreateInvoice();
  const settings = useBillingSettings();
  const [client, setClient] = useState<Ref | null>(initialClient ?? null);
  const [matter, setMatter] = useState<Ref | null>(initialMatter ?? null);
  const [taxMode, setTaxMode] = useState<InvoiceTaxMode | ''>('');
  const [includeUnbilled, setIncludeUnbilled] = useState(true);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const clientQ = useClient(client?.id);
  const caseOptions = useMemo(() => makeClientCaseOptions(client?.id ?? null), [client?.id]);
  const clientType = clientQ.data?.clientType;
  const suggested: InvoiceTaxMode | null = clientType ? (clientType === 'CORPORATE' ? 'REVERSE_CHARGE' : 'NONE') : null;
  const chosen = taxMode || suggested;
  const needsGstin = (chosen === 'INTRA_STATE' || chosen === 'INTER_STATE') && settings.data && !(settings.data.gstRegistered && settings.data.gstin);

  const submit = () => {
    setError(null);
    if (!client) return;
    create.mutate(
      { clientId: client.id, caseId: matter?.id, taxMode: taxMode || undefined, includeUnbilled, notes: notes.trim() || null },
      {
        onSuccess: (inv) => {
          toast.success(inv.lines.length ? `Draft created with ${inv.lines.length} line${inv.lines.length === 1 ? '' : 's'}` : 'Draft created');
          onClose();
          void navigate(`/billing/invoices/${inv.id}`);
        },
        onError: (e) => setError(serverMessage(e, 'Could not create the invoice')),
      },
    );
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="New invoice" description="Starts a draft. Nothing is numbered or sent until you issue it.">
        <form
          noValidate
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <FormAlert message={error} />
          <Field label="Client" htmlFor="ni-client" required>
            {initialClient ? (
              <Input id="ni-client" value={initialClient.label} readOnly disabled />
            ) : (
              <EntityPicker
                id="ni-client"
                value={client?.id}
                selectedLabel={client?.label}
                useOptions={useClientPickerOptions}
                onChange={(o) => {
                  setClient(o ? { id: o.id, label: o.label } : null);
                  setMatter(null);
                  setTaxMode('');
                }}
                placeholder="Choose a client"
              />
            )}
          </Field>
          <Field label="Matter" htmlFor="ni-case" hint="Leave empty to bill work across all of this client's matters.">
            {initialMatter ? (
              <Input id="ni-case" value={initialMatter.label} readOnly disabled />
            ) : (
              <EntityPicker id="ni-case" value={matter?.id} selectedLabel={matter?.label} useOptions={caseOptions} onChange={(o) => setMatter(o ? { id: o.id, label: o.label } : null)} placeholder={client ? 'All matters' : 'Choose a client first'} disabled={!client} />
            )}
          </Field>
          <Field
            label="GST treatment"
            htmlFor="ni-tax"
            hint={suggested && clientType ? `Suggested: ${INVOICE_TAX_MODE_LABELS[suggested]}, as this is ${SUGGESTION_REASON[clientType] ?? 'the usual treatment'}. The firm decides; this is not tax advice.` : 'Choose a client to see the suggested treatment.'}
          >
            <Select id="ni-tax" value={taxMode} onChange={(e) => setTaxMode(e.target.value as InvoiceTaxMode | '')}>
              <option value="">{suggested ? `Suggested: ${INVOICE_TAX_MODE_LABELS[suggested]}` : 'Suggested for this client'}</option>
              {INVOICE_TAX_MODES.map((m) => (
                <option key={m} value={m}>
                  {INVOICE_TAX_MODE_LABELS[m]}
                </option>
              ))}
            </Select>
          </Field>
          {needsGstin ? (
            <p role="status" className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
              Charging GST needs the firm's GSTIN. Add it in Settings → Billing &amp; GST before issuing.
            </p>
          ) : null}
          <Label className="flex items-start gap-2 font-normal">
            <Checkbox className="mt-0.5" checked={includeUnbilled} onChange={(e) => setIncludeUnbilled(e.target.checked)} />
            <span>
              Add unbilled work
              <span className="block text-xs text-muted-foreground">Every billable time entry and expense not yet invoiced on {matter ? 'this matter' : "the client's matters"}.</span>
            </span>
          </Label>
          <Field label="Notes on the invoice" htmlFor="ni-notes">
            <Textarea id="ni-notes" rows={2} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Professional fees for the period…" />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={create.isPending} disabled={!client}>
              Create draft
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
