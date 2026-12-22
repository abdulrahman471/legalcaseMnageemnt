import { HEARING_TYPE_LABELS } from '@lexflow/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ClipboardCopy, FileText, Gavel, Info, ListChecks, ListPlus, Lock, MessageSquareText, NotebookPen, Sparkles, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { ConfirmDialog, ErrorState } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Checkbox, Label, Select } from '@/components/ui/form-controls';
import { Badge, Card, CardContent, CardHeader, CardTitle, Skeleton } from '@/components/ui/surfaces';
import { caseKeys } from '@/features/cases/api';
import { useHearings } from '@/features/hearings/api';
import { TaskFormDialog } from '@/features/tasks/TaskDialogs';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cn, formatDate, formatDateTime } from '@/lib/utils';
import { draftTitle, draftToText, useAiStatus, useDraft, type AiDraft, type DraftKind, type DraftSource } from './api';

/**
 * Matter assistant: drafts a case brief, a hearing checklist, a client update or suggested next steps
 * from this matter's own records. A draft lives only in this panel until a person copies it, saves it
 * as an internal note, or turns a suggested step into a task through the normal task form.
 */
export function MatterAssistant({ caseId, writable }: { caseId: string; writable: boolean }) {
  const { can } = useAuth();
  const status = useAiStatus();

  if (status.isPending) return <Skeleton className="h-40 w-full" />;
  if (status.isError) return <ErrorState error={status.error} onRetry={() => void status.refetch()} />;

  const s = status.data;
  if (!s.canUse) {
    return (
      <Card>
        <CardContent className="flex flex-col items-start gap-3 py-8 sm:flex-row sm:items-center">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
            <Lock className="size-5" />
          </span>
          <div className="grid gap-1">
            <p className="font-medium">The matter assistant is off</p>
            <p className="text-sm text-muted-foreground">{s.reason}</p>
            <p className="text-sm text-muted-foreground">
              When it is on, it drafts a case brief, a hearing checklist, next steps or a client update from this matter’s records, for an advocate to check. Nothing is saved
              unless a person saves it.
            </p>
          </div>
          {s.canManage && s.serverConfigured ? (
            <Button asChild variant="outline" className="sm:ml-auto">
              <Link to="/settings/organization">Open AI settings</Link>
            </Button>
          ) : null}
        </CardContent>
      </Card>
    );
  }

  return <AssistantWorkspace caseId={caseId} writable={writable} canNotes={can('notes:read')} canHearings={can('hearings:read')} masked={!s.includePartyNames} />;
}

