import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ASSIGNMENT_ROLE_LABELS, HEARING_TYPE_LABELS, TASK_STATUS_LABELS } from '@lexflow/shared';
import type { ReactNode } from 'react';
import { useMemo, useState } from 'react';
import { useForm, useWatch, type UseFormRegisterReturn } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { ErrorState, FormAlert, LoadingRows } from '@/components/common';
import { EntityPicker, type OptionsHook } from '@/components/EntityPicker';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Textarea } from '@/components/ui/form-controls';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/overlays';
import { ApiError } from '@/lib/api';
import { applyServerErrors } from '@/lib/forms';
import { formatDate, formatDateTime } from '@/lib/utils';
import { handOverWork, useHandoverPreview, useLawyerPickerOptions, type LawyerDetail } from './api';

const handoverSchema = z.object({
  // Optional: react-hook-form reports a disabled checkbox (nothing of that kind to move) as undefined.
  cases: z.boolean().optional(),
  hearings: z.boolean().optional(),
  tasks: z.boolean().optional(),
  note: z.string().trim().max(500, 'At most 500 characters'),
});
type HandoverForm = z.infer<typeof handoverSchema>;
const HANDOVER_FIELDS = Object.keys(handoverSchema.shape);

/** Advocate picker that never offers the advocate whose work is being handed over. */
const excluding =
  (source: OptionsHook, excludedId: string): OptionsHook =>
  (search, enabled) => {
    const r = source(search, enabled);
    return { ...r, data: r.data?.filter((o) => o.id !== excludedId) };
  };

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** BL-R1-07: move an advocate's matters, future hearings and open tasks to a colleague in one step. */
export function HandoverDialog(props: { open: boolean; onOpenChange: (o: boolean) => void; lawyer: LawyerDetail }) {
  // Remounted on each open so the form always starts fresh.
  return <HandoverDialogInner key={props.open ? 'open' : 'closed'} {...props} />;
}

