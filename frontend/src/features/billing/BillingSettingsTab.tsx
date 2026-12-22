import { financialYear, formatDocNumber, GSTIN_PATTERN } from '@lexflow/shared';
import { Lock } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { Detail, ErrorState, FormAlert, LoadingRows } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input, Label, Textarea } from '@/components/ui/form-controls';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/surfaces';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useBillingSettings, useUpdateBillingSettings, type BillingSettings, type BillingSettingsInput } from './api';
import { normaliseAmount, serverMessage } from './format';

/** Settings → Billing & GST: what prints on invoices and the defaults for new lines (billing:manage to change). */
export function BillingSettingsTab() {
  const q = useBillingSettings();
  if (q.isPending) return <LoadingRows rows={8} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  // Re-keyed on every fetch so the form starts from the saved values.
  return <BillingSettingsForm key={q.dataUpdatedAt} s={q.data} />;
}

type FormState = {
  gstRegistered: boolean;
  gstin: string;
  legalName: string;
  sacCode: string;
  defaultGstRate: string;
  defaultHourlyRate: string;
  invoicePrefix: string;
  paymentTermsDays: string;
  bankDetails: string;
  invoiceFooter: string;
};

const fromSettings = (s: BillingSettings): FormState => ({
  gstRegistered: s.gstRegistered,
  gstin: s.gstin ?? '',
  legalName: s.legalName ?? '',
  sacCode: s.sacCode ?? '',
  defaultGstRate: String(s.defaultGstRate),
  defaultHourlyRate: s.defaultHourlyRate ?? '',
  invoicePrefix: s.invoicePrefix,
  paymentTermsDays: String(s.paymentTermsDays),
  bankDetails: s.bankDetails ?? '',
  invoiceFooter: s.invoiceFooter ?? '',
});

function validate(f: FormState): Partial<Record<keyof FormState, string>> {
  const e: Partial<Record<keyof FormState, string>> = {};
  const gstin = f.gstin.trim().toUpperCase();
  if (gstin && !GSTIN_PATTERN.test(gstin)) e.gstin = 'Not a valid GSTIN (15 characters, e.g. 27AAAPZ1234C1Z5)';
  if (f.gstRegistered && !gstin) e.gstin = 'Required for a GST-registered firm';
  if (f.sacCode.trim() && !/^\d{4,8}$/.test(f.sacCode.trim())) e.sacCode = '4 to 8 digits (legal services: 998212)';
  const rate = Number(f.defaultGstRate);
  if (!/^\d+(\.\d{1,2})?$/.test(f.defaultGstRate.trim()) || rate > 28) e.defaultGstRate = 'Between 0 and 28, at most 2 decimals';
  if (f.defaultHourlyRate.trim() && normaliseAmount(f.defaultHourlyRate) === null) e.defaultHourlyRate = 'An amount in rupees, e.g. 5000';
  if (!/^[A-Z0-9]{1,4}$/.test(f.invoicePrefix.trim().toUpperCase())) e.invoicePrefix = '1 to 4 letters or digits';
  const days = Number(f.paymentTermsDays);
  if (!/^\d{1,3}$/.test(f.paymentTermsDays.trim()) || days > 365) e.paymentTermsDays = 'Whole days, 0 to 365';
  return e;
}