function AssistantWorkspace({
  caseId,
  writable,
  canNotes,
  canHearings,
  masked,
}: {
  caseId: string;
  writable: boolean;
  canNotes: boolean;
  canHearings: boolean;
  masked: boolean;
}) {
  const [includeNotes, setIncludeNotes] = useState(true);
  const hearings = useHearings({ caseId, page: 1, limit: 50, sortBy: 'startAt', sortOrder: 'asc' }, canHearings);
  const choices = useMemo(() => (hearings.data?.data ?? []).filter((h) => h.status !== 'CANCELLED'), [hearings.data]);
  // Default to the next upcoming hearing, else the most recent one.
  // Captured once when the panel opens, so the default does not shift between renders.
  const [openedAt] = useState(() => Date.now());
  const defaultHearing = useMemo(
    () => choices.find((h) => new Date(h.startAt).getTime() >= openedAt - 12 * 3600_000) ?? choices.at(-1),
    [choices, openedAt],
  );
  const [hearingId, setHearingId] = useState<string>('');
  const selectedHearing = hearingId || defaultHearing?.id || '';

  const draft = useDraft(caseId);
  const [kind, setKind] = useState<DraftKind | null>(null);
  const run = (k: DraftKind) => {
    setKind(k);
    draft.mutate(
      { kind: k, includeNotes: canNotes && includeNotes, ...(k === 'hearing_prep' ? { hearingId: selectedHearing } : {}) },
      { onError: (err) => toast.error(errorMessage(err, 'The draft could not be made')) },
    );
  };

  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center gap-2">
          <Sparkles className="size-4 text-primary" />
          <CardTitle className="text-base">Matter assistant</CardTitle>
          <Badge tone="gold">Draft only</Badge>
        </CardHeader>
        <CardContent className="grid gap-4">
          <p className="text-sm text-muted-foreground">
            Drafts are made from this matter’s records that you can open: case details, hearings, tasks, document titles, the timeline
            {canNotes ? ' and, if you choose, internal notes' : ''}. Document contents are not sent.{' '}
            {masked ? 'Party and client names are replaced with placeholders before anything leaves LEXFLOW.' : 'Your firm has chosen to send party names.'}
          </p>

          <div className="grid gap-3 lg:grid-cols-2">
            <div className="flex flex-col gap-2 rounded-lg border p-3">
              <p className="flex items-center gap-2 text-sm font-medium">
                <FileText className="size-4 text-muted-foreground" /> Case brief
              </p>
              <p className="text-xs text-muted-foreground">Where the matter stands, its history, pending work and gaps in the record.</p>
              <Button className="mt-auto w-fit" onClick={() => run('case_brief')} disabled={draft.isPending}>
                <Sparkles /> {draft.isPending && kind === 'case_brief' ? 'Drafting…' : 'Draft case brief'}
              </Button>
            </div>

            <div className="flex flex-col gap-2 rounded-lg border p-3">
              <p className="flex items-center gap-2 text-sm font-medium">
                <Gavel className="size-4 text-muted-foreground" /> Hearing preparation
              </p>
              {!canHearings ? (
                <p className="text-xs text-muted-foreground">You need permission to view hearings to prepare for one.</p>
              ) : choices.length === 0 ? (
                <p className="text-xs text-muted-foreground">{hearings.isPending ? 'Loading hearings…' : 'This matter has no hearings to prepare for.'}</p>
              ) : (
                <>
                  <Label htmlFor="ai-hearing" className="text-xs text-muted-foreground">
                    Hearing
                  </Label>
                  <Select id="ai-hearing" value={selectedHearing} onChange={(e) => setHearingId(e.target.value)} disabled={draft.isPending}>
                    {choices.map((h) => (
                      <option key={h.id} value={h.id}>
                        {formatDateTime(h.startAt)} · {h.purpose || HEARING_TYPE_LABELS[h.hearingType]}
                      </option>
                    ))}
                  </Select>
                </>
              )}
              <Button
                variant="outline"
                className="mt-auto w-fit"
                onClick={() => run('hearing_prep')}
                disabled={draft.isPending || !canHearings || !selectedHearing}
                title={!canHearings ? 'You need permission to view hearings' : !selectedHearing ? 'This matter has no hearings' : undefined}
              >
                <Sparkles /> {draft.isPending && kind === 'hearing_prep' ? 'Drafting…' : 'Prepare checklist'}
              </Button>
            </div>

            <div className="flex flex-col gap-2 rounded-lg border p-3">
              <p className="flex items-center gap-2 text-sm font-medium">
                <ListChecks className="size-4 text-muted-foreground" /> Next steps
              </p>
              <p className="text-xs text-muted-foreground">Practical actions for the next week and before the next hearing. Any of them can become a task after you check it.</p>
              <Button variant="outline" className="mt-auto w-fit" onClick={() => run('next_steps')} disabled={draft.isPending}>
                <Sparkles /> {draft.isPending && kind === 'next_steps' ? 'Drafting…' : 'Suggest next steps'}
              </Button>
            </div>

            <div className="flex flex-col gap-2 rounded-lg border p-3">
              <p className="flex items-center gap-2 text-sm font-medium">
                <MessageSquareText className="size-4 text-muted-foreground" /> Client update
              </p>
              <p className="text-xs text-muted-foreground">
                A plain-language progress update for you to edit and send yourself. Internal notes are never used, and nothing is sent to the client.
              </p>
              <Button variant="outline" className="mt-auto w-fit" onClick={() => run('client_update')} disabled={draft.isPending}>
                <Sparkles /> {draft.isPending && kind === 'client_update' ? 'Drafting…' : 'Draft client update'}
              </Button>
            </div>
          </div>

          {canNotes ? (
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={includeNotes} onChange={(e) => setIncludeNotes(e.target.checked)} disabled={draft.isPending} />
              Include internal notes <span className="text-xs text-muted-foreground">(never in a client update)</span>
            </label>
          ) : null}

          {draft.isPending ? (
            <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
              <span className="size-2 animate-pulse rounded-full bg-primary" /> Drafting. This can take up to a minute.
            </p>
          ) : null}
        </CardContent>
      </Card>

      {draft.isError ? <ErrorState error={draft.error} onRetry={() => kind && run(kind)} /> : null}
      {draft.data && !draft.isPending ? <DraftView draft={draft.data} caseId={caseId} writable={writable} onDiscard={() => draft.reset()} /> : null}
    </div>
  );
}

