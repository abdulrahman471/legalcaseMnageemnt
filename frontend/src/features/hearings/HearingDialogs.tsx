import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { HEARING_TYPES, HEARING_TYPE_LABELS } from '@lexflow/shared';
import { AlertTriangle, Info } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { FormAlert } from '@/components/common';
import { EnumOptions } from '@/components/domain';
import { EntityPicker } from '@/components/EntityPicker';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/form-controls';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/overlays';
import { ApiError, api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { applyServerErrors } from '@/lib/forms';
import { formatDate, formatDateTime, formatTime, fromIstInput, toDateInput, toIstInput } from '@/lib/utils';
import { useCase, useCasePickerOptions } from '@/features/cases/api';
import { useCourt, useCourtPickerOptions } from '@/features/courts/api';
import { useLawyerPickerOptions } from '@/features/team/api';
import { useHearingConflicts, type Hearing, type HearingConflict, type HearingDetail } from './api';

/** Everything that shows hearing data must refresh after a hearing write. */
export function useInvalidateHearings() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ['hearings'] });
    void qc.invalidateQueries({ queryKey: ['cases'] });
    void qc.invalidateQueries({ queryKey: ['dashboard'] });
    void qc.invalidateQueries({ queryKey: ['lawyers'] });
  };
}

function useDebounced<T>(value: T, ms = 400): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

// ============================================================================ Schedule / reschedule

const scheduleSchema = z.object({
  caseId: z.string().min(1, 'Choose the matter'),
  startAt: z.string().min(1, 'Choose date and time'),
  durationMinutes: z.coerce.number<string | number>().int().min(5, 'At least 5 minutes').max(480, 'At most 8 hours'),
  hearingType: z.enum(HEARING_TYPES),
  purpose: z.string().trim().max(500),
  causeListItemNo: z.string().trim().max(20),
  judgeName: z.string().trim().max(160),
  courtId: z.string(),
  courtLocationId: z.string(),
  courtroomId: z.string(),
  assignedLawyerId: z.string(),
  allowConflicts: z.boolean(),
  conflictOverrideReason: z.string().trim().max(500),
});
type ScheduleForm = z.input<typeof scheduleSchema>;
type ScheduleValues = z.output<typeof scheduleSchema>;
const SCHEDULE_FIELDS = Object.keys(scheduleSchema.shape);

