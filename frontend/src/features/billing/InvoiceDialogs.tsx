import {
  EXPENSE_CATEGORY_LABELS,
  formatINR,
  INDIAN_STATES,
  INVOICE_TAX_MODE_LABELS,
  INVOICE_TAX_MODES,
  lineAmountPaise,
  PAYMENT_METHOD_LABELS,
  toHundredths,
  toPaise,
  type InvoiceTaxMode,
  type PaymentMethod,
} from '@lexflow/shared';
import { useState } from 'react';
import { toast } from 'sonner';
import { EmptyState, ErrorState, FormAlert, LoadingRows } from '@/components/common';
import { EnumOptions } from '@/components/domain';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input, Label, Select, Textarea } from '@/components/ui/form-controls';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/overlays';
import { cn } from '@/lib/utils';
import {
  useAddLine,
  useAttachItems,
  useCancelInvoice,
  useIssueInvoice,
  useRecordPayment,
  useUnbilledWork,
  useUpdateInvoice,
  useUpdateLine,
  useVoidPayment,
  type BillingSettings,
  type Invoice,
  type InvoiceLine,
  type LineInput,
  type Payment,
  type UpdateInvoiceInput,
} from './api';
import { durationLabel, formatDay, inr, normaliseAmount, serverMessage, todayIst, trimDecimal, wireToPaise } from './format';

const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

function SubmitRow({ onCancel, loading, label, disabled, destructive }: { onCancel: () => void; loading: boolean; label: string; disabled?: boolean; destructive?: boolean }) {
  return (
    <DialogFooter>
      <Button type="button" variant="outline" onClick={onCancel}>
        Cancel
      </Button>
      <Button type="submit" variant={destructive ? 'destructive' : 'default'} loading={loading} disabled={disabled}>
        {label}
      </Button>
    </DialogFooter>
  );
}

const stop = (fn: () => void) => (e: { preventDefault: () => void }) => {
  e.preventDefault();
  fn();
};

// ============================================================================ Edit draft details