const sourceHref = (caseId: string, s: DraftSource): string => {
  switch (s.type) {
    case 'hearing':
      return `/hearings/${s.id}`;
    case 'document':
    case 'excerpt':
      return `/documents/${s.id}`;
    case 'party':
      return `/cases/${caseId}?tab=parties`;
    case 'task':
      return `/cases/${caseId}?tab=tasks`;
    case 'note':
      return `/cases/${caseId}?tab=notes`;
    case 'event':
      return `/cases/${caseId}?tab=timeline`;
    default:
      return `/cases/${caseId}`;
  }
};

/** A task title from a suggested step: first sentence, at most 200 characters, cut at a word. */
const taskTitle = (text: string): string => {
  const first = (text.split(/(?<=[.;])\s/)[0] ?? text).replace(/[.;]$/, '').trim();
  if (first.length <= 200) return first;
  const cut = first.slice(0, 199);
  return `${cut.slice(0, cut.lastIndexOf(' ') > 120 ? cut.lastIndexOf(' ') : 199)}…`;
};

function SourceChip({ caseId, source }: { caseId: string; source: DraftSource }) {
  return (
    <Link
      to={sourceHref(caseId, source)}
      title={`${source.label}${source.date ? ` · ${formatDate(source.date)}` : ''}`}
      className="inline-flex max-w-56 items-center gap-1 rounded border bg-muted/50 px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
    >
      <span className="font-mono">{source.key}</span>
      <span className="truncate">{source.label}</span>
    </Link>
  );
}