export function ScheduleHearingDialog({
  open,
  onOpenChange,
  caseId,
  hearing,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** Preset matter (from the case workspace). */
  caseId?: string;
  /** Edit / reschedule an existing scheduled hearing. */
  hearing?: HearingDetail | Hearing;
  onSaved?: (h: Hearing) => void;
}) {
  const invalidate = useInvalidateHearings();
  const [formError, setFormError] = useState<string | null>(null);
  const [serverConflicts, setServerConflicts] = useState<HearingConflict[] | null>(null);
  const [labels, setLabels] = useState<{ case?: string; court?: string; lawyer?: string }>({});
  const editing = !!hearing;

  const form = useForm<ScheduleForm, unknown, ScheduleValues>({
    resolver: zodResolver(scheduleSchema),
    values: {
      caseId: hearing?.case.id ?? caseId ?? '',
      startAt: hearing ? toIstInput(hearing.startAt) : '',
      durationMinutes: hearing ? Math.round((new Date(hearing.endAt).getTime() - new Date(hearing.startAt).getTime()) / 60000) : 60,
      hearingType: hearing?.hearingType ?? 'FIRST_HEARING',
      purpose: hearing?.purpose ?? '',
      causeListItemNo: hearing?.causeListItemNo ?? '',
      judgeName: hearing?.judgeName ?? '',
      courtId: hearing?.court?.id ?? '',
      courtLocationId: hearing?.courtLocation?.id ?? '',
      courtroomId: hearing?.courtroom?.id ?? '',
      assignedLawyerId: hearing?.assignedLawyer?.id ?? '',
      allowConflicts: false,
      conflictOverrideReason: '',
    },
  });
  const { register, control, watch, setValue, formState } = form;
  const e = formState.errors;

  // Defaults from the matter: its court / bench and lead advocate.
  const selectedCaseId = watch('caseId');
  const matter = useCase(open && selectedCaseId ? selectedCaseId : undefined);
  useEffect(() => {
    if (!open || editing || !matter.data) return;
    const m = matter.data;
    setLabels((l) => ({ ...l, case: `${m.caseRef} · ${m.title}` }));
    if (!form.getValues('courtId') && m.court) {
      setValue('courtId', m.court.id);
      setLabels((l) => ({ ...l, court: m.court?.name }));
      if (m.courtLocation) setValue('courtLocationId', m.courtLocation.id);
    }
    const lead = m.advocates.find((a) => a.assignmentRole === 'LEAD');
    if (!form.getValues('assignedLawyerId') && lead) {
      setValue('assignedLawyerId', lead.lawyer.id);
      setLabels((l) => ({ ...l, lawyer: lead.lawyer.fullName }));
    }
    if (!form.getValues('judgeName') && m.judgeName) setValue('judgeName', m.judgeName);
  }, [open, editing, matter.data, form, setValue]);
  useEffect(() => {
    if (hearing) setLabels({ case: `${hearing.case.caseRef} · ${hearing.case.title}`, court: hearing.court?.name, lawyer: hearing.assignedLawyer?.fullName });
  }, [hearing]);

  const courtId = watch('courtId');
  const locationId = watch('courtLocationId');
  const court = useCourt(courtId || null);
  const location = court.data?.locations.find((l) => l.id === locationId);

  // Live conflict preview (the server re-checks on save).
  const startAt = useDebounced(fromIstInput(watch('startAt')));
  const duration = useDebounced(Number(watch('durationMinutes')) || 60);
  const lawyerId = watch('assignedLawyerId');
  const roomId = watch('courtroomId');
  const conflictsQ = useHearingConflicts({
    startAt: open ? startAt : null,
    durationMinutes: duration,
    assignedLawyerId: lawyerId || undefined,
    courtroomId: roomId || undefined,
    excludeHearingId: hearing?.id,
  });
  const conflicts = serverConflicts ?? conflictsQ.data ?? [];
  const blocking = conflicts.some((c) => c.blocking);
  const allow = watch('allowConflicts');

  const save = useMutation({
    mutationFn: (v: ScheduleValues) => {
      const body = {
        startAt: fromIstInput(v.startAt),
        durationMinutes: v.durationMinutes,
        hearingType: v.hearingType,
        purpose: v.purpose,
        causeListItemNo: v.causeListItemNo,
        judgeName: v.judgeName,
        courtId: v.courtId || null,
        courtLocationId: v.courtLocationId || null,
        courtroomId: v.courtroomId || null,
        assignedLawyerId: v.assignedLawyerId || null,
        allowConflicts: v.allowConflicts,
        conflictOverrideReason: v.allowConflicts ? v.conflictOverrideReason : undefined,
      };
      return editing
        ? api.patch<{ hearing: Hearing; warnings: HearingConflict[] } | Hearing>(`/hearings/${hearing.id}`, body)
        : api.post<{ hearing: Hearing; warnings: HearingConflict[] }>('/hearings', { ...body, caseId: v.caseId });
    },
    onSuccess: (r) => {
      const h = 'hearing' in r ? r.hearing : r;
      const warnings = 'warnings' in r ? r.warnings : [];
      invalidate();
      toast.success(editing ? 'Hearing updated' : `Hearing scheduled for ${formatDateTime(h.startAt)}`, {
        description: warnings.length ? `Note: ${warnings.length} other matter(s) are listed in the same court hall at this time.` : undefined,
      });
      onOpenChange(false);
      onSaved?.(h);
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === 'HEARING_CONFLICT') {
        const details = err.details as { conflicts?: HearingConflict[] } | undefined;
        setServerConflicts(details?.conflicts ?? []);
        setFormError('The assigned advocate is already booked at this time. Pick another time or advocate, or override with a reason.');
        return;
      }
      setFormError(applyServerErrors(err, form.setError, SCHEDULE_FIELDS));
    },
  });

  const close = (o: boolean) => {
    if (!o) {
      setFormError(null);
      setServerConflicts(null);
      if (!editing) {
        form.reset();
        setLabels({});
      }
    }
    onOpenChange(o);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent title={editing ? 'Edit / reschedule hearing' : 'Schedule a hearing'} description="Times are India Standard Time. The matter's next date updates automatically." wide>
        <form
          id="hearing-form"
          noValidate
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={form.handleSubmit((v) => {
            setFormError(null);
            save.mutate(v);
          })}
        >
          <div className="sm:col-span-2">
            <FormAlert message={formError} />
          </div>
          <Field label="Matter" htmlFor="caseId" required error={e.caseId?.message} className="sm:col-span-2">
            <Controller
              control={control}
              name="caseId"
              render={({ field }) => (
                <EntityPicker
                  id="caseId"
                  value={field.value}
                  selectedLabel={labels.case}
                  disabled={editing || !!caseId}
                  clearable={!editing && !caseId}
                  invalid={!!e.caseId}
                  useOptions={useCasePickerOptions}
                  placeholder="Search by case reference or title…"
                  onChange={(o) => {
                    field.onChange(o?.id ?? '');
                    setLabels((l) => ({ ...l, case: o?.label }));
                  }}
                />
              )}
            />
          </Field>
          <Field label="Date & time (IST)" htmlFor="startAt" required error={e.startAt?.message}>
            <Input id="startAt" type="datetime-local" step={300} aria-invalid={!!e.startAt} {...register('startAt', { onChange: () => setServerConflicts(null) })} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Duration (min)" htmlFor="durationMinutes" error={e.durationMinutes?.message}>
              <Input id="durationMinutes" type="number" min={5} max={480} step={5} {...register('durationMinutes', { onChange: () => setServerConflicts(null) })} />
            </Field>
            <Field label="Item no." htmlFor="causeListItemNo" hint="Cause list" error={e.causeListItemNo?.message}>
              <Input id="causeListItemNo" {...register('causeListItemNo')} />
            </Field>
          </div>
          <Field label="Hearing type" htmlFor="hearingType" required>
            <Select id="hearingType" {...register('hearingType')}>
              <EnumOptions labels={HEARING_TYPE_LABELS} />
            </Select>
          </Field>
          <Field label="Appearing advocate" htmlFor="assignedLawyerId" error={e.assignedLawyerId?.message}>
            <Controller
              control={control}
              name="assignedLawyerId"
              render={({ field }) => (
                <EntityPicker
                  id="assignedLawyerId"
                  value={field.value}
                  selectedLabel={labels.lawyer}
                  useOptions={useLawyerPickerOptions}
                  placeholder="Unassigned"
                  onChange={(o) => {
                    field.onChange(o?.id ?? '');
                    setServerConflicts(null);
                    setLabels((l) => ({ ...l, lawyer: o?.label }));
                  }}
                />
              )}
            />
          </Field>
          <Field label="Purpose" htmlFor="purpose" className="sm:col-span-2" error={e.purpose?.message}>
            <Input id="purpose" placeholder="e.g. Arguments on interim application" {...register('purpose')} />
          </Field>

          <fieldset className="grid gap-4 rounded-lg border p-3 sm:col-span-2 sm:grid-cols-3">
            <legend className="px-1 text-sm font-medium">Venue</legend>
            <Field label="Court" htmlFor="courtId" error={e.courtId?.message}>
              <Controller
                control={control}
                name="courtId"
                render={({ field }) => (
                  <EntityPicker
                    id="courtId"
                    value={field.value}
                    selectedLabel={labels.court}
                    useOptions={useCourtPickerOptions}
                    placeholder="Matter's court"
                    onChange={(o) => {
                      field.onChange(o?.id ?? '');
                      setValue('courtLocationId', '');
                      setValue('courtroomId', '');
                      setLabels((l) => ({ ...l, court: o?.label }));
                    }}
                  />
                )}
              />
            </Field>
            <Field label="Bench / complex" htmlFor="courtLocationId" error={e.courtLocationId?.message}>
              <Select id="courtLocationId" disabled={!courtId || !court.data?.locations.length} {...register('courtLocationId', { onChange: () => setValue('courtroomId', '') })}>
                <option value="">{court.isFetching ? 'Loading…' : 'Not specified'}</option>
                {court.data?.locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.benchName}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Court hall" htmlFor="courtroomId" error={e.courtroomId?.message}>
              <Select id="courtroomId" disabled={!location?.courtrooms.length} {...register('courtroomId', { onChange: () => setServerConflicts(null) })}>
                <option value="">Not specified</option>
                {location?.courtrooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.roomNumber}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Judge / coram" htmlFor="judgeName" className="sm:col-span-3" error={e.judgeName?.message}>
              <Input id="judgeName" {...register('judgeName')} />
            </Field>
          </fieldset>

          {conflicts.length ? (
            <div className="grid gap-2 sm:col-span-2" aria-live="polite">
              {conflicts.map((c) => (
                <div
                  key={`${c.kind}-${c.hearingId}`}
                  className={c.blocking ? 'flex gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-2.5 text-sm' : 'flex gap-2 rounded-md border bg-muted/50 p-2.5 text-sm'}
                >
                  {c.blocking ? <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden /> : <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />}
                  <span>
                    <strong>{c.kind === 'ADVOCATE' ? 'Advocate double-booked' : 'Same court hall'}</strong> · {c.caseRef ? `${c.caseRef} — ` : ''}
                    {c.caseTitle}, {formatTime(c.startAt)}–{formatTime(c.endAt)}
                    {c.blocking ? '' : ' (informational — several matters are routinely listed in one hall)'}
                  </span>
                </div>
              ))}
              {blocking ? (
                <div className="grid gap-2 rounded-md border p-3">
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <Checkbox {...register('allowConflicts')} /> Schedule anyway (override is recorded in the audit log)
                  </label>
                  {allow ? (
                    <Field label="Reason for override" htmlFor="conflictOverrideReason" required error={e.conflictOverrideReason?.message}>
                      <Textarea id="conflictOverrideReason" rows={2} placeholder="e.g. Senior counsel will appear in the other matter" {...register('conflictOverrideReason')} />
                    </Field>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => close(false)}>
            Cancel
          </Button>
          <Button type="submit" form="hearing-form" loading={save.isPending} disabled={blocking && !allow} title={blocking && !allow ? 'Resolve or override the advocate conflict first' : undefined}>
            {editing ? 'Save changes' : 'Schedule hearing'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================ Outcome

const outcomeSchema = z
  .object({
    status: z.enum(['COMPLETED', 'ADJOURNED']),
    outcomeSummary: z.string().trim().max(2000),
    adjournmentReason: z.string().trim().max(500),
    orderSummary: z.string().trim().max(5000),
    nextHearingAt: z.string(),
    /** BL-R1-03: the court has not fixed the next date yet. */
    nextDateAwaited: z.boolean(),
    nextHearingType: z.enum(HEARING_TYPES),
    nextPurpose: z.string().trim().max(500),
  })
  .refine((v) => v.status !== 'ADJOURNED' || !!v.adjournmentReason, { path: ['adjournmentReason'], message: 'Give the reason for the adjournment' })
  .refine((v) => v.status !== 'ADJOURNED' || !!v.nextHearingAt || v.nextDateAwaited, {
    path: ['nextHearingAt'],
    message: 'An adjourned matter needs the next date of hearing, or tick "Next date awaited"',
  });
type OutcomeForm = z.infer<typeof outcomeSchema>;

/** Mirrors backend hearings.types.ts RelatedTaskDto. */
export interface RelatedTask {
  id: string;
  title: string;
  dueDate: string | null;
  status: string;
  assignee: { id: string; fullName: string } | null;
}

interface OutcomeResult {
  hearing: Hearing;
  followUp: Hearing | null;
  warnings: HearingConflict[];
  /** Open tasks due on or before the adjourned date, offered for re-dating (never moved automatically). */
  relatedTasks: RelatedTask[];
}

export function OutcomeDialog({ hearing, open, onOpenChange }: { hearing: Hearing; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { can } = useAuth();
  const invalidate = useInvalidateHearings();
  const [formError, setFormError] = useState<string | null>(null);
  const [redate, setRedate] = useState<{ tasks: RelatedTask[]; nextAt: string } | null>(null);
  const form = useForm<OutcomeForm>({
    resolver: zodResolver(outcomeSchema),
    defaultValues: {
      status: 'ADJOURNED',
      outcomeSummary: '',
      adjournmentReason: '',
      orderSummary: '',
      nextHearingAt: '',
      nextDateAwaited: false,
      nextHearingType: hearing.hearingType,
      nextPurpose: '',
    },
  });
  const e = form.formState.errors;
  const status = form.watch('status');
  const awaited = status === 'ADJOURNED' && form.watch('nextDateAwaited');
  const save = useMutation({
    mutationFn: (v: OutcomeForm) => {
      const dateAwaited = v.status === 'ADJOURNED' && v.nextDateAwaited;
      const nextAt = dateAwaited ? null : fromIstInput(v.nextHearingAt);
      return api.post<OutcomeResult>(`/hearings/${hearing.id}/outcome`, {
        status: v.status,
        outcomeSummary: v.outcomeSummary,
        adjournmentReason: v.status === 'ADJOURNED' ? v.adjournmentReason : undefined,
        orderSummary: v.orderSummary,
        nextHearingAt: nextAt ?? undefined,
        nextDateAwaited: dateAwaited ? true : undefined,
        nextHearingType: nextAt ? v.nextHearingType : undefined,
        nextPurpose: nextAt ? v.nextPurpose : undefined,
      });
    },
    onSuccess: (r) => {
      invalidate();
      toast.success('Outcome recorded', {
        description: r.followUp ? `Next date: ${formatDateTime(r.followUp.startAt)}` : r.hearing.status === 'ADJOURNED' ? 'Next date awaited' : undefined,
      });
      onOpenChange(false);
      if (r.followUp && r.relatedTasks?.length && can('tasks:write')) setRedate({ tasks: r.relatedTasks, nextAt: r.followUp.startAt });
    },
    onError: (err) =>
      setFormError(
        applyServerErrors(err, form.setError, ['status', 'outcomeSummary', 'adjournmentReason', 'orderSummary', 'nextHearingAt', 'nextDateAwaited', 'nextHearingType', 'nextPurpose']),
      ),
  });
  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent title="Record hearing outcome" description={`${hearing.case.caseRef} · ${formatDateTime(hearing.startAt)}`} wide>
          <form id="outcome-form" noValidate className="grid gap-4 sm:grid-cols-2" onSubmit={form.handleSubmit((v) => save.mutate(v))}>
            <div className="sm:col-span-2">
              <FormAlert message={formError} />
            </div>
            <fieldset className="flex gap-4 sm:col-span-2">
              <legend className="mb-1.5 text-sm font-medium">What happened?</legend>
              <label className="flex items-center gap-2 text-sm">
                <input type="radio" value="ADJOURNED" className="accent-primary" {...form.register('status')} /> Adjourned to a next date
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="radio" value="COMPLETED" className="accent-primary" {...form.register('status')} /> Heard / completed
              </label>
            </fieldset>
            {status === 'ADJOURNED' ? (
              <Field label="Reason for adjournment" htmlFor="adjournmentReason" required error={e.adjournmentReason?.message} className="sm:col-span-2">
                <Input id="adjournmentReason" placeholder="e.g. Presiding officer on leave" {...form.register('adjournmentReason')} />
              </Field>
            ) : null}
            <Field label="Proceedings / outcome" htmlFor="outcomeSummary" error={e.outcomeSummary?.message} className="sm:col-span-2">
              <Textarea id="outcomeSummary" rows={2} {...form.register('outcomeSummary')} />
            </Field>
            <Field label="Order passed" htmlFor="orderSummary" error={e.orderSummary?.message} className="sm:col-span-2">
              <Textarea id="orderSummary" rows={2} {...form.register('orderSummary')} />
            </Field>
            <Field
              label={status === 'ADJOURNED' ? 'Next date of hearing (IST)' : 'Next date (optional)'}
              htmlFor="nextHearingAt"
              required={status === 'ADJOURNED' && !awaited}
              error={e.nextHearingAt?.message}
            >
              <Input id="nextHearingAt" type="datetime-local" step={300} disabled={awaited} {...form.register('nextHearingAt')} />
            </Field>
            <Field label="Next hearing type" htmlFor="nextHearingType">
              <Select id="nextHearingType" disabled={awaited} {...form.register('nextHearingType')}>
                <EnumOptions labels={HEARING_TYPE_LABELS} />
              </Select>
            </Field>
            {status === 'ADJOURNED' ? (
              <label className="flex items-center gap-2 text-sm sm:col-span-2">
                <Checkbox
                  {...form.register('nextDateAwaited', {
                    onChange: (ev: { target: { checked: boolean } }) => {
                      if (ev.target.checked) form.setValue('nextHearingAt', '');
                      form.clearErrors('nextHearingAt');
                    },
                  })}
                />
                Next date awaited (the court has not fixed it yet; no follow-up hearing is created)
              </label>
            ) : null}
            <Field label="Next purpose" htmlFor="nextPurpose" className="sm:col-span-2">
              <Input id="nextPurpose" disabled={awaited} {...form.register('nextPurpose')} />
            </Field>
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" form="outcome-form" loading={save.isPending}>
              Record outcome
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {redate ? (
        <RedateTasksDialog
          caseRef={hearing.case.caseRef}
          oldDate={hearing.startAt}
          nextAt={redate.nextAt}
          tasks={redate.tasks}
          open
          onOpenChange={(o) => !o && setRedate(null)}
        />
      ) : null}
    </>
  );
}

/** Same convention as the task form: a due date means 18:00 IST on that day. */
const dueToIso = (d: string) => new Date(`${d}T18:00:00+05:30`).toISOString();

/**
 * BL-R1-03: after an adjournment, offer to move tasks that were planned around the old date.
 * Only the ticked tasks change (existing PATCH /tasks/:id); nothing is selected by default.
 */
export function RedateTasksDialog({
  caseRef,
  oldDate,
  nextAt,
  tasks,
  open,
  onOpenChange,
}: {
  caseRef: string;
  oldDate: string;
  nextAt: string;
  tasks: RelatedTask[];
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const qc = useQueryClient();
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  // Default: the working day before the next hearing (editable).
  const [dueDate, setDueDate] = useState(() => toDateInput(new Date(new Date(nextAt).getTime() - 86_400_000)));
  const [error, setError] = useState<string | null>(null);
  const toggle = (id: string, on: boolean) =>
    setSelected((cur) => {
      const next = new Set(cur);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  const move = useMutation({
    mutationFn: async () => {
      const ids = [...selected];
      const results = await Promise.allSettled(ids.map((id) => api.patch(`/tasks/${id}`, { dueDate: dueToIso(dueDate) })));
      return { moved: results.filter((r) => r.status === 'fulfilled').length, failed: results.filter((r) => r.status === 'rejected').length };
    },
    onSuccess: ({ moved, failed }) => {
      void qc.invalidateQueries({ queryKey: ['tasks'] });
      void qc.invalidateQueries({ queryKey: ['cases'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      if (failed) {
        setError(`${moved} task(s) moved; ${failed} could not be updated. You may not be allowed to edit them.`);
        return;
      }
      toast.success(`${moved} task${moved === 1 ? '' : 's'} moved to ${formatDate(dueToIso(dueDate))}`);
      onOpenChange(false);
    },
    onError: (err) => setError(errorMessage(err)),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Re-date related tasks?"
        description={`These open tasks on ${caseRef} were due on or before the adjourned date (${formatDate(oldDate)}). Tick the ones to move; the rest stay as they are.`}
      >
        <div className="grid gap-4">
          <FormAlert message={error} />
          <ul className="grid max-h-64 gap-1 overflow-y-auto rounded-md border p-2" aria-label="Related tasks">
            {tasks.map((t) => (
              <li key={t.id}>
                <label className="flex items-start gap-2 rounded px-1 py-1.5 text-sm hover:bg-muted/50">
                  <Checkbox className="mt-0.5" checked={selected.has(t.id)} onChange={(ev) => toggle(t.id, ev.target.checked)} />
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{t.title}</span>
                    <span className="block text-xs text-muted-foreground">
                      Due {formatDate(t.dueDate)}
                      {t.assignee ? ` · ${t.assignee.fullName}` : ''}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <Field label="New due date" htmlFor="redate-due" required hint={`Next hearing: ${formatDateTime(nextAt)}`}>
            <Input id="redate-due" type="date" value={dueDate} onChange={(ev) => setDueDate(ev.target.value)} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Skip
          </Button>
          <Button disabled={selected.size === 0 || !dueDate} loading={move.isPending} onClick={() => move.mutate()}>
            Move {selected.size || ''} task{selected.size === 1 ? '' : 's'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================ Cancel

export function CancelHearingDialog({ hearing, open, onOpenChange }: { hearing: Hearing; open: boolean; onOpenChange: (o: boolean) => void }) {
  const invalidate = useInvalidateHearings();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const cancel = useMutation({
    mutationFn: () => api.post(`/hearings/${hearing.id}/cancel`, { reason }),
    onSuccess: () => {
      invalidate();
      toast.success('Hearing cancelled');
      setReason('');
      onOpenChange(false);
    },
    onError: (err) => setError(err instanceof ApiError ? (err.fieldErrors.reason ?? err.message) : String(err)),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Cancel hearing?" description={`${hearing.case.caseRef} · ${formatDateTime(hearing.startAt)}. The cancellation is kept in the matter timeline.`}>
        <Field label="Reason" htmlFor="cancel-reason" required error={error ?? undefined}>
          <Textarea id="cancel-reason" rows={2} value={reason} onChange={(ev) => setReason(ev.target.value)} placeholder="e.g. Matter withdrawn from cause list" />
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Keep hearing
          </Button>
          <Button variant="destructive" loading={cancel.isPending} disabled={reason.trim().length < 3} onClick={() => cancel.mutate()}>
            Cancel hearing
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
