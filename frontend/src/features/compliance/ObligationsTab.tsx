import { OBLIGATION_KIND_LABELS, OBLIGATION_STATUS_LABELS, type ObligationKind, type ObligationStatus } from '@lexflow/shared';
import { CheckCircle2, ClipboardCheck, FileText, Plus, RotateCcw, XCircle } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { EmptyState, ErrorState, FormAlert, LoadingRows } from '@/components/common';
import { EnumOptions } from '@/components/domain';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/form-controls';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/overlays';
import { Badge, Card, CardContent } from '@/components/ui/surfaces';
import type { CaseAssignment } from '@/features/cases/api';
import { useDocuments } from '@/features/documents/api';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDate } from '@/lib/utils';
import { useCaseObligations, useCreateObligation, useUpdateObligation, type Obligation, type ObligationInput } from './api';

const STATUS_TONE: Record<ObligationStatus, 'warning' | 'primary' | 'success' | 'neutral'> = {
  OPEN: 'warning',
  IN_PROGRESS: 'primary',
  COMPLIED: 'success',
  WAIVED: 'neutral',
};

export function ObligationStatusBadge({ o }: { o: Pick<Obligation, 'status' | 'isOverdue'> }) {
  if (o.isOverdue) return <Badge tone="danger">Overdue</Badge>;
  return <Badge tone={STATUS_TONE[o.status]}>{OBLIGATION_STATUS_LABELS[o.status]}</Badge>;
}

/** The matter's compliance list: court directions, registry objections, service, certified copies, filings. */
export function ObligationsTab({ caseId, writable, team }: { caseId: string; writable: boolean; team: CaseAssignment[] }) {
  const { can } = useAuth();
  const q = useCaseObligations(caseId);
  const [editing, setEditing] = useState<Obligation | 'new' | null>(null);
  const [resolving, setResolving] = useState<{ o: Obligation; to: 'COMPLIED' | 'WAIVED' } | null>(null);
  const update = useUpdateObligation();
  const canWrite = writable && can('cases:write');

  if (q.isPending) return <LoadingRows rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const open = q.data.filter((o) => o.status === 'OPEN' || o.status === 'IN_PROGRESS');
  const closed = q.data.filter((o) => !open.includes(o));

  const reopen = (o: Obligation) =>
    update.mutate({ id: o.id, body: { status: 'OPEN' } }, { onSuccess: () => toast.success('Reopened'), onError: (e) => toast.error(errorMessage(e, 'Could not reopen')) });

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="flex-1 text-sm text-muted-foreground">
          Every direction of the court and every registry objection, with who acts on it, by when, and the proof that it was done.
        </p>
        {canWrite ? (
          <Button size="sm" onClick={() => setEditing('new')}>
            <Plus /> Add obligation
          </Button>
        ) : null}
      </div>

      {q.data.length === 0 ? (
        <EmptyState
          icon={<ClipboardCheck />}
          title="No obligations recorded"
          description="Record what the court directed (file a reply, deposit costs, produce documents) and any registry objections, so nothing is missed."
        />
      ) : (
        [
          { label: 'Open', rows: open },
          { label: 'Resolved', rows: closed },
        ]
          .filter((g) => g.rows.length)
          .map((g) => (
            <section key={g.label} className="grid gap-2" aria-label={`${g.label} obligations`}>
              <h3 className="text-sm font-medium text-muted-foreground">
                {g.label} · {g.rows.length}
              </h3>
              {g.rows.map((o) => (
                <Card key={o.id} className={o.isOverdue ? 'border-destructive/50' : undefined}>
                  <CardContent className="grid gap-2 pt-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="outline">{OBLIGATION_KIND_LABELS[o.kind]}</Badge>
                      <ObligationStatusBadge o={o} />
                      <span className="font-medium">{o.title}</span>
                      {o.reference ? <span className="text-xs text-muted-foreground">{o.reference}</span> : null}
                    </div>
                    {o.details ? <p className="whitespace-pre-line text-sm text-muted-foreground">{o.details}</p> : null}
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      {o.directedOn ? <span>Ordered {formatDate(o.directedOn)}</span> : null}
                      <span>Due {o.dueDate ? formatDate(o.dueDate) : 'no date'}</span>
                      <span>Owner {o.owner?.fullName ?? 'not assigned'}</span>
                    </div>
                    {o.resolvedAt ? (
                      <p className="text-sm">
                        {o.status === 'COMPLIED' ? 'Complied' : 'Waived'} by {o.resolvedBy?.fullName ?? '—'} on {formatDate(o.resolvedAt)}
                        {o.resolutionNote ? `: ${o.resolutionNote}` : ''}
                        {o.evidenceDocument ? (
                          <>
                            {' · '}
                            <Link to={`/documents/${o.evidenceDocument.id}`} className="inline-flex items-center gap-1 underline-offset-2 hover:underline">
                              <FileText className="size-3.5" /> {o.evidenceDocument.title}
                            </Link>
                          </>
                        ) : o.evidenceRestricted ? (
                          ' · Proof attached (a document you cannot open)'
                        ) : null}
                      </p>
                    ) : null}
                    {canWrite ? (
                      <div className="flex flex-wrap gap-2">
                        {o.resolvedAt ? (
                          <Button size="sm" variant="outline" onClick={() => reopen(o)} loading={update.isPending}>
                            <RotateCcw /> Reopen
                          </Button>
                        ) : (
                          <>
                            <Button size="sm" onClick={() => setResolving({ o, to: 'COMPLIED' })}>
                              <CheckCircle2 /> Mark complied
                            </Button>
                            <Button size="sm" variant="outline" onClick={() => setResolving({ o, to: 'WAIVED' })}>
                              <XCircle /> Waive
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => setEditing(o)}>
                              Edit
                            </Button>
                          </>
                        )}
                      </div>
                    ) : null}
                  </CardContent>
                </Card>
              ))}
            </section>
          ))
      )}

      {editing ? <ObligationDialog caseId={caseId} team={team} obligation={editing === 'new' ? null : editing} onClose={() => setEditing(null)} /> : null}
      {resolving ? <ResolveDialog caseId={caseId} o={resolving.o} to={resolving.to} onClose={() => setResolving(null)} /> : null}
    </div>
  );
}