function DraftView({ draft, caseId, writable, onDiscard }: { draft: AiDraft; caseId: string; writable: boolean; onDiscard: () => void }) {
  const { user, can } = useAuth();
  const qc = useQueryClient();
  const [confirmSave, setConfirmSave] = useState(false);
  const [taskFrom, setTaskFrom] = useState<string | null>(null);
  const canSave = writable && can('notes:write') && can('cases:write');
  const canAddTask = draft.kind === 'next_steps' && writable && can('tasks:write');
  const header = `[AI-assisted draft (${draft.model}), reviewed and saved by ${user?.fullName ?? 'a team member'} on ${formatDateTime(new Date())}. Check it against the record before relying on it.]`;

  const save = useMutation({
    mutationFn: () => api.post(`/cases/${caseId}/notes`, { body: draftToText(draft, header) }),
    onSuccess: () => {
      setConfirmSave(false);
      toast.success('Saved as an internal note');
      void qc.invalidateQueries({ queryKey: caseKeys.notes(caseId) });
      void qc.invalidateQueries({ queryKey: caseKeys.detail(caseId) });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(draftToText(draft, '[AI-assisted draft. Check it against the record before relying on it.]'));
      toast.success('Draft copied');
    } catch {
      toast.error('Your browser blocked copying');
    }
  };

  return (
    <Card className="border-primary/30">
      <CardHeader className="flex flex-row flex-wrap items-center gap-2">
        <CardTitle className="text-base">{draftTitle(draft.kind)}</CardTitle>
        <Badge tone="warning">AI draft · not saved</Badge>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => void copy()}>
            <ClipboardCopy /> Copy
          </Button>
          {canSave ? (
            <Button size="sm" variant="outline" onClick={() => setConfirmSave(true)}>
              <NotebookPen /> Save as note
            </Button>
          ) : null}
          <Button size="sm" variant="ghost" onClick={onDiscard} aria-label="Discard draft">
            <X /> Discard
          </Button>
        </div>
      </CardHeader>
      <CardContent className="grid gap-4">
        <p className="flex gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
          <Info className="mt-0.5 size-4 shrink-0" />
          {draft.disclaimer}
        </p>

        {draft.warnings.length ? (
          <ul className="grid gap-1 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm">
            {draft.warnings.map((w) => (
              <li key={w} className="flex gap-2">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" /> {w}
              </li>
            ))}
          </ul>
        ) : null}

        <p className="text-sm leading-relaxed">{draft.summary}</p>

        {draft.sections.map((section) => (
          <section key={section.heading} className="grid gap-2">
            <h4 className="text-sm font-semibold">{section.heading}</h4>
            <ul className="grid gap-2">
              {section.points.map((p, i) => (
                <li key={i} className={cn('grid gap-1 rounded-md border-l-2 pl-3 text-sm', p.unsupported ? 'border-destructive' : p.uncertain ? 'border-warning' : 'border-border')}>
                  <span>
                    {p.text}
                    {p.uncertain ? (
                      <Badge tone="warning" className="ml-2 align-middle">
                        Uncertain
                      </Badge>
                    ) : null}
                    {p.unsupported ? (
                      <Badge tone="danger" className="ml-2 align-middle">
                        No source, check
                      </Badge>
                    ) : null}
                  </span>
                  {p.sources.length || canAddTask ? (
                    <span className="flex flex-wrap items-center gap-1">
                      {p.sources.map((s) => (
                        <SourceChip key={s.key} caseId={caseId} source={s} />
                      ))}
                      {canAddTask ? (
                        <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => setTaskFrom(p.text)}>
                          <ListPlus /> Add as task
                        </Button>
                      ) : null}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ))}

        {draft.openQuestions.length ? (
          <section className="grid gap-2">
            <h4 className="text-sm font-semibold">Open questions</h4>
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {draft.openQuestions.map((q) => (
                <li key={q}>{q}</li>
              ))}
            </ul>
          </section>
        ) : null}

        <details className="rounded-md border px-3 py-2 text-sm">
          <summary className="cursor-pointer text-muted-foreground">
            What was sent: {draft.dataSent.records} records{draft.dataSent.notesIncluded ? ', including internal notes' : ', no notes'}
            {draft.dataSent.partyNamesMasked ? ', names masked' : ', party names included'}, no document contents
          </summary>
          <div className="mt-2 flex flex-wrap gap-1">
            {draft.sources.map((s) => (
              <SourceChip key={s.key} caseId={caseId} source={s} />
            ))}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Generated {formatDateTime(draft.generatedAt)} by {draft.model}. Recorded in the audit log without its text.
          </p>
        </details>
      </CardContent>

      {canAddTask ? (
        <TaskFormDialog
          open={taskFrom !== null}
          onOpenChange={(o) => !o && setTaskFrom(null)}
          caseId={caseId}
          caseLabel={draft.caseRef}
          initialTitle={taskFrom ? taskTitle(taskFrom) : undefined}
          initialDescription={taskFrom ? `${taskFrom}\n\nSuggested by the matter assistant (${draft.model}) on ${formatDateTime(draft.generatedAt)}. AI suggestion: review before relying on it.` : undefined}
          onSaved={() => setTaskFrom(null)}
        />
      ) : null}

      <ConfirmDialog
        open={confirmSave}
        onOpenChange={setConfirmSave}
        title="Save this draft as an internal note?"
        description="It is saved as an internal note marked as an AI-assisted draft, with your name as the reviewer. Make sure you have checked it first. Clients cannot see internal notes."
        confirmLabel="Save note"
        loading={save.isPending}
        onConfirm={() => save.mutate()}
      />
    </Card>
  );
}