function BillingSettingsForm({ s }: { s: BillingSettings }) {
  const { can } = useAuth();
  const editable = can('billing:manage');
  const save = useUpdateBillingSettings();
  const initial = fromSettings(s);
  const [f, setF] = useState<FormState>(initial);
  const [touched, setTouched] = useState(false);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const errors = { ...(touched ? validate(f) : {}), ...serverErrors } as Partial<Record<keyof FormState, string>>;
  const dirty = JSON.stringify(f) !== JSON.stringify(initial);
  const set =
    <K extends keyof FormState>(k: K) =>
    (v: FormState[K]) => {
      setF((p) => ({ ...p, [k]: v }));
      setServerErrors((p) => {
        const { [k]: _drop, ...rest } = p;
        return rest;
      });
    };
  const prefix = f.invoicePrefix.trim().toUpperCase() || 'INV';
  const fy = financialYear(new Date());

  const submit = () => {
    setTouched(true);
    setFormError(null);
    if (Object.keys(validate(f)).length) return;
    const body: BillingSettingsInput = {
      gstRegistered: f.gstRegistered,
      gstin: f.gstin.trim().toUpperCase() || null,
      legalName: f.legalName.trim() || null,
      sacCode: f.sacCode.trim() || null,
      defaultGstRate: Number(f.defaultGstRate),
      defaultHourlyRate: f.defaultHourlyRate.trim() ? normaliseAmount(f.defaultHourlyRate) : null,
      invoicePrefix: f.invoicePrefix.trim().toUpperCase(),
      paymentTermsDays: Number(f.paymentTermsDays),
      bankDetails: f.bankDetails.trim() || null,
      invoiceFooter: f.invoiceFooter.trim() || null,
    };
    save.mutate(body, {
      onSuccess: () => toast.success('Billing settings saved'),
      onError: (err) => {
        if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setServerErrors(err.fieldErrors);
        setFormError(serverMessage(err, 'Could not save'));
      },
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Billing &amp; GST</CardTitle>
          <CardDescription>What prints on your invoices, and the defaults for new invoice lines. Issued invoices keep the details they were issued with.</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            noValidate
            className="grid gap-4 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <fieldset disabled={!editable} className="contents">
              <div className="sm:col-span-2">
                <FormAlert message={formError} />
              </div>
              <Label className="flex items-start gap-2 font-normal sm:col-span-2">
                <Checkbox className="mt-0.5" checked={f.gstRegistered} onChange={(e) => set('gstRegistered')(e.target.checked)} />
                <span>
                  The firm is registered under GST
                  <span className="block text-xs text-muted-foreground">Needed to charge CGST + SGST or IGST. Invoices to business clients can still use reverse charge without it.</span>
                </span>
              </Label>
              <Field label="GSTIN" htmlFor="bs-gstin" error={errors.gstin} required={f.gstRegistered} hint="15 characters; the first two digits are the state code">
                <Input id="bs-gstin" className="font-mono uppercase" maxLength={15} value={f.gstin} onChange={(e) => set('gstin')(e.target.value)} aria-invalid={!!errors.gstin} />
              </Field>
              <Field label="Legal name" htmlFor="bs-legal" error={errors.legalName} hint="As registered, if different from the firm name">
                <Input id="bs-legal" maxLength={200} value={f.legalName} onChange={(e) => set('legalName')(e.target.value)} />
              </Field>
              <Field label="SAC for legal services" htmlFor="bs-sac" error={errors.sacCode} hint="998212 is legal advisory and representation services">
                <Input id="bs-sac" inputMode="numeric" maxLength={8} value={f.sacCode} onChange={(e) => set('sacCode')(e.target.value)} placeholder="998212" aria-invalid={!!errors.sacCode} />
              </Field>
              <Field label="Default GST rate (%)" htmlFor="bs-rate" error={errors.defaultGstRate} hint="Applied to new fee lines">
                <Input id="bs-rate" inputMode="decimal" value={f.defaultGstRate} onChange={(e) => set('defaultGstRate')(e.target.value)} aria-invalid={!!errors.defaultGstRate} />
              </Field>
              <Field label="Default hourly rate (₹)" htmlFor="bs-hourly" error={errors.defaultHourlyRate} hint="Values time entries without a rate of their own">
                <Input id="bs-hourly" inputMode="decimal" value={f.defaultHourlyRate} onChange={(e) => set('defaultHourlyRate')(e.target.value)} placeholder="Not set" aria-invalid={!!errors.defaultHourlyRate} />
              </Field>
              <Field label="Payment terms (days)" htmlFor="bs-terms" error={errors.paymentTermsDays} hint="Due date = issue date + these days">
                <Input id="bs-terms" inputMode="numeric" value={f.paymentTermsDays} onChange={(e) => set('paymentTermsDays')(e.target.value)} aria-invalid={!!errors.paymentTermsDays} />
              </Field>
              <Field
                label="Invoice number prefix"
                htmlFor="bs-prefix"
                error={errors.invoicePrefix}
                hint={`Numbers run consecutively each financial year, like ${formatDocNumber(prefix, fy, 1)}`}
              >
                <Input id="bs-prefix" className="uppercase" maxLength={4} value={f.invoicePrefix} onChange={(e) => set('invoicePrefix')(e.target.value)} aria-invalid={!!errors.invoicePrefix} />
              </Field>
              <Field label="Bank details" htmlFor="bs-bank" error={errors.bankDetails} hint="Account name, number, IFSC, UPI ID: printed for payment" className="sm:col-span-2">
                <Textarea id="bs-bank" rows={3} maxLength={500} value={f.bankDetails} onChange={(e) => set('bankDetails')(e.target.value)} />
              </Field>
              <Field label="Invoice footer" htmlFor="bs-footer" error={errors.invoiceFooter} hint="Terms, PAN, or a note printed at the foot of every invoice" className="sm:col-span-2">
                <Textarea id="bs-footer" rows={2} maxLength={1000} value={f.invoiceFooter} onChange={(e) => set('invoiceFooter')(e.target.value)} />
              </Field>
            </fieldset>
            <div className="sm:col-span-2">
              {editable ? (
                <Button type="submit" loading={save.isPending} disabled={!dirty}>
                  Save billing settings
                </Button>
              ) : (
                <p className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                  <Lock className="size-3.5" /> Only members who manage billing may change these settings.
                </p>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Printed firm details</CardTitle>
          <CardDescription>
            Name and address come from the firm's details
            {can('org:read') ? (
              <>
                {' '}
                (
                <Link to="/settings/organization" className="text-primary hover:underline">
                  Settings → Firm
                </Link>
                )
              </>
            ) : null}
            .
          </CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-3 sm:grid-cols-2">
            <Detail label="Firm name">{s.firm.name}</Detail>
            <Detail label="Address">{[s.firm.address, s.firm.city, s.firm.state].filter(Boolean).join(', ') || <span className="text-warning">Not set: add it so it prints on invoices</span>}</Detail>
          </dl>
        </CardContent>
      </Card>
    </div>
  );
}