function ObligationDialog({ caseId, team, obligation, onClose }: { caseId: string; team: CaseAssignment[]; obligation: Obligation | null; onClose: () => void }) {
  const create = useCreateObligation(caseId);
  const update = useUpdateObligation();
  const [form, setForm] = useState({
    kind: (obligation?.kind ?? 'COURT_DIRECTION') as ObligationKind,
    title: obligation?.title ?? '',
    details: obligation?.details ?? '',
    reference: obligation?.reference ?? '',
    directedOn: obligation?.directedOn ?? '',
    dueDate: obligation?.dueDate ?? '',
    ownerId: obligation?.owner?.id ?? '',
  });
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const pending = create.isPending || update.isPending;

  const submit = () => {
    setError(null);
    const body: ObligationInput = {
      kind: form.kind,
      title: form.title.trim(),
      details: form.details.trim() || null,
      reference: form.reference.trim() || null,
      directedOn: form.directedOn || null,
      dueDate: form.dueDate || null,
      ownerId: form.ownerId || null,
    };
    const done = { onSuccess: () => (toast.success(obligation ? 'Obligation updated' : 'Obligation recorded'), onClose()), onError: (e: unknown) => setError(errorMessage(e, 'Could not save')) };
    if (obligation) update.mutate({ id: obligation.id, body }, done);
    else create.mutate(body, done);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={obligation ? 'Edit obligation' : 'Add obligation'} description="A direction of the court, a registry objection, or another duty on this matter.">
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <FormAlert message={error} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Type" htmlFor="ob-kind" required>
              <Select id="ob-kind" value={form.kind} onChange={set('kind')}>
                <EnumOptions labels={OBLIGATION_KIND_LABELS} />
              </Select>
            </Field>
            <Field label="Reference" htmlFor="ob-ref" hint="Diary, objection or process number">
              <Input id="ob-ref" maxLength={100} value={form.reference} onChange={set('reference')} />
            </Field>
          </div>
          <Field label="What must be done" htmlFor="ob-title" required>
            <Input id="ob-title" maxLength={300} value={form.title} onChange={set('title')} placeholder="File written statement within 30 days" />
          </Field>
          <Field label="Details" htmlFor="ob-details">
            <Textarea id="ob-details" rows={3} maxLength={4000} value={form.details} onChange={set('details')} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Order or objection date" htmlFor="ob-directed">
              <Input id="ob-directed" type="date" value={form.directedOn} onChange={set('directedOn')} />
            </Field>
            <Field label="Due date" htmlFor="ob-due">
              <Input id="ob-due" type="date" value={form.dueDate} onChange={set('dueDate')} />
            </Field>
            <Field label="Owner" htmlFor="ob-owner" hint="Advocates on this matter">
              <Select id="ob-owner" value={form.ownerId} onChange={set('ownerId')}>
                <option value="">Not assigned</option>
                {team.map((a) => (
                  <option key={a.lawyer.userId} value={a.lawyer.userId}>
                    {a.lawyer.fullName}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={pending} disabled={!form.title.trim()}>
              {obligation ? 'Save' : 'Add obligation'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ResolveDialog({ caseId, o, to, onClose }: { caseId: string; o: Obligation; to: 'COMPLIED' | 'WAIVED'; onClose: () => void }) {
  const update = useUpdateObligation();
  const docs = useDocuments({ caseId, limit: 100, sortBy: 'createdAt', sortOrder: 'desc' });
  const [note, setNote] = useState('');
  const [evidence, setEvidence] = useState('');
  const [error, setError] = useState<string | null>(null);
  const complied = to === 'COMPLIED';
  const ready = complied ? !!note.trim() || !!evidence : !!note.trim();

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent title={complied ? 'Mark as complied' : 'Waive obligation'} description={o.title}>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            update.mutate(
              { id: o.id, body: { status: to, resolutionNote: note.trim() || null, ...(evidence ? { evidenceDocumentId: evidence } : {}) } },
              { onSuccess: () => (toast.success(complied ? 'Marked complied' : 'Waived'), onClose()), onError: (err) => setError(errorMessage(err, 'Could not save')) },
            );
          }}
        >
          <FormAlert message={error} />
          <Field label={complied ? 'How it was complied with' : 'Why it is waived'} htmlFor="ob-note" required={!complied}>
            <Textarea id="ob-note" rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          {complied ? (
            <Field label="Proof (a document on this matter)" htmlFor="ob-evidence" hint="Filing receipt, acknowledgement, affidavit of service…">
              <Select id="ob-evidence" value={evidence} onChange={(e) => setEvidence(e.target.value)}>
                <option value="">No document</option>
                {(docs.data?.data ?? []).map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={update.isPending} disabled={!ready}>
              {complied ? 'Mark complied' : 'Waive'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