function HandoverDialogInner({ open, onOpenChange, lawyer }: { open: boolean; onOpenChange: (o: boolean) => void; lawyer: LawyerDetail }) {
  const qc = useQueryClient();
  const [target, setTarget] = useState<{ id: string; label: string } | null>(null);
  const preview = useHandoverPreview(lawyer.id, open, target?.id);
  const [formError, setFormError] = useState<string | null>(null);
  const [targetError, setTargetError] = useState<string | undefined>(undefined);
  const useTargetOptions = useMemo(() => excluding(useLawyerPickerOptions, lawyer.id), [lawyer.id]);
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors },
  } = useForm<HandoverForm>({ resolver: zodResolver(handoverSchema), defaultValues: { cases: true, hearings: true, tasks: true, note: '' } });

  const counts = preview.data?.counts;
  const [cases, hearings, tasks] = useWatch({ control, name: ['cases', 'hearings', 'tasks'] });
  const total = counts ? counts.cases + counts.hearings + counts.tasks : 0;
  const chosen = counts ? (cases ? counts.cases : 0) + (hearings ? counts.hearings : 0) + (tasks ? counts.tasks : 0) : 0;

  const submit = useMutation({
    mutationFn: (v: HandoverForm) =>
      handOverWork(lawyer.id, {
        toLawyerId: target!.id,
        cases: !!v.cases && (counts?.cases ?? 0) > 0,
        hearings: !!v.hearings && (counts?.hearings ?? 0) > 0,
        tasks: !!v.tasks && (counts?.tasks ?? 0) > 0,
        note: v.note || null,
      }),
    onSuccess: (r) => {
      for (const key of ['lawyers', 'cases', 'hearings', 'tasks', 'dashboard']) void qc.invalidateQueries({ queryKey: [key] });
      const parts = [
        r.moved.cases ? plural(r.moved.cases, 'matter') : null,
        r.moved.hearings ? plural(r.moved.hearings, 'hearing') : null,
        r.moved.tasks ? plural(r.moved.tasks, 'task') : null,
      ].filter(Boolean);
      toast.success(`Handed over ${parts.join(', ') || 'nothing'} to ${r.to.fullName}`);
      const kept = [
        r.skipped.hearings ? plural(r.skipped.hearings, 'hearing') : null,
        r.skipped.tasks ? plural(r.skipped.tasks, 'task') : null,
      ].filter(Boolean);
      if (kept.length) {
        toast.warning(
          `${kept.join(' and ')} stayed with ${r.from.fullName}: ${r.to.fullName} is not on those matters. Hand the matters over too, or assign ${r.to.fullName} to them first.`,
          { duration: 12_000 },
        );
      }
      if (r.hearingClashes.length) {
        toast.warning(
          `${plural(r.hearingClashes.length, 'moved hearing')} overlap${r.hearingClashes.length === 1 ? 's' : ''} ${r.to.fullName}'s diary: ${r.hearingClashes
            .map((c) => `${c.caseRef} on ${formatDateTime(c.startAt)}`)
            .join('; ')}`,
          { duration: 10000 },
        );
      }
      onOpenChange(false);
    },
    onError: (err) => {
      const targetMsg = err instanceof ApiError ? err.fieldErrors.toLawyerId : undefined;
      if (targetMsg) return setTargetError(targetMsg);
      setFormError(applyServerErrors(err, setError, HANDOVER_FIELDS));
    },
  });

  const disabledReason = !counts
    ? 'Loading what can be handed over…'
    : total === 0
      ? `${lawyer.fullName} has no active matters, upcoming hearings or open tasks to hand over.`
      : chosen === 0
        ? 'Tick at least one kind of work that has items to move.'
        : !target
          ? 'Choose the advocate who will take over.'
          : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={`Hand over ${lawyer.fullName}'s work`}
        description="Use when an advocate leaves or goes on leave. Everything ticked moves in one step; each moved item is audited and the new advocate is notified."
        wide
      >
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={handleSubmit((v) => {
            if (disabledReason) return setFormError(disabledReason);
            setFormError(null);
            setTargetError(undefined);
            submit.mutate(v);
          })}
        >
          <FormAlert message={formError} />
          {preview.isPending ? (
            <LoadingRows rows={3} />
          ) : preview.isError ? (
            <ErrorState error={preview.error} onRetry={() => void preview.refetch()} />
          ) : (
            <div className="grid gap-3">
              <WorkGroup
                id="handover-cases"
                label="Active matters"
                hint="Roles carry over; a lead advocate's replacement becomes the lead."
                count={preview.data.counts.cases}
                shown={preview.data.cases.length}
                checkbox={register('cases')}
              >
                {preview.data.cases.map((a) => (
                  <li key={a.assignmentId}>
                    {a.case.caseRef} — {a.case.title} <span className="text-muted-foreground">({ASSIGNMENT_ROLE_LABELS[a.assignmentRole]})</span>
                  </li>
                ))}
              </WorkGroup>
              <WorkGroup id="handover-hearings" label="Upcoming hearings" hint="Scheduled hearings from now on; past hearings stay as recorded." count={preview.data.counts.hearings} shown={preview.data.hearings.length} checkbox={register('hearings')}>
                {preview.data.hearings.map((h) => (
                  <li key={h.id}>
                    {formatDateTime(h.startAt)} · {h.case.caseRef} <span className="text-muted-foreground">({HEARING_TYPE_LABELS[h.hearingType]})</span>
                  </li>
                ))}
              </WorkGroup>
              <WorkGroup id="handover-tasks" label="Open tasks" hint="Tasks not yet done." count={preview.data.counts.tasks} shown={preview.data.tasks.length} checkbox={register('tasks')}>
                {preview.data.tasks.map((t) => (
                  <li key={t.id}>
                    {t.title}
                    <span className="text-muted-foreground">
                      {' '}
                      ({TASK_STATUS_LABELS[t.status]}
                      {t.dueDate ? ` · due ${formatDate(t.dueDate)}` : ''}
                      {t.case ? ` · ${t.case.caseRef}` : ''})
                    </span>
                  </li>
                ))}
              </WorkGroup>
              {target && preview.data.staysBehind && (preview.data.staysBehind.hearings > 0 || preview.data.staysBehind.tasks > 0) ? (
                <p role="status" className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs">
                  {/* The count assumes the matters move too; without them, more can stay behind. */}
                  {cases ? '' : 'At least '}
                  {[
                    preview.data.staysBehind.hearings ? `${preview.data.staysBehind.hearings} hearing${preview.data.staysBehind.hearings === 1 ? '' : 's'}` : null,
                    preview.data.staysBehind.tasks ? `${preview.data.staysBehind.tasks} task${preview.data.staysBehind.tasks === 1 ? '' : 's'}` : null,
                  ]
                    .filter(Boolean)
                    .join(' and ')}{' '}
                  will stay with {lawyer.fullName}: {target.label} cannot open those matters. Assign {target.label} to them first if they should move.
                </p>
              ) : null}
              {hearings && !cases && preview.data.counts.hearings > 0 ? (
                <p className="text-xs text-muted-foreground">
                  Hearings move without their matters: the new advocate will only see them if already assigned to those matters or if they have firm-wide case access.
                </p>
              ) : null}
            </div>
          )}

          <Field label="Hand over to" htmlFor="handover-target" required error={targetError} hint="Active advocates of the firm, with their current workload.">
            <EntityPicker
              id="handover-target"
              invalid={!!targetError}
              value={target?.id} selectedLabel={target?.label} useOptions={useTargetOptions} onChange={(o) => {
                setTarget(o ? { id: o.id, label: o.label } : null);
                setTargetError(undefined);
              }}
              placeholder="Search advocates"
            />
          </Field>
          <Field label="Note (optional)" htmlFor="handover-note" error={errors.note?.message} hint="Recorded on each matter's timeline and included in the notification.">
            <Textarea id="handover-note" rows={2} maxLength={500} placeholder="e.g. On leave until 15 Jan; see file notes for pending drafts" {...register('note')} />
          </Field>

          <DialogFooter className="items-center">
            {disabledReason && counts ? <p className="mr-auto text-xs text-muted-foreground">{disabledReason}</p> : null}
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!!disabledReason} title={disabledReason ?? undefined} loading={submit.isPending}>
              {chosen ? `Hand over ${plural(chosen, 'item')}` : 'Hand over'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function WorkGroup({
  id,
  label,
  hint,
  count,
  shown,
  checkbox,
  children,
}: {
  id: string;
  label: string;
  hint: string;
  count: number;
  shown: number;
  checkbox: UseFormRegisterReturn;
  children: ReactNode;
}) {
  return (
    <div className="rounded-md border p-3">
      <label htmlFor={id} className="flex items-start gap-2">
        <Checkbox id={id} className="mt-0.5" disabled={count === 0} {...checkbox} />
        <span className="flex-1">
          <span className="text-sm font-medium">
            {label} <span className="tabular-nums text-muted-foreground">({count})</span>
          </span>
          <span className="block text-xs text-muted-foreground">{count === 0 ? 'Nothing to move.' : hint}</span>
        </span>
      </label>
      {count > 0 ? (
        <ul className="mt-2 ml-6 grid gap-0.5 text-xs">
          {children}
          {count > shown ? <li className="text-muted-foreground">and {count - shown} more</li> : null}
        </ul>
      ) : null}
    </div>
  );
}
