import { EXPENSE_CATEGORY_LABELS, formatINR, timeAmountPaise, toPaise, type ExpenseCategory } from '@lexflow/shared';
import { useState } from 'react';
import { toast } from 'sonner';
import { FormAlert } from '@/components/common';
import { EnumOptions } from '@/components/domain';
import { EntityPicker } from '@/components/EntityPicker';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input, Label, Select, Textarea } from '@/components/ui/form-controls';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/overlays';
import { useBillingSettings } from '@/features/billing/api';
import { durationLabel, formatHm, inr, normaliseAmount, parseDuration, serverMessage, todayIst } from '@/features/billing/format';
import { useCasePickerOptions } from '@/features/cases/api';
import { useAuth } from '@/lib/auth';
import { useSaveExpense, useSaveTimeEntry, type Expense, type ExpenseInput, type TimeEntry, type TimeEntryInput } from './api';

export interface MatterRef {
  id: string;
  label: string;
}

/** Log or edit time. Mounted only while open, so its fields start from the entry each time. */
export function TimeEntryDialog({ entry, fixedCase, onClose }: { entry: TimeEntry | null; fixedCase?: MatterRef; onClose: () => void }) {
  const { can } = useAuth();
  const manage = can('billing:manage');
  const settings = useBillingSettings(manage);
  const save = useSaveTimeEntry();
  const [matter, setMatter] = useState<MatterRef | null>(fixedCase ?? (entry ? { id: entry.case.id, label: `${entry.case.caseRef} · ${entry.case.title}` } : null));
  const [workDate, setWorkDate] = useState(entry?.workDate ?? todayIst());
  const [duration, setDuration] = useState(entry ? formatHm(entry.minutes) : '');
  const [description, setDescription] = useState(entry?.description ?? '');
  const [billable, setBillable] = useState(entry?.billable ?? true);
  const [rate, setRate] = useState(entry?.hourlyRate ?? '');
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  const minutes = parseDuration(duration);
  const minutesError = !duration.trim() ? 'Enter the time spent' : minutes === null ? 'Use minutes (90), hours and minutes (1:30) or hours (1.5h)' : minutes < 1 || minutes > 1440 ? 'Between 1 minute and 24 hours' : null;
  const rateValue = rate.trim() ? normaliseAmount(rate) : null;
  const rateError = rate.trim() && rateValue === null ? 'An amount in rupees, e.g. 2500 or 2500.50' : null;
  const effectiveRate = rateValue ?? (manage ? (settings.data?.defaultHourlyRate ?? null) : null);
  const preview = minutes && !minutesError && effectiveRate ? formatINR(timeAmountPaise(minutes, toPaise(effectiveRate))) : null;
  const ready = !!matter && !!workDate && !minutesError && !!description.trim() && !rateError;

  const submit = () => {
    setTouched(true);
    setError(null);
    if (!ready || minutes === null || !matter) return;
    const body: TimeEntryInput = { caseId: matter.id, workDate, minutes, description: description.trim(), billable };
    // Only a billing manager may set a rate; for anyone else the field is never sent.
    if (manage && (rateValue !== null || entry?.hourlyRate)) body.hourlyRate = rateValue;
    save.mutate(
      { id: entry?.id, body },
      { onSuccess: () => (toast.success(entry ? 'Time entry updated' : `Logged ${durationLabel(minutes)}`), onClose()), onError: (e) => setError(serverMessage(e, 'Could not save')) },
    );
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={entry ? 'Edit time entry' : 'Log time'} description="Time spent on a matter: drafting, research, conferences, appearances.">
        <form
          noValidate
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <FormAlert message={error} />
          <Field label="Matter" htmlFor="te-case" required error={touched && !matter ? 'Choose a matter' : undefined}>
            {fixedCase ? (
              <Input id="te-case" value={fixedCase.label} readOnly disabled />
            ) : (
              <EntityPicker id="te-case" value={matter?.id} selectedLabel={matter?.label} useOptions={useCasePickerOptions} onChange={(o) => setMatter(o ? { id: o.id, label: o.label } : null)} placeholder="Choose a matter" invalid={touched && !matter} />
            )}
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Date" htmlFor="te-date" required>
              <Input id="te-date" type="date" value={workDate} max={todayIst()} onChange={(e) => setWorkDate(e.target.value)} />
            </Field>
            <Field
              label="Time spent"
              htmlFor="te-duration"
              required
              error={touched ? (minutesError ?? undefined) : undefined}
              hint={minutes && !minutesError ? `= ${durationLabel(minutes)}` : 'e.g. 1:30, 90 or 1.5h'}
            >
              <Input
                id="te-duration"
                inputMode="decimal"
                autoComplete="off"
                placeholder="1:30"
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                aria-invalid={touched && !!minutesError}
                aria-describedby={touched && minutesError ? 'te-duration-error' : undefined}
              />
            </Field>
          </div>
          <Field label="Work done" htmlFor="te-desc" required error={touched && !description.trim() ? 'Describe the work' : undefined}>
            <Textarea id="te-desc" rows={3} maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Drafted reply to the written statement; conference with client" />
          </Field>
          <Label className="flex items-center gap-2 font-normal">
            <Checkbox checked={billable} onChange={(e) => setBillable(e.target.checked)} /> Billable to the client
          </Label>
          {manage ? (
            <Field
              label="Hourly rate (₹)"
              htmlFor="te-rate"
              error={rateError ?? undefined}
              hint={settings.data?.defaultHourlyRate ? `Leave empty for the firm's default of ${inr(settings.data.defaultHourlyRate)} an hour.` : 'No firm default rate is set; set one in Settings → Billing & GST, or enter a rate here.'}
            >
              <Input id="te-rate" inputMode="decimal" autoComplete="off" value={rate} onChange={(e) => setRate(e.target.value)} placeholder={settings.data?.defaultHourlyRate ?? '2500'} />
            </Field>
          ) : null}
          {billable && preview ? (
            <p className="text-sm text-muted-foreground">
              Value at {inr(effectiveRate)} an hour: <span className="font-medium text-foreground tabular-nums">{preview}</span>
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending}>
              {entry ? 'Save' : 'Log time'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Record or edit a court fee, stamp paper, travel or other cost on a matter. */
export function ExpenseDialog({ expense, fixedCase, onClose }: { expense: Expense | null; fixedCase?: MatterRef; onClose: () => void }) {
  const save = useSaveExpense();
  const [matter, setMatter] = useState<MatterRef | null>(fixedCase ?? (expense ? { id: expense.case.id, label: `${expense.case.caseRef} · ${expense.case.title}` } : null));
  const [incurredOn, setIncurredOn] = useState(expense?.incurredOn ?? todayIst());
  const [category, setCategory] = useState<ExpenseCategory>(expense?.category ?? 'COURT_FEE');
  const [description, setDescription] = useState(expense?.description ?? '');
  const [amount, setAmount] = useState(expense?.amount ?? '');
  const [billable, setBillable] = useState(expense?.billable ?? true);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  const amountValue = normaliseAmount(amount);
  const amountError = !amount.trim() ? 'Enter the amount' : amountValue === null || toPaise(amountValue) <= 0 ? 'An amount in rupees above zero, e.g. 1500 or 1500.50' : null;
  const ready = !!matter && !!incurredOn && !!description.trim() && !amountError;

  const submit = () => {
    setTouched(true);
    setError(null);
    if (!ready || !matter || amountValue === null) return;
    const body: ExpenseInput = { caseId: matter.id, incurredOn, category, description: description.trim(), amount: amountValue, billable };
    save.mutate(
      { id: expense?.id, body },
      { onSuccess: () => (toast.success(expense ? 'Expense updated' : 'Expense recorded'), onClose()), onError: (e) => setError(serverMessage(e, 'Could not save')) },
    );
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={expense ? 'Edit expense' : 'Record expense'} description="A cost incurred on the matter, to recover from the client as a disbursement.">
        <form
          noValidate
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <FormAlert message={error} />
          <Field label="Matter" htmlFor="ex-case" required error={touched && !matter ? 'Choose a matter' : undefined}>
            {fixedCase ? (
              <Input id="ex-case" value={fixedCase.label} readOnly disabled />
            ) : (
              <EntityPicker id="ex-case" value={matter?.id} selectedLabel={matter?.label} useOptions={useCasePickerOptions} onChange={(o) => setMatter(o ? { id: o.id, label: o.label } : null)} placeholder="Choose a matter" invalid={touched && !matter} />
            )}
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Date" htmlFor="ex-date" required>
              <Input id="ex-date" type="date" value={incurredOn} max={todayIst()} onChange={(e) => setIncurredOn(e.target.value)} />
            </Field>
            <Field label="Category" htmlFor="ex-category" required>
              <Select id="ex-category" value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategory)}>
                <EnumOptions labels={EXPENSE_CATEGORY_LABELS} />
              </Select>
            </Field>
          </div>
          <Field label="Description" htmlFor="ex-desc" required error={touched && !description.trim() ? 'Describe the expense' : undefined}>
            <Input id="ex-desc" maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Court fee stamps on the plaint" />
          </Field>
          <Field label="Amount (₹)" htmlFor="ex-amount" required error={touched ? (amountError ?? undefined) : undefined} hint={amountValue && !amountError ? formatINR(toPaise(amountValue)) : undefined}>
            <Input id="ex-amount" inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="1500" aria-invalid={touched && !!amountError} />
          </Field>
          <Label className="flex items-center gap-2 font-normal">
            <Checkbox checked={billable} onChange={(e) => setBillable(e.target.checked)} /> Recover from the client
          </Label>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending}>
              {expense ? 'Save' : 'Record expense'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