export function EditInvoiceDialog({ inv, onClose }: { inv: Invoice; onClose: () => void }) {
  const update = useUpdateInvoice(inv.id);
  const [taxMode, setTaxMode] = useState<InvoiceTaxMode>(inv.taxMode);
  const [gstin, setGstin] = useState(inv.clientGstin ?? '');
  const [place, setPlace] = useState(inv.placeOfSupply ?? '');
  const [notes, setNotes] = useState(inv.notes ?? '');
  const [error, setError] = useState<string | null>(null);
  const gstinValue = gstin.trim().toUpperCase();
  const gstinError = gstinValue && !GSTIN_RE.test(gstinValue) ? 'Not a valid GSTIN (15 characters, e.g. 27AAAPZ1234C1Z5)' : null;
  const places = place && !(INDIAN_STATES as readonly string[]).includes(place) ? [place, ...INDIAN_STATES] : INDIAN_STATES;

  const submit = () => {
    setError(null);
    if (gstinError) return;
    const body: UpdateInvoiceInput = {};
    if (taxMode !== inv.taxMode) body.taxMode = taxMode;
    if ((gstinValue || null) !== inv.clientGstin) body.clientGstin = gstinValue || null;
    if ((place || null) !== inv.placeOfSupply) body.placeOfSupply = place || null;
    if ((notes.trim() || null) !== inv.notes) body.notes = notes.trim() || null;
    if (Object.keys(body).length === 0) return onClose();
    update.mutate(body, { onSuccess: () => (toast.success('Invoice updated'), onClose()), onError: (e) => setError(serverMessage(e, 'Could not save')) });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Edit invoice details" description="GST treatment, the client's GSTIN and the place of supply as they will print.">
        <form noValidate className="grid gap-3" onSubmit={stop(submit)}>
          <FormAlert message={error} />
          <Field
            label="GST treatment"
            htmlFor="ei-tax"
            hint={taxMode !== inv.suggestedTaxMode ? `Suggested for this client: ${INVOICE_TAX_MODE_LABELS[inv.suggestedTaxMode]}. The firm decides; this is not tax advice.` : 'The suggested treatment for this client.'}
          >
            <Select id="ei-tax" value={taxMode} onChange={(e) => setTaxMode(e.target.value as InvoiceTaxMode)}>
              {INVOICE_TAX_MODES.map((m) => (
                <option key={m} value={m}>
                  {INVOICE_TAX_MODE_LABELS[m]}
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Client GSTIN" htmlFor="ei-gstin" error={gstinError ?? undefined} hint="Empty for an unregistered client">
              <Input id="ei-gstin" className="font-mono uppercase" maxLength={15} value={gstin} onChange={(e) => setGstin(e.target.value)} aria-invalid={!!gstinError} />
            </Field>
            <Field label="Place of supply" htmlFor="ei-place" hint="The client's state">
              <Select id="ei-place" value={place} onChange={(e) => setPlace(e.target.value)}>
                <option value="">—</option>
                {places.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Notes on the invoice" htmlFor="ei-notes">
            <Textarea id="ei-notes" rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
          <SubmitRow onCancel={onClose} loading={update.isPending} label="Save" disabled={!!gstinError} />
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================ Add / edit a line

const KIND_LABEL: Record<string, string> = { FEE: 'Professional fee', EXPENSE: 'Disbursement', TIME: 'Time' };

export function LineDialog({ inv, line, settings, onClose }: { inv: Invoice; line: InvoiceLine | null; settings: BillingSettings | undefined; onClose: () => void }) {
  const add = useAddLine(inv.id);
  const update = useUpdateLine(inv.id);
  const defaultRate = settings?.defaultGstRate ?? 18;
  const [kind, setKind] = useState<'FEE' | 'EXPENSE'>(line?.kind === 'EXPENSE' ? 'EXPENSE' : 'FEE');
  const [description, setDescription] = useState(line?.description ?? '');
  const [quantity, setQuantity] = useState(line ? trimDecimal(line.quantity) : '1');
  const [unitPrice, setUnitPrice] = useState(line?.unitPrice ?? '');
  const [taxable, setTaxable] = useState(line?.taxable ?? true);
  const [gstRate, setGstRate] = useState(String(line?.gstRate ?? defaultRate));
  const [sac, setSac] = useState(line ? (line.sacCode ?? '') : (settings?.sacCode ?? ''));
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  const changeKind = (k: 'FEE' | 'EXPENSE') => {
    setKind(k);
    // A fee is a taxable legal service; a disbursement recovered at actuals usually is not.
    setTaxable(k === 'FEE');
    setGstRate(String(k === 'FEE' ? defaultRate : 0));
    setSac(k === 'FEE' ? (settings?.sacCode ?? '') : '');
  };

  const q = normaliseAmount(quantity);
  const qError = q === null || toPaise(q) <= 0 ? 'A number above zero, at most 2 decimals' : null;
  const price = normaliseAmount(unitPrice);
  const priceError = price === null ? 'An amount in rupees, e.g. 25000' : null;
  const rateNum = Number(gstRate);
  const rateError = gstRate.trim() === '' || !Number.isFinite(rateNum) || rateNum < 0 || rateNum > 28 || !/^\d+(\.\d{1,2})?$/.test(gstRate.trim()) ? 'Between 0 and 28' : null;
  const sacError = sac.trim() && !/^\d{4,8}$/.test(sac.trim()) ? '4 to 8 digits (legal services: 998212)' : null;
  const errs = { description: !description.trim() ? 'Describe the service' : null, q: qError, price: priceError, rate: taxable ? rateError : null, sac: sacError };
  const ok = Object.values(errs).every((v) => !v);
  const preview = !qError && !priceError && q && price ? formatINR(lineAmountPaise(toHundredths(q), toPaise(price))) : null;
  const pending = add.isPending || update.isPending;

  const submit = () => {
    setTouched(true);
    setError(null);
    if (!ok || !q || !price) return;
    const body: LineInput = { description: description.trim(), quantity: q, unitPrice: price, taxable, gstRate: taxable ? rateNum : 0, sacCode: sac.trim() || null };
    const done = { onSuccess: () => (toast.success(line ? 'Line updated' : 'Line added'), onClose()), onError: (e: unknown) => setError(serverMessage(e, 'Could not save the line')) };
    if (line) update.mutate({ lineId: line.id, body }, done);
    else add.mutate({ ...body, kind }, done);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={line ? 'Edit line' : 'Add line'} description={line ? KIND_LABEL[line.kind] : 'A professional fee (e.g. per appearance) or a disbursement typed in by hand.'}>
        <form noValidate className="grid gap-3" onSubmit={stop(submit)}>
          <FormAlert message={error} />
          {!line ? (
            <fieldset className="grid gap-1.5">
              <legend className="mb-1.5 text-sm font-medium">Type</legend>
              <div className="flex flex-wrap gap-4">
                {(['FEE', 'EXPENSE'] as const).map((k) => (
                  <Label key={k} className="flex items-center gap-2 font-normal">
                    <input type="radio" name="line-kind" className="size-4 accent-primary" checked={kind === k} onChange={() => changeKind(k)} />
                    {KIND_LABEL[k]}
                  </Label>
                ))}
              </div>
            </fieldset>
          ) : null}
          <Field label="Description" htmlFor="ln-desc" required error={touched ? (errs.description ?? undefined) : undefined}>
            <Textarea id="ln-desc" rows={2} maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} placeholder={kind === 'FEE' ? 'Appearance before the High Court on 12 Dec 2026' : 'Court fee stamps'} />
          </Field>
          {line?.kind === 'TIME' ? <p className="text-xs text-muted-foreground">Changing the hours or rate recalculates this line from them instead of the logged minutes.</p> : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Quantity" htmlFor="ln-qty" required error={touched ? (errs.q ?? undefined) : undefined} hint="Hours, appearances or units">
              <Input id="ln-qty" inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} aria-invalid={touched && !!errs.q} />
            </Field>
            <Field label="Rate (₹)" htmlFor="ln-price" required error={touched ? (errs.price ?? undefined) : undefined}>
              <Input id="ln-price" inputMode="decimal" value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} placeholder="25000" aria-invalid={touched && !!errs.price} />
            </Field>
          </div>
          <Label className="flex items-center gap-2 font-normal">
            <Checkbox checked={taxable} onChange={(e) => setTaxable(e.target.checked)} /> GST applies to this line
          </Label>
          <div className="grid gap-3 sm:grid-cols-2">
            {taxable ? (
              <Field label="GST rate (%)" htmlFor="ln-rate" error={touched ? (errs.rate ?? undefined) : undefined} hint={`Firm default ${trimDecimal(defaultRate)}%`}>
                <Input id="ln-rate" inputMode="decimal" value={gstRate} onChange={(e) => setGstRate(e.target.value)} aria-invalid={touched && !!errs.rate} />
              </Field>
            ) : null}
            <Field label="SAC" htmlFor="ln-sac" error={errs.sac ?? undefined} hint="Services accounting code">
              <Input id="ln-sac" inputMode="numeric" maxLength={8} value={sac} onChange={(e) => setSac(e.target.value)} placeholder="998212" aria-invalid={!!errs.sac} />
            </Field>
          </div>
          {preview ? (
            <p className="text-sm text-muted-foreground">
              Line amount: <span className="font-medium text-foreground tabular-nums">{preview}</span> before GST
            </p>
          ) : null}
          <SubmitRow onCancel={onClose} loading={pending} label={line ? 'Save line' : 'Add line'} />
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================ Add unbilled work

export function UnbilledDialog({ inv, onClose }: { inv: Invoice; onClose: () => void }) {
  const q = useUnbilledWork(inv.id, true);
  const attach = useAttachItems(inv.id);
  const [time, setTime] = useState<Set<string>>(new Set());
  const [exp, setExp] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const toggle = (set: Set<string>, id: string) => {
    const n = new Set(set);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  };
  const data = q.data;
  const selectedTotal = data
    ? data.time.filter((t) => time.has(t.id)).reduce((s, t) => s + wireToPaise(t.amount), 0) + data.expenses.filter((x) => exp.has(x.id)).reduce((s, x) => s + wireToPaise(x.amount), 0)
    : 0;
  const count = time.size + exp.size;

  const submit = () => {
    setError(null);
    attach.mutate(
      { timeEntryIds: [...time], expenseIds: [...exp] },
      { onSuccess: () => (toast.success(`Added ${count} item${count === 1 ? '' : 's'}`), onClose()), onError: (e) => setError(serverMessage(e, 'Could not add the work')) },
    );
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent wide title="Add unbilled work" description={`Billable time and expenses not yet invoiced on ${inv.case ? `matter ${inv.case.caseRef}` : `${inv.client.name}'s matters`}.`}>
        <form noValidate className="grid gap-4" onSubmit={stop(submit)}>
          <FormAlert message={error} />
          {q.isPending ? (
            <LoadingRows rows={4} className="p-0" />
          ) : q.isError ? (
            <ErrorState error={q.error} onRetry={() => void q.refetch()} />
          ) : data && data.time.length + data.expenses.length === 0 ? (
            <EmptyState title="Nothing left to bill" description="Every billable time entry and expense is already on an invoice." className="py-6" />
          ) : data ? (
            <>
              {data.time.length ? (
                <fieldset className="grid gap-1">
                  <legend className="flex w-full items-center justify-between gap-2 pb-1 text-sm font-medium">
                    Time · {data.time.length}
                  </legend>
                  <Label className="flex items-center gap-2 border-b pb-2 text-xs font-normal text-muted-foreground">
                    <Checkbox checked={time.size === data.time.length} onChange={(e) => setTime(e.target.checked ? new Set(data.time.map((t) => t.id)) : new Set())} /> Select all time
                  </Label>
                  <ul className="grid max-h-60 gap-0.5 overflow-y-auto">
                    {data.time.map((t) => (
                      <li key={t.id}>
                        <Label className="grid cursor-pointer grid-cols-[auto_1fr_auto] items-start gap-2 rounded-md px-1 py-1.5 font-normal hover:bg-muted/50">
                          <Checkbox className="mt-0.5" checked={time.has(t.id)} onChange={() => setTime((s) => toggle(s, t.id))} />
                          <span className="min-w-0">
                            <span className="block text-sm leading-snug">{t.description}</span>
                            <span className="block text-xs text-muted-foreground">
                              {formatDay(t.workDate)} · {t.user} · {durationLabel(t.minutes)}
                            </span>
                          </span>
                          <span className={cn('text-sm tabular-nums', !t.amount && 'text-xs text-muted-foreground')}>{t.amount ? inr(t.amount) : 'No rate set'}</span>
                        </Label>
                      </li>
                    ))}
                  </ul>
                </fieldset>
              ) : null}
              {data.expenses.length ? (
                <fieldset className="grid gap-1">
                  <legend className="pb-1 text-sm font-medium">Expenses · {data.expenses.length}</legend>
                  <Label className="flex items-center gap-2 border-b pb-2 text-xs font-normal text-muted-foreground">
                    <Checkbox checked={exp.size === data.expenses.length} onChange={(e) => setExp(e.target.checked ? new Set(data.expenses.map((x) => x.id)) : new Set())} /> Select all expenses
                  </Label>
                  <ul className="grid max-h-60 gap-0.5 overflow-y-auto">
                    {data.expenses.map((x) => (
                      <li key={x.id}>
                        <Label className="grid cursor-pointer grid-cols-[auto_1fr_auto] items-start gap-2 rounded-md px-1 py-1.5 font-normal hover:bg-muted/50">
                          <Checkbox className="mt-0.5" checked={exp.has(x.id)} onChange={() => setExp((s) => toggle(s, x.id))} />
                          <span className="min-w-0">
                            <span className="block text-sm leading-snug">{x.description}</span>
                            <span className="block text-xs text-muted-foreground">
                              {formatDay(x.incurredOn)} · {EXPENSE_CATEGORY_LABELS[x.category]}
                            </span>
                          </span>
                          <span className="text-sm tabular-nums">{inr(x.amount)}</span>
                        </Label>
                      </li>
                    ))}
                  </ul>
                </fieldset>
              ) : null}
            </>
          ) : null}
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {count ? (
              <>
                {count} selected · <span className="font-medium text-foreground tabular-nums">{formatINR(selectedTotal)}</span> before GST
              </>
            ) : (
              'Nothing selected'
            )}
          </p>
          <SubmitRow onCancel={onClose} loading={attach.isPending} label="Add to invoice" disabled={count === 0} />
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================ Issue

export function IssueDialog({ inv, settings, onClose }: { inv: Invoice; settings: BillingSettings | undefined; onClose: () => void }) {
  const issue = useIssueInvoice(inv.id);
  const today = todayIst();
  const [issueDate, setIssueDate] = useState(today);
  const [dueDate, setDueDate] = useState('');
  const [error, setError] = useState<string | null>(null);
  const terms = settings?.paymentTermsDays;
  const defaultDue = issueDate && terms !== undefined ? new Date(Date.parse(`${issueDate}T00:00:00Z`) + terms * 86_400_000).toISOString().slice(0, 10) : null;
  const charging = inv.taxMode === 'INTRA_STATE' || inv.taxMode === 'INTER_STATE';
  const noGstin = charging && settings && !(settings.gstRegistered && settings.gstin);

  const submit = () => {
    setError(null);
    issue.mutate(
      { issueDate, ...(dueDate ? { dueDate } : {}) },
      { onSuccess: (r) => (toast.success(`Invoice ${r.number ?? ''} issued`), onClose()), onError: (e) => setError(serverMessage(e, 'Could not issue the invoice')) },
    );
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Issue invoice" description="Issuing gives the invoice the next number in its financial year and freezes it: lines, totals and the firm's details cannot change afterwards. It can only be cancelled, with a reason.">
        <form noValidate className="grid gap-3" onSubmit={stop(submit)}>
          <FormAlert message={error} />
          <dl className="grid grid-cols-2 gap-2 rounded-lg border bg-muted/40 p-3 text-sm">
            <dt className="text-muted-foreground">Client</dt>
            <dd className="text-right font-medium">{inv.client.name}</dd>
            <dt className="text-muted-foreground">GST treatment</dt>
            <dd className="text-right">{INVOICE_TAX_MODE_LABELS[inv.taxMode]}</dd>
            <dt className="text-muted-foreground">Total</dt>
            <dd className="text-right font-semibold tabular-nums">{inr(inv.total)}</dd>
          </dl>
          {noGstin ? (
            <p role="alert" className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
              Charging GST needs the firm's GSTIN. Add it in Settings → Billing &amp; GST, or change the GST treatment.
            </p>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Issue date" htmlFor="is-date" required hint="Today, or an earlier day">
              <Input id="is-date" type="date" value={issueDate} max={today} onChange={(e) => setIssueDate(e.target.value)} />
            </Field>
            <Field label="Due date" htmlFor="is-due" hint={defaultDue ? `Empty: ${formatDay(defaultDue)} (${terms} days' terms)` : 'Empty: the firm\'s payment terms'}>
              <Input id="is-due" type="date" value={dueDate} min={issueDate || undefined} onChange={(e) => setDueDate(e.target.value)} />
            </Field>
          </div>
          <SubmitRow onCancel={onClose} loading={issue.isPending} label="Issue invoice" disabled={!issueDate || inv.lines.length === 0} />
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================ Discard / cancel

export function CancelInvoiceDialog({ inv, onClose }: { inv: Invoice; onClose: () => void }) {
  const cancel = useCancelInvoice(inv.id);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const draft = inv.status === 'DRAFT';
  const paid = wireToPaise(inv.amountPaid) > 0;

  const submit = () => {
    setError(null);
    cancel.mutate(reason.trim(), {
      onSuccess: () => (toast.success(draft ? 'Draft discarded' : `Invoice ${inv.number ?? ''} cancelled`), onClose()),
      onError: (e) => setError(serverMessage(e, 'Could not cancel')),
    });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={draft ? 'Discard draft?' : `Cancel invoice ${inv.number ?? ''}?`}
        description={
          draft
            ? 'Its lines are removed and the time and expenses on it become unbilled again.'
            : 'The invoice is kept for the record, marked cancelled, and its time and expenses become billable again. Its number is not reused.'
        }
      >
        <form noValidate className="grid gap-3" onSubmit={stop(submit)}>
          <FormAlert message={error} />
          {paid ? (
            <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {inr(inv.amountPaid)} has been received against this invoice. Void those payments first, then cancel it.
            </p>
          ) : null}
          <Field label="Reason" htmlFor="ci-reason" required hint="Recorded in the audit log">
            <Textarea id="ci-reason" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={draft ? 'Raised in error' : 'Fee revised at the client\'s request; replaced by a new invoice'} />
          </Field>
          <SubmitRow onCancel={onClose} loading={cancel.isPending} label={draft ? 'Discard draft' : 'Cancel invoice'} destructive disabled={!reason.trim() || paid} />
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================ Payments

export function PaymentDialog({ inv, onClose }: { inv: Invoice; onClose: () => void }) {
  const record = useRecordPayment(inv.id);
  const today = todayIst();
  const [amount, setAmount] = useState(inv.balance);
  const [method, setMethod] = useState<PaymentMethod>('BANK_TRANSFER');
  const [receivedOn, setReceivedOn] = useState(today);
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const value = normaliseAmount(amount);
  const balance = wireToPaise(inv.balance);
  const amountError = value === null || toPaise(value) <= 0 ? 'An amount in rupees above zero' : toPaise(value) > balance ? `At most the balance due, ${inr(inv.balance)}` : null;

  const submit = () => {
    setError(null);
    if (amountError || !value) return;
    record.mutate(
      { amount: value, method, receivedOn, reference: reference.trim() || null, note: note.trim() || null },
      {
        onSuccess: (r) => {
          const latest = r.payments.filter((p) => !p.voidedAt).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
          toast.success(latest ? `Receipt ${latest.receiptNumber} recorded` : 'Payment recorded');
          onClose();
        },
        onError: (e) => setError(serverMessage(e, 'Could not record the payment')),
      },
    );
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Record payment" description={`Balance due on ${inv.number ?? 'this invoice'}: ${inr(inv.balance)}. A receipt number is issued.`}>
        <form noValidate className="grid gap-3" onSubmit={stop(submit)}>
          <FormAlert message={error} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Amount (₹)" htmlFor="pay-amount" required error={amountError ?? undefined}>
              <Input id="pay-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={!!amountError} />
            </Field>
            <Field label="Received on" htmlFor="pay-date" required>
              <Input id="pay-date" type="date" value={receivedOn} max={today} onChange={(e) => setReceivedOn(e.target.value)} />
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Method" htmlFor="pay-method" required>
              <Select id="pay-method" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
                <EnumOptions labels={PAYMENT_METHOD_LABELS} />
              </Select>
            </Field>
            <Field label="Reference" htmlFor="pay-ref" hint="UTR, cheque or UPI reference">
              <Input id="pay-ref" maxLength={100} value={reference} onChange={(e) => setReference(e.target.value)} />
            </Field>
          </div>
          <Field label="Note" htmlFor="pay-note">
            <Input id="pay-note" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="TDS deducted under section 194J, if any" />
          </Field>
          <SubmitRow onCancel={onClose} loading={record.isPending} label="Record payment" disabled={!!amountError || !receivedOn} />
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function VoidPaymentDialog({ payment, onClose }: { payment: Payment; onClose: () => void }) {
  const voidPayment = useVoidPayment();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    setError(null);
    voidPayment.mutate(
      { paymentId: payment.id, reason: reason.trim() },
      { onSuccess: () => (toast.success(`Receipt ${payment.receiptNumber} voided`), onClose()), onError: (e) => setError(serverMessage(e, 'Could not void the payment')) },
    );
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={`Void receipt ${payment.receiptNumber}?`} description={`${inr(payment.amount)} received ${formatDay(payment.receivedOn)}. The receipt stays on record, marked void, and the invoice balance is restored.`}>
        <form noValidate className="grid gap-3" onSubmit={stop(submit)}>
          <FormAlert message={error} />
          <Field label="Reason" htmlFor="vp-reason" required>
            <Textarea id="vp-reason" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Cheque dishonoured" />
          </Field>
          <SubmitRow onCancel={onClose} loading={voidPayment.isPending} label="Void receipt" destructive disabled={!reason.trim()} />
        </form>
      </DialogContent>
    </Dialog>
  );
}
