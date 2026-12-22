import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ASSIGNMENT_ROLES,
  ASSIGNMENT_ROLE_LABELS,
  CASE_CATEGORIES,
  CASE_CATEGORY_LABELS,
  CASE_OUTCOMES,
  CASE_OUTCOME_LABELS,
  CASE_STATUS_LABELS,
  COURT_REFERENCE_TYPES,
  COURT_REFERENCE_TYPE_LABELS,
  DOCUMENT_CATEGORY_LABELS,
  HEARING_TYPE_LABELS,
  PARTY_ROLES,
  PARTY_ROLE_LABELS,
  PRIORITIES,
  PRIORITY_LABELS,
  type AssignmentRole,
  type CaseOutcome,
  type CaseStatus,
  type CourtReferenceType,
} from '@lexflow/shared';
import { AlertTriangle, Archive, ArchiveRestore, CalendarPlus, Check, Copy, Download, ExternalLink, FilePlus2, Gavel, ListPlus, Network, Pencil, Pin, PinOff, Plus, Reply, ScanSearch, Sparkles, Trash2, UserPlus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Link, useParams, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { z } from 'zod';
import { ConfirmDialog, Detail, EmptyState, ErrorState, FormAlert, LoadingRows, PageHeader, Pagination } from '@/components/common';
import { CaseStatusBadge, EnumOptions, HearingStatusBadge, NextHearing, PriorityBadge, TaskStatusBadge, VisibilityBadge } from '@/components/domain';
import { EntityPicker } from '@/components/EntityPicker';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/form-controls';
import { Dialog, DialogContent, DialogFooter, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/overlays';
import { Avatar, Badge, Card, CardContent, CardHeader, CardTitle, Table, TBody, TD, TH, THead, TR } from '@/components/ui/surfaces';
import { MatterAssistant } from '@/features/ai/MatterAssistant';
import { MatterBillingTab } from '@/features/billing/MatterBillingTab';
import { ObligationsTab } from '@/features/compliance/ObligationsTab';
import { InlineConflictCheck } from '@/features/conflicts/InlineConflictCheck';
import { MatterIntelligence } from '@/features/intelligence/MatterIntelligence';
import { JourneyCard } from '@/features/insights/Journey';
import { NeedsAttention } from '@/features/insights/NeedsAttention';
import { CaseGraphTab } from '@/features/relations/CaseGraph';
import { api, downloadFile, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { applyServerErrors } from '@/lib/forms';
import { cn, compact, formatBytes, formatDate, formatDateTime, fromDateInput, relativeTime, toDateInput } from '@/lib/utils';
import { useCourt, useCourtPickerOptions } from '@/features/courts/api';
import { UploadDocumentDialog } from '@/features/documents/DocumentDialogs';
import { useDocuments } from '@/features/documents/api';
import { useHearings } from '@/features/hearings/api';
import { ScheduleHearingDialog } from '@/features/hearings/HearingDialogs';
import { useTasks } from '@/features/tasks/api';
import { TaskFormDialog } from '@/features/tasks/TaskDialogs';
import { useLawyerPickerOptions } from '@/features/team/api';
import { CaseDuplicateNotice } from './CaseDuplicateNotice';
import { cnrField, cnrHint, displayCnr, ECOURTS_SERVICES_URL } from './cnr';
import { caseKeys, useCase, useCaseClosureCheck, useCaseEvents, useCaseNotes, type CaseDetail, type CaseParty, type Note } from './api';

function useInvalidateCase() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: caseKeys.all });
    void qc.invalidateQueries({ queryKey: ['dashboard'] });
  };
}

export function CaseDetailPage() {
  const { id } = useParams<{ id: string }>();
  const q = useCase(id);
  if (q.isPending) return <LoadingRows rows={10} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  return <CaseWorkspace c={q.data} />;
}

function CaseWorkspace({ c }: { c: CaseDetail }) {
  const { can, canAny } = useAuth();
  const invalidate = useInvalidateCase();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') ?? 'overview';
  const [dialog, setDialog] = useState<'edit' | 'status' | 'archive' | 'hearing' | 'upload' | 'task' | null>(null);
  const archived = !!c.archivedAt;
  const writable = can('cases:write') && !archived;

  const archive = useMutation({
    mutationFn: () => api.post<CaseDetail>(`/cases/${c.id}/${archived ? 'restore' : 'archive'}`),
    onSuccess: () => {
      toast.success(archived ? 'Matter restored' : 'Matter archived');
      setDialog(null);
      invalidate();
    },
    onError: (err) => {
      setDialog(null);
      toast.error(errorMessage(err));
    },
  });

  const stage = useMutation({
    mutationFn: (s: string) => api.post<CaseDetail>(`/cases/${c.id}/stage`, { stage: s }),
    onSuccess: (d) => {
      toast.success(`Stage: ${d.stageLabel}`);
      invalidate();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const caseLabel = `${c.caseRef} · ${c.title}`;

  return (
    <>
      <nav className="mb-2 text-sm text-muted-foreground">
        <Link to="/cases" className="hover:underline">
          Cases
        </Link>{' '}
        / <span className="text-foreground">{c.caseRef}</span>
      </nav>
      <PageHeader
        title={c.title}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            <span className="font-mono text-foreground">{c.caseRef}</span>
            <CaseStatusBadge status={c.status} archived={archived} />
            <PriorityBadge priority={c.priority} />
            {c.outcome ? <Badge tone="outline">Outcome: {CASE_OUTCOME_LABELS[c.outcome]}</Badge> : null}
            <span>
              {CASE_CATEGORY_LABELS[c.category]} · {c.caseType}
            </span>
          </span>
        }
        actions={
          <>
            {writable && c.status !== 'CLOSED' && can('hearings:write') ? (
              <Button variant="outline" onClick={() => setDialog('hearing')}>
                <CalendarPlus /> Schedule hearing
              </Button>
            ) : null}
            {writable ? (
              <Button variant="outline" onClick={() => setDialog('status')} disabled={c.allowedTransitions.length === 0}>
                <Gavel /> Change status
              </Button>
            ) : null}
            {can('cases:archive') && (archived || c.status === 'CLOSED') ? (
              <Button variant="outline" onClick={() => setDialog('archive')}>
                {archived ? <ArchiveRestore /> : <Archive />} {archived ? 'Restore' : 'Archive'}
              </Button>
            ) : null}
            {writable ? (
              <Button onClick={() => setDialog('edit')}>
                <Pencil /> Edit
              </Button>
            ) : null}
          </>
        }
      />
      {archived ? (
        <p className="mb-4 rounded-md border bg-muted/50 px-3 py-2 text-sm text-muted-foreground">This matter is archived and read-only. Restore it to make changes.</p>
      ) : null}

      <StageTrack c={c} disabled={!writable || c.status === 'CLOSED' || stage.isPending} onStage={(s) => stage.mutate(s)} />

      <Tabs value={tab} onValueChange={(v) => setParams((p) => { const n = new URLSearchParams(p); if (v === 'overview') n.delete('tab'); else n.set('tab', v); return n; }, { replace: true })}>
        <div className="-mx-1 overflow-x-auto px-1">
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="parties">Parties · {c.parties.length}</TabsTrigger>
            <TabsTrigger value="hearings">Hearings · {c.counts.hearings}</TabsTrigger>
            {can('documents:read') ? <TabsTrigger value="documents">Documents · {c.counts.documents}</TabsTrigger> : null}
            {can('tasks:read') ? <TabsTrigger value="tasks">Tasks · {c.counts.openTasks}</TabsTrigger> : null}
            <TabsTrigger value="compliance">Compliance</TabsTrigger>
            {canAny('time:write', 'billing:read') ? <TabsTrigger value="billing">Billing</TabsTrigger> : null}
            <TabsTrigger value="notes">Notes · {c.counts.notes}</TabsTrigger>
            <TabsTrigger value="timeline">Timeline</TabsTrigger>
            <TabsTrigger value="graph">
              <Network className="size-3.5" /> Graph
            </TabsTrigger>
            <TabsTrigger value="intelligence">
              <ScanSearch className="size-3.5" /> Intelligence
            </TabsTrigger>
            <TabsTrigger value="assistant">
              <Sparkles className="size-3.5" /> Assistant
            </TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="overview">
          <NeedsAttention caseId={c.id} className="mb-4" />
          <JourneyCard caseId={c.id} className="mb-4" />
          <Overview c={c} writable={writable} />
        </TabsContent>
        <TabsContent value="parties">
          <PartiesTab c={c} writable={writable} />
        </TabsContent>
        <TabsContent value="hearings">
          <HearingsTab caseId={c.id} canSchedule={writable && c.status !== 'CLOSED' && can('hearings:write')} onSchedule={() => setDialog('hearing')} />
        </TabsContent>
        <TabsContent value="documents">
          <DocumentsTab caseId={c.id} canUpload={!archived && can('documents:write')} onUpload={() => setDialog('upload')} />
        </TabsContent>
        <TabsContent value="tasks">
          <TasksTab caseId={c.id} canCreate={!archived && can('tasks:write')} onCreate={() => setDialog('task')} />
        </TabsContent>
        <TabsContent value="compliance">
          <ObligationsTab caseId={c.id} writable={!archived} team={c.advocates} />
        </TabsContent>
        {canAny('time:write', 'billing:read') ? (
          <TabsContent value="billing">
            <MatterBillingTab caseId={c.id} caseLabel={caseLabel} client={c.client} archived={archived} />
          </TabsContent>
        ) : null}
        <TabsContent value="notes">
          <NotesTab caseId={c.id} writable={!archived} />
        </TabsContent>
        <TabsContent value="timeline">
          <TimelineTab caseId={c.id} />
        </TabsContent>
        <TabsContent value="graph">
          <CaseGraphTab caseId={c.id} writable={!archived} />
        </TabsContent>
        <TabsContent value="intelligence">
          <MatterIntelligence caseId={c.id} writable={!archived} />
        </TabsContent>
        <TabsContent value="assistant">
          <MatterAssistant caseId={c.id} writable={!archived} />
        </TabsContent>
      </Tabs>

      <EditCaseDialog c={c} open={dialog === 'edit'} onOpenChange={(o) => setDialog(o ? 'edit' : null)} />
      <StatusDialog c={c} open={dialog === 'status'} onOpenChange={(o) => setDialog(o ? 'status' : null)} />
      <ScheduleHearingDialog open={dialog === 'hearing'} onOpenChange={(o) => setDialog(o ? 'hearing' : null)} caseId={c.id} />
      <UploadDocumentDialog open={dialog === 'upload'} onOpenChange={(o) => setDialog(o ? 'upload' : null)} caseId={c.id} caseLabel={caseLabel} />
      <TaskFormDialog open={dialog === 'task'} onOpenChange={(o) => setDialog(o ? 'task' : null)} caseId={c.id} caseLabel={caseLabel} />
      <ConfirmDialog
        open={dialog === 'archive'}
        onOpenChange={(o) => setDialog(o ? 'archive' : null)}
        title={archived ? 'Restore this matter?' : 'Archive this matter?'}
        description={archived ? 'It becomes editable again.' : 'Archived matters are read-only and hidden from the default list. Only closed matters can be archived.'}
        confirmLabel={archived ? 'Restore' : 'Archive'}
        loading={archive.isPending}
        onConfirm={() => archive.mutate()}
      />
    </>
  );
}

// ============================================================================ Stage track

function StageTrack({ c, disabled, onStage }: { c: CaseDetail; disabled: boolean; onStage: (s: string) => void }) {
  const idx = c.lifecycle.stages.findIndex((s) => s.key === c.stage);
  return (
    <Card className="mb-4 p-3">
      <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
        <span>{c.lifecycle.name} lifecycle</span>
        <span>
          Stage {idx + 1} of {c.lifecycle.stages.length}
        </span>
      </div>
      <ol className="flex gap-1 overflow-x-auto pb-1" aria-label="Matter stages">
        {c.lifecycle.stages.map((s, i) => (
          <li key={s.key} className="min-w-[7.5rem] flex-1">
            <button
              type="button"
              disabled={disabled || i === idx}
              onClick={() => onStage(s.key)}
              aria-current={i === idx ? 'step' : undefined}
              title={disabled ? undefined : `Move to “${s.label}”`}
              className={cn(
                'w-full rounded-md border px-2 py-1.5 text-left text-xs transition-colors',
                i < idx && 'border-primary/30 bg-primary/10 text-foreground',
                i === idx && 'border-primary bg-primary font-medium text-primary-foreground',
                i > idx && 'text-muted-foreground',
                !disabled && i !== idx && 'hover:border-primary/60',
              )}
            >
              <span className="flex items-center gap-1">
                {i < idx ? <Check className="size-3 shrink-0" aria-hidden /> : null}
                <span className="truncate">{s.label}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>
    </Card>
  );
}

// ============================================================================ Overview

function Overview({ c, writable }: { c: CaseDetail; writable: boolean }) {
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>Matter details</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2">
            <Detail label="Client">
              <Link to={`/clients/${c.client.id}`} className="text-primary hover:underline">
                {c.client.name}
              </Link>
              {c.client.phone ? <span className="block text-xs text-muted-foreground">{c.client.phone}</span> : null}
            </Detail>
            <Detail label="Next hearing">
              {c.nextHearing ? (
                <Link to={`/hearings/${c.nextHearing.id}`} className="hover:underline">
                  <NextHearing date={c.nextHearing.startAt} />
                  <span className="block text-xs text-muted-foreground">{HEARING_TYPE_LABELS[c.nextHearing.hearingType]}</span>
                </Link>
              ) : (
                'Not scheduled'
              )}
            </Detail>
            <Detail label="Court">
              {c.court ? (
                <>
                  <Link to={`/courts/${c.court.id}`} className="hover:underline">
                    {c.court.name}
                  </Link>
                  <span className="block text-xs text-muted-foreground">
                    {c.court.courtType.name}
                    {c.courtLocation ? ` · ${c.courtLocation.benchName}, ${c.courtLocation.city}` : ''}
                  </span>
                </>
              ) : null}
            </Detail>
            <Detail label="Judge / bench">{c.judgeName}</Detail>
            <Detail label="CNR number">{c.cnrNumber ? <CnrValue cnr={c.cnrNumber} /> : null}</Detail>
            <Detail label="Court case number">{c.courtCaseNumber}</Detail>
            <Detail label="Filing number">{c.filingNumber}</Detail>
            <Detail label="Filing date">{c.filingDate ? formatDate(c.filingDate) : null}</Detail>
            <Detail label="Jurisdiction">{c.jurisdiction}</Detail>
            <Detail label="Opened">
              {formatDate(c.createdAt)}
              {c.createdBy ? ` by ${c.createdBy.fullName}` : ''}
            </Detail>
            {c.closedAt ? <Detail label="Closed">{formatDate(c.closedAt)}</Detail> : null}
            <Detail label="Brief / facts" className="sm:col-span-2">
              {c.description ? <span className="whitespace-pre-wrap">{c.description}</span> : null}
            </Detail>
          </dl>
        </CardContent>
      </Card>
      <div className="grid content-start gap-4">
        <AdvocatesCard c={c} />
        <ReferencesCard c={c} writable={writable} />
      </div>
    </div>
  );
}

function AdvocatesCard({ c }: { c: CaseDetail }) {
  const { can } = useAuth();
  const invalidate = useInvalidateCase();
  const [adding, setAdding] = useState(false);
  const [lawyer, setLawyer] = useState<{ id: string; label: string } | null>(null);
  const [role, setRole] = useState<AssignmentRole>('ASSISTING');
  const manage = can('cases:assign') && !c.archivedAt;

  const assign = useMutation({
    mutationFn: () => api.post(`/cases/${c.id}/lawyers`, { lawyerId: lawyer!.id, assignmentRole: role }),
    onSuccess: () => {
      toast.success(`${lawyer?.label} assigned`);
      setAdding(false);
      setLawyer(null);
      invalidate();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const unassign = useMutation({
    mutationFn: (assignmentId: string) => api.delete(`/cases/${c.id}/lawyers/${assignmentId}`),
    onSuccess: () => {
      toast.success('Advocate unassigned');
      invalidate();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>Advocates</CardTitle>
        {manage ? (
          <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
            <UserPlus /> Assign
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="grid gap-2">
        {c.advocates.length === 0 ? <p className="text-sm text-muted-foreground">No advocate assigned.</p> : null}
        {c.advocates.map((a) => (
          <div key={a.id} className="flex items-center gap-2">
            <Avatar name={a.lawyer.fullName} className="size-8 text-xs" />
            <div className="min-w-0 flex-1">
              <Link to={`/team/${a.lawyer.id}`} className="block truncate text-sm font-medium hover:underline">
                {a.lawyer.fullName}
              </Link>
              <span className="text-xs text-muted-foreground">
                {ASSIGNMENT_ROLE_LABELS[a.assignmentRole]} · since {formatDate(a.assignedAt)}
              </span>
            </div>
            {manage ? (
              <Button variant="ghost" size="icon-sm" aria-label={`Unassign ${a.lawyer.fullName}`} loading={unassign.isPending && unassign.variables === a.id} onClick={() => unassign.mutate(a.id)}>
                <Trash2 />
              </Button>
            ) : null}
          </div>
        ))}
      </CardContent>
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent title="Assign an advocate" description="Assigned advocates (and their associates) can see and work on this matter.">
          <div className="grid gap-4">
            <Field label="Advocate" htmlFor="assign-lawyer" required>
              <EntityPicker id="assign-lawyer" value={lawyer?.id} selectedLabel={lawyer?.label} useOptions={useLawyerPickerOptions} onChange={(o) => setLawyer(o ? { id: o.id, label: o.label } : null)} />
            </Field>
            <Field label="Role on the matter" htmlFor="assign-role">
              <Select id="assign-role" value={role} onChange={(e) => setRole(e.target.value as AssignmentRole)}>
                {ASSIGNMENT_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ASSIGNMENT_ROLE_LABELS[r]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <Button disabled={!lawyer} loading={assign.isPending} onClick={() => assign.mutate()}>
              Assign
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function ReferencesCard({ c, writable }: { c: CaseDetail; writable: boolean }) {
  const invalidate = useInvalidateCase();
  const [adding, setAdding] = useState(false);
  const [type, setType] = useState<CourtReferenceType>('FILING');
  const [number, setNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  const add = useMutation({
    mutationFn: () => api.post(`/cases/${c.id}/references`, compact({ referenceType: type, referenceNumber: number.trim(), notes: notes.trim() })),
    onSuccess: () => {
      toast.success('Reference added');
      setAdding(false);
      setNumber('');
      setNotes('');
      setError(null);
      invalidate();
    },
    onError: (err) => setError(errorMessage(err)),
  });
  const remove = useMutation({
    mutationFn: (referenceId: string) => api.delete(`/cases/${c.id}/references/${referenceId}`),
    onSuccess: () => invalidate(),
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>Court references</CardTitle>
        {writable ? (
          <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
            <Plus /> Add
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="grid gap-2">
        {c.references.length === 0 ? <p className="text-sm text-muted-foreground">Filing, registration and other numbers the court assigns. All are searchable.</p> : null}
        {c.references.map((r) => (
          <div key={r.id} className="flex items-start gap-2 text-sm">
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted-foreground">{COURT_REFERENCE_TYPE_LABELS[r.referenceType]}</p>
              <p className="font-mono">{r.referenceNumber}</p>
              {r.notes ? <p className="text-xs text-muted-foreground">{r.notes}</p> : null}
            </div>
            {writable ? (
              <Button variant="ghost" size="icon-sm" aria-label={`Remove ${r.referenceNumber}`} onClick={() => remove.mutate(r.id)}>
                <Trash2 />
              </Button>
            ) : null}
          </div>
        ))}
      </CardContent>
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent title="Add court reference">
          <div className="grid gap-4">
            <FormAlert message={error} />
            <Field label="Type" htmlFor="ref-type">
              <Select id="ref-type" value={type} onChange={(e) => setType(e.target.value as CourtReferenceType)}>
                {COURT_REFERENCE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {COURT_REFERENCE_TYPE_LABELS[t]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Number" htmlFor="ref-number" required>
              <Input id="ref-number" className="font-mono" value={number} maxLength={80} onChange={(e) => setNumber(e.target.value)} />
            </Field>
            <Field label="Notes" htmlFor="ref-notes">
              <Input id="ref-notes" value={notes} maxLength={300} onChange={(e) => setNotes(e.target.value)} />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <Button disabled={!number.trim()} loading={add.isPending} onClick={() => add.mutate()}>
              Add reference
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

// ============================================================================ Edit details

const editSchema = z.object({
  title: z.string().trim().min(3, 'Must be at least 3 characters').max(300),
  category: z.enum(CASE_CATEGORIES),
  caseType: z.string().trim().min(2, 'Must be at least 2 characters').max(120),
  priority: z.enum(PRIORITIES),
  description: z.string().trim().max(5000),
  courtId: z.string(),
  courtLocationId: z.string(),
  courtCaseNumber: z.string().trim().max(80),
  filingNumber: z.string().trim().max(80),
  cnrNumber: cnrField(),
  filingDate: z.string(),
  jurisdiction: z.string().trim().max(160),
  judgeName: z.string().trim().max(160),
});
type EditForm = z.input<typeof editSchema>;
type EditValues = z.output<typeof editSchema>;

function EditCaseDialog({ c, open, onOpenChange }: { c: CaseDetail; open: boolean; onOpenChange: (o: boolean) => void }) {
  const invalidate = useInvalidateCase();
  const [formError, setFormError] = useState<string | null>(null);
  const [courtLabel, setCourtLabel] = useState<string | undefined>(c.court?.name);
  const form = useForm<EditForm, unknown, EditValues>({
    resolver: zodResolver(editSchema),
    values: {
      title: c.title,
      category: c.category,
      caseType: c.caseType,
      priority: c.priority,
      description: c.description ?? '',
      courtId: c.court?.id ?? '',
      courtLocationId: c.courtLocation?.id ?? '',
      courtCaseNumber: c.courtCaseNumber ?? '',
      filingNumber: c.filingNumber ?? '',
      cnrNumber: c.cnrNumber ?? '',
      filingDate: toDateInput(c.filingDate),
      jurisdiction: c.jurisdiction ?? '',
      judgeName: c.judgeName ?? '',
    },
  });
  const e = form.formState.errors;
  const courtId = form.watch('courtId');
  const court = useCourt(courtId || null);
  const save = useMutation({
    // '' clears optional fields on the server (optionalText maps '' → null).
    mutationFn: (v: EditValues) => api.patch<CaseDetail>(`/cases/${c.id}`, { ...v, courtId: v.courtId || null, courtLocationId: v.courtLocationId || null, filingDate: fromDateInput(v.filingDate) }),
    onSuccess: () => {
      toast.success('Matter updated');
      invalidate();
      onOpenChange(false);
    },
    onError: (err) => setFormError(applyServerErrors(err, form.setError, Object.keys(editSchema.shape))),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Edit matter details" description="Changes are recorded in the matter timeline and audit log." wide>
        <form id="edit-case-form" noValidate className="grid gap-4 sm:grid-cols-2" onSubmit={form.handleSubmit((v) => save.mutate(v))}>
          <div className="sm:col-span-2">
            <FormAlert message={formError} />
          </div>
          <Field label="Title" htmlFor="e-title" required error={e.title?.message} className="sm:col-span-2">
            <Input id="e-title" {...form.register('title')} />
          </Field>
          <Field label="Practice area" htmlFor="e-category" hint="Changing it does not change the lifecycle">
            <Select id="e-category" {...form.register('category')}>
              <EnumOptions labels={CASE_CATEGORY_LABELS} />
            </Select>
          </Field>
          <Field label="Case type" htmlFor="e-caseType" required error={e.caseType?.message}>
            <Input id="e-caseType" {...form.register('caseType')} />
          </Field>
          <Field label="Priority" htmlFor="e-priority">
            <Select id="e-priority" {...form.register('priority')}>
              <EnumOptions labels={PRIORITY_LABELS} />
            </Select>
          </Field>
          <Field label="Filing date" htmlFor="e-filingDate" error={e.filingDate?.message}>
            <Input id="e-filingDate" type="date" {...form.register('filingDate')} />
          </Field>
          <Field label="Court" htmlFor="e-court" error={e.courtId?.message}>
            <Controller
              control={form.control}
              name="courtId"
              render={({ field }) => (
                <EntityPicker
                  id="e-court"
                  value={field.value}
                  selectedLabel={courtLabel}
                  useOptions={useCourtPickerOptions}
                  onChange={(o) => {
                    field.onChange(o?.id ?? '');
                    form.setValue('courtLocationId', '');
                    setCourtLabel(o?.label);
                  }}
                />
              )}
            />
          </Field>
          <Field label="Bench / complex" htmlFor="e-location" error={e.courtLocationId?.message}>
            <Select id="e-location" disabled={!court.data?.locations.length} {...form.register('courtLocationId')}>
              <option value="">Not specified</option>
              {court.data?.locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.benchName} — {l.city}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="CNR number" htmlFor="e-cnr" error={e.cnrNumber?.message} hint={cnrHint(form.watch('cnrNumber')) ?? undefined}>
            <Input id="e-cnr" className="font-mono uppercase" maxLength={24} {...form.register('cnrNumber')} />
          </Field>
          <Field label="Court case number" htmlFor="e-ccn" error={e.courtCaseNumber?.message}>
            <Input id="e-ccn" {...form.register('courtCaseNumber')} />
          </Field>
          <div className="empty:hidden sm:col-span-2">
            <CaseDuplicateNotice cnrNumber={form.watch('cnrNumber')} courtCaseNumber={form.watch('courtCaseNumber')} courtId={courtId} excludeId={c.id} />
          </div>
          <Field label="Filing number" htmlFor="e-filing" error={e.filingNumber?.message}>
            <Input id="e-filing" {...form.register('filingNumber')} />
          </Field>
          <Field label="Judge / bench" htmlFor="e-judge" error={e.judgeName?.message}>
            <Input id="e-judge" {...form.register('judgeName')} />
          </Field>
          <Field label="Jurisdiction" htmlFor="e-jurisdiction" error={e.jurisdiction?.message} className="sm:col-span-2">
            <Input id="e-jurisdiction" {...form.register('jurisdiction')} />
          </Field>
          <Field label="Brief / facts" htmlFor="e-description" error={e.description?.message} className="sm:col-span-2">
            <Textarea id="e-description" rows={4} {...form.register('description')} />
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="edit-case-form" loading={save.isPending}>
            Save changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function StatusDialog({ c, open, onOpenChange }: { c: CaseDetail; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { can } = useAuth();
  const invalidate = useInvalidateCase();
  const [status, setStatus] = useState<CaseStatus | ''>('');
  const [outcome, setOutcome] = useState<CaseOutcome | ''>('');
  const [reason, setReason] = useState('');
  const [disposalDate, setDisposalDate] = useState(() => toDateInput(new Date()));
  const [cancelHearings, setCancelHearings] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** BL-R1-06: after a successful close, offer to archive (cases:archive only). */
  const [justClosed, setJustClosed] = useState(false);
  const closing = status === 'CLOSED';
  const check = useCaseClosureCheck(c.id, open && closing);

  const reset = () => {
    setStatus('');
    setOutcome('');
    setReason('');
    setDisposalDate(toDateInput(new Date()));
    setCancelHearings(false);
    setError(null);
    setJustClosed(false);
  };
  const close = (o: boolean) => {
    if (!o) reset();
    onOpenChange(o);
  };

  const change = useMutation({
    mutationFn: () => {
      const today = toDateInput(new Date());
      return api.post<CaseDetail>(
        `/cases/${c.id}/status`,
        compact({
          status,
          outcome,
          reason: reason.trim(),
          // Today → server time of closing; an earlier day → that IST date.
          disposalDate: closing && disposalDate && disposalDate !== today ? (fromDateInput(disposalDate) ?? undefined) : undefined,
          cancelFutureHearings: closing ? cancelHearings : undefined,
        }),
      );
    },
    onSuccess: (d) => {
      toast.success(`Matter is now ${CASE_STATUS_LABELS[d.status].toLowerCase()}`);
      invalidate();
      if (d.status === 'CLOSED' && !d.archivedAt && can('cases:archive')) {
        setJustClosed(true);
        return;
      }
      close(false);
    },
    onError: (err) => setError(errorMessage(err)),
  });

  const archive = useMutation({
    mutationFn: () => api.post<CaseDetail>(`/cases/${c.id}/archive`),
    onSuccess: () => {
      toast.success('Matter archived');
      invalidate();
      close(false);
    },
    onError: (err) => setError(errorMessage(err)),
  });

  if (justClosed) {
    return (
      <Dialog open={open} onOpenChange={close}>
        <DialogContent title="Matter closed" description="Archive it now? Archived matters are read-only and hidden from the default case list. You can restore it later.">
          <FormAlert message={error} />
          <DialogFooter>
            <Button variant="outline" onClick={() => close(false)}>
              Not now
            </Button>
            <Button loading={archive.isPending} onClick={() => archive.mutate()}>
              <Archive /> Archive matter
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent title="Change matter status" description={`Currently ${CASE_STATUS_LABELS[c.status]}.`} wide={closing}>
        <div className="grid gap-4">
          <FormAlert message={error} />
          <Field label="New status" htmlFor="s-status" required>
            <Select id="s-status" value={status} onChange={(e) => setStatus(e.target.value as CaseStatus)}>
              <option value="">Choose…</option>
              {c.allowedTransitions.map((s) => (
                <option key={s} value={s}>
                  {s === 'OPEN' && c.status === 'CLOSED' ? 'Re-open' : CASE_STATUS_LABELS[s]}
                </option>
              ))}
            </Select>
          </Field>
          {closing ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Outcome" htmlFor="s-outcome" required hint="Closing a matter requires its outcome">
                <Select id="s-outcome" value={outcome} onChange={(e) => setOutcome(e.target.value as CaseOutcome)}>
                  <option value="">Choose…</option>
                  {CASE_OUTCOMES.map((o) => (
                    <option key={o} value={o}>
                      {CASE_OUTCOME_LABELS[o]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Date of disposal" htmlFor="s-disposal" required hint="Date of the final order or judgment">
                <Input id="s-disposal" type="date" max={toDateInput(new Date())} value={disposalDate} onChange={(e) => setDisposalDate(e.target.value)} />
              </Field>
            </div>
          ) : null}
          {closing ? <ClosureChecklist c={c} check={check} outcomeChosen={!!outcome} cancelHearings={cancelHearings} onCancelHearings={setCancelHearings} onNavigate={() => close(false)} /> : null}
          <Field label="Reason / remarks" htmlFor="s-reason">
            <Textarea id="s-reason" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => close(false)}>
            Cancel
          </Button>
          <Button disabled={!status || (closing && (!outcome || !disposalDate))} loading={change.isPending} onClick={() => change.mutate()}>
            {closing ? 'Close matter' : 'Update status'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** BL-R1-06 disposal checklist: warns about open work; only cancels hearings when explicitly ticked. */
function ClosureChecklist({
  c,
  check,
  outcomeChosen,
  cancelHearings,
  onCancelHearings,
  onNavigate,
}: {
  c: CaseDetail;
  check: ReturnType<typeof useCaseClosureCheck>;
  outcomeChosen: boolean;
  cancelHearings: boolean;
  onCancelHearings: (v: boolean) => void;
  onNavigate: () => void;
}) {
  const item = (ok: boolean) => (
    <span className={cn('mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full', ok ? 'bg-primary text-primary-foreground' : 'bg-warning/20 text-warning')} aria-hidden>
      {ok ? <Check className="size-3" /> : <AlertTriangle className="size-3" />}
    </span>
  );
  return (
    <section aria-label="Closure checklist" className="grid gap-3 rounded-lg border bg-muted/30 p-3 text-sm">
      <h4 className="font-medium">Before you close</h4>
      <div className="flex gap-2">
        {item(outcomeChosen)}
        <span>{outcomeChosen ? 'Outcome recorded' : 'Choose the outcome (required)'}</span>
      </div>
      {check.isPending ? (
        <LoadingRows rows={2} />
      ) : check.isError ? (
        <ErrorState error={check.error} onRetry={() => void check.refetch()} />
      ) : (
        <>
          <div className="flex gap-2">
            {item(check.data.openTaskCount === 0)}
            <div className="grid min-w-0 gap-1">
              <span>
                {check.data.openTaskCount === 0 ? (
                  'No open tasks'
                ) : (
                  <>
                    {check.data.openTaskCount} open task{check.data.openTaskCount === 1 ? '' : 's'} — they stay open after closing.{' '}
                    <Link to={`/cases/${c.id}?tab=tasks`} className="underline" onClick={onNavigate}>
                      Review tasks
                    </Link>
                  </>
                )}
              </span>
              {check.data.openTasks.length ? (
                <ul className="grid gap-0.5 text-xs text-muted-foreground">
                  {check.data.openTasks.map((t) => (
                    <li key={t.id} className="truncate">
                      {t.title}
                      {t.dueDate ? ` · due ${formatDate(t.dueDate)}` : ''}
                    </li>
                  ))}
                  {check.data.openTaskCount > check.data.openTasks.length ? <li>and {check.data.openTaskCount - check.data.openTasks.length} more</li> : null}
                </ul>
              ) : null}
            </div>
          </div>
          <div className="flex gap-2">
            {item(check.data.futureHearingCount === 0)}
            <div className="grid min-w-0 gap-1">
              <span>
                {check.data.futureHearingCount === 0
                  ? 'No upcoming hearings'
                  : `${check.data.futureHearingCount} upcoming hearing${check.data.futureHearingCount === 1 ? '' : 's'} still on the calendar`}
              </span>
              {check.data.futureHearings.length ? (
                <ul className="grid gap-0.5 text-xs">
                  {check.data.futureHearings.map((h) => (
                    <li key={h.id}>
                      <Link to={`/hearings/${h.id}`} className="hover:underline" onClick={onNavigate}>
                        {formatDateTime(h.startAt)} · {HEARING_TYPE_LABELS[h.hearingType]}
                      </Link>
                    </li>
                  ))}
                  {check.data.futureHearingCount > check.data.futureHearings.length ? (
                    <li className="text-muted-foreground">and {check.data.futureHearingCount - check.data.futureHearings.length} more</li>
                  ) : null}
                </ul>
              ) : null}
              {check.data.futureHearingCount > 0 ? (
                <label className="mt-1 flex items-center gap-2">
                  <Checkbox checked={cancelHearings} onChange={(e) => onCancelHearings(e.target.checked)} />
                  Cancel the {check.data.futureHearingCount === 1 ? 'future hearing' : `${check.data.futureHearingCount} future hearings`} (reason: “Case disposed”)
                </label>
              ) : null}
            </div>
          </div>
        </>
      )}
    </section>
  );
}

// ============================================================================ Parties

function PartiesTab({ c, writable }: { c: CaseDetail; writable: boolean }) {
  const invalidate = useInvalidateCase();
  const [editing, setEditing] = useState<CaseParty | 'new' | null>(null);
  const [removing, setRemoving] = useState<CaseParty | null>(null);
  const remove = useMutation({
    mutationFn: (p: CaseParty) => api.delete(`/cases/${c.id}/parties/${p.id}`),
    onSuccess: () => {
      toast.success('Party removed');
      setRemoving(null);
      invalidate();
    },
  });
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>Parties & opposing counsel</CardTitle>
        {writable ? (
          <Button size="sm" variant="outline" onClick={() => setEditing('new')}>
            <Plus /> Add party
          </Button>
        ) : null}
      </CardHeader>
      {c.parties.length === 0 ? (
        <EmptyState title="No parties recorded" className="py-8" />
      ) : (
        <Table>
          <THead>
            <TR>
              <TH>Party</TH>
              <TH>Role</TH>
              <TH className="hidden md:table-cell">Counsel</TH>
              <TH className="hidden lg:table-cell">Contact</TH>
              {writable ? <TH className="w-24" /> : null}
            </TR>
          </THead>
          <TBody>
            {c.parties.map((p) => (
              <TR key={p.id}>
                <TD>
                  <span className="font-medium">{p.name}</span> {p.isOurClient ? <Badge tone="gold">Our client</Badge> : null}
                  {p.address ? <div className="text-xs text-muted-foreground">{p.address}</div> : null}
                </TD>
                <TD className="text-sm">{PARTY_ROLE_LABELS[p.partyRole]}</TD>
                <TD className="hidden md:table-cell text-sm">{p.counselName ?? '—'}</TD>
                <TD className="hidden lg:table-cell text-sm">{p.contactInfo ?? '—'}</TD>
                {writable ? (
                  <TD className="text-right whitespace-nowrap">
                    <Button variant="ghost" size="icon-sm" aria-label={`Edit ${p.name}`} onClick={() => setEditing(p)}>
                      <Pencil />
                    </Button>
                    <Button variant="ghost" size="icon-sm" aria-label={`Remove ${p.name}`} onClick={() => setRemoving(p)}>
                      <Trash2 />
                    </Button>
                  </TD>
                ) : null}
              </TR>
            ))}
          </TBody>
        </Table>
      )}
      <PartyDialog caseId={c.id} party={editing === 'new' ? undefined : (editing ?? undefined)} open={editing !== null} onOpenChange={(o) => !o && setEditing(null)} />
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title="Remove party?"
        description={removing?.name}
        confirmLabel="Remove"
        destructive
        loading={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing)}
      />
    </Card>
  );
}

const partySchema = z.object({
  partyRole: z.enum(PARTY_ROLES),
  name: z.string().trim().min(2, 'Must be at least 2 characters').max(200),
  isOurClient: z.boolean(),
  counselName: z.string().trim().max(160),
  contactInfo: z.string().trim().max(300),
  address: z.string().trim().max(400),
});
type PartyForm = z.infer<typeof partySchema>;

function PartyDialog({ caseId, party, open, onOpenChange }: { caseId: string; party?: CaseParty; open: boolean; onOpenChange: (o: boolean) => void }) {
  const invalidate = useInvalidateCase();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<PartyForm>({
    resolver: zodResolver(partySchema),
    values: { partyRole: party?.partyRole ?? 'RESPONDENT', name: party?.name ?? '', isOurClient: party?.isOurClient ?? false, counselName: party?.counselName ?? '', contactInfo: party?.contactInfo ?? '', address: party?.address ?? '' },
  });
  const e = form.formState.errors;
  const [watchedName, watchedOurs] = useWatch({ control: form.control, name: ['name', 'isOurClient'] });
  const save = useMutation({
    mutationFn: (v: PartyForm) => (party ? api.patch(`/cases/${caseId}/parties/${party.id}`, v) : api.post(`/cases/${caseId}/parties`, compact(v))),
    onSuccess: () => {
      toast.success(party ? 'Party updated' : 'Party added');
      invalidate();
      form.reset();
      onOpenChange(false);
    },
    onError: (err) => setFormError(applyServerErrors(err, form.setError, Object.keys(partySchema.shape))),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={party ? 'Edit party' : 'Add party'}>
        <form id="party-form" noValidate className="grid gap-4" onSubmit={form.handleSubmit((v) => save.mutate(v))}>
          <FormAlert message={formError} />
          <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
            <Field label="Role" htmlFor="p-role">
              <Select id="p-role" {...form.register('partyRole')}>
                <EnumOptions labels={PARTY_ROLE_LABELS} />
              </Select>
            </Field>
            <Field label="Name" htmlFor="p-name" required error={e.name?.message}>
              <Input id="p-name" {...form.register('name')} />
            </Field>
          </div>
          <Field label="Counsel" htmlFor="p-counsel" error={e.counselName?.message}>
            <Input id="p-counsel" {...form.register('counselName')} />
          </Field>
          <Field label="Contact" htmlFor="p-contact" error={e.contactInfo?.message}>
            <Input id="p-contact" {...form.register('contactInfo')} />
          </Field>
          <Field label="Address" htmlFor="p-address" error={e.address?.message}>
            <Textarea id="p-address" rows={2} {...form.register('address')} />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox {...form.register('isOurClient')} /> This party is our client
          </label>
          <InlineConflictCheck names={[{ name: watchedName ?? '', side: watchedOurs ? 'CLIENT' : 'OPPOSING' }]} excludeCaseId={caseId} />
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="party-form" loading={save.isPending}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================ Hearings / documents / tasks tabs

function TabCard({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>{title}</CardTitle>
        {action}
      </CardHeader>
      {children}
    </Card>
  );
}

function HearingsTab({ caseId, canSchedule, onSchedule }: { caseId: string; canSchedule: boolean; onSchedule: () => void }) {
  const [page, setPage] = useState(1);
  const q = useHearings({ caseId, page, limit: 20, sortBy: 'startAt', sortOrder: 'desc' });
  return (
    <TabCard
      title="Hearing history"
      action={
        canSchedule ? (
          <Button size="sm" variant="outline" onClick={onSchedule}>
            <CalendarPlus /> Schedule
          </Button>
        ) : null
      }
    >
      {q.isPending ? (
        <LoadingRows rows={3} />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : q.data.data.length === 0 ? (
        <EmptyState title="No hearings yet" className="py-8" />
      ) : (
        <>
          <Table>
            <THead>
              <TR>
                <TH>Date</TH>
                <TH>Type & purpose</TH>
                <TH className="hidden md:table-cell">Venue</TH>
                <TH className="hidden lg:table-cell">Result</TH>
                <TH>Status</TH>
              </TR>
            </THead>
            <TBody>
              {q.data.data.map((h) => (
                <TR key={h.id}>
                  <TD className="whitespace-nowrap">
                    <Link to={`/hearings/${h.id}`} className="font-medium hover:underline">
                      {formatDateTime(h.startAt)}
                    </Link>
                  </TD>
                  <TD>
                    <div className="text-sm">{HEARING_TYPE_LABELS[h.hearingType]}</div>
                    <div className="max-w-xs truncate text-xs text-muted-foreground">{h.purpose ?? ''}</div>
                  </TD>
                  <TD className="hidden md:table-cell text-sm">{[h.court?.shortName ?? h.court?.name, h.courtroom?.roomNumber].filter(Boolean).join(' · ') || '—'}</TD>
                  <TD className="hidden lg:table-cell max-w-xs truncate text-sm text-muted-foreground">{h.adjournmentReason ?? h.outcomeSummary ?? h.orderSummary ?? '—'}</TD>
                  <TD>
                    <HearingStatusBadge status={h.status} />
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
          <Pagination meta={q.data.meta} onPage={setPage} />
        </>
      )}
    </TabCard>
  );
}

function DocumentsTab({ caseId, canUpload, onUpload }: { caseId: string; canUpload: boolean; onUpload: () => void }) {
  const [page, setPage] = useState(1);
  const q = useDocuments({ caseId, page, limit: 20 });
  const download = useMutation({
    mutationFn: (d: { id: string; name: string }) => downloadFile(`/documents/${d.id}/download`, d.name),
    onError: (err) => toast.error(errorMessage(err)),
  });
  return (
    <TabCard
      title="Documents"
      action={
        canUpload ? (
          <Button size="sm" variant="outline" onClick={onUpload}>
            <FilePlus2 /> Upload
          </Button>
        ) : null
      }
    >
      {q.isPending ? (
        <LoadingRows rows={3} />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : q.data.data.length === 0 ? (
        <EmptyState title="No documents on this matter" description="Private documents of other members are not listed." className="py-8" />
      ) : (
        <>
          <Table>
            <THead>
              <TR>
                <TH>Document</TH>
                <TH className="hidden md:table-cell">Category</TH>
                <TH className="hidden sm:table-cell">Visibility</TH>
                <TH className="hidden lg:table-cell">Uploaded</TH>
                <TH className="w-12" />
              </TR>
            </THead>
            <TBody>
              {q.data.data.map((d) => (
                <TR key={d.id}>
                  <TD>
                    <Link to={`/documents/${d.id}`} className="font-medium hover:underline">
                      {d.title}
                    </Link>
                    <div className="text-xs text-muted-foreground">
                      {d.version?.originalFilename} {d.version ? `· ${formatBytes(d.version.sizeBytes)}` : ''}
                    </div>
                  </TD>
                  <TD className="hidden md:table-cell text-sm">{DOCUMENT_CATEGORY_LABELS[d.category]}</TD>
                  <TD className="hidden sm:table-cell">
                    <VisibilityBadge visibility={d.visibility} />
                  </TD>
                  <TD className="hidden lg:table-cell text-sm">
                    {formatDate(d.createdAt)} · {d.uploadedBy.fullName}
                  </TD>
                  <TD>
                    {d.canDownload ? (
                      <Button variant="ghost" size="icon-sm" aria-label={`Download ${d.title}`} loading={download.isPending && download.variables?.id === d.id} onClick={() => download.mutate({ id: d.id, name: d.version?.originalFilename ?? d.title })}>
                        <Download />
                      </Button>
                    ) : null}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
          <Pagination meta={q.data.meta} onPage={setPage} />
        </>
      )}
    </TabCard>
  );
}

function TasksTab({ caseId, canCreate, onCreate }: { caseId: string; canCreate: boolean; onCreate: () => void }) {
  const [page, setPage] = useState(1);
  const q = useTasks({ caseId, page, limit: 20, sortBy: 'dueDate', sortOrder: 'asc' });
  return (
    <TabCard
      title="Tasks"
      action={
        canCreate ? (
          <Button size="sm" variant="outline" onClick={onCreate}>
            <ListPlus /> New task
          </Button>
        ) : null
      }
    >
      {q.isPending ? (
        <LoadingRows rows={3} />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : q.data.data.length === 0 ? (
        <EmptyState title="No tasks on this matter" className="py-8" />
      ) : (
        <>
          <ul className="divide-y border-t">
            {q.data.data.map((t) => (
              <li key={t.id}>
                <Link to={`/tasks?task=${t.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-muted/50">
                  <div className="min-w-0 flex-1">
                    <p className={cn('truncate text-sm font-medium', t.status === 'DONE' && 'text-muted-foreground line-through')}>{t.title}</p>
                    <p className={cn('text-xs', t.isOverdue ? 'text-destructive' : 'text-muted-foreground')}>
                      {t.assignee?.fullName ?? 'Unassigned'}
                      {t.dueDate ? ` · due ${formatDate(t.dueDate)}` : ''}
                    </p>
                  </div>
                  <PriorityBadge priority={t.priority} />
                  <TaskStatusBadge status={t.status} />
                </Link>
              </li>
            ))}
          </ul>
          <Pagination meta={q.data.meta} onPage={setPage} />
        </>
      )}
    </TabCard>
  );
}

// ============================================================================ Notes

function NotesTab({ caseId, writable }: { caseId: string; writable: boolean }) {
  const { can } = useAuth();
  const q = useCaseNotes(caseId);
  const canWrite = writable && can('cases:write');
  return (
    <div className="grid gap-4">
      {canWrite ? <NoteComposer caseId={caseId} /> : null}
      {q.isPending ? (
        <LoadingRows rows={3} />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : q.data.length === 0 ? (
        <Card>
          <EmptyState title="No notes yet" description="Internal notes are visible to everyone with access to this matter." className="py-8" />
        </Card>
      ) : (
        q.data.map((n) => <NoteCard key={n.id} note={n} caseId={caseId} canWrite={canWrite} />)
      )}
    </div>
  );
}

function NoteComposer({ caseId, parentNoteId, onDone }: { caseId: string; parentNoteId?: string; onDone?: () => void }) {
  const qc = useQueryClient();
  const [body, setBody] = useState('');
  const post = useMutation({
    mutationFn: () => api.post(`/cases/${caseId}/notes`, { body: body.trim(), ...(parentNoteId ? { parentNoteId } : {}) }),
    onSuccess: () => {
      setBody('');
      void qc.invalidateQueries({ queryKey: caseKeys.notes(caseId) });
      void qc.invalidateQueries({ queryKey: caseKeys.detail(caseId) });
      onDone?.();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  return (
    <form
      className={cn('grid gap-2', !parentNoteId && 'rounded-xl border bg-card p-3')}
      onSubmit={(e) => {
        e.preventDefault();
        if (body.trim()) post.mutate();
      }}
    >
      <Textarea rows={parentNoteId ? 2 : 3} value={body} onChange={(e) => setBody(e.target.value)} placeholder={parentNoteId ? 'Write a reply…' : 'Add an internal note (strategy, instructions, call summary)…'} aria-label={parentNoteId ? 'Reply' : 'New note'} maxLength={10000} />
      <div className="flex gap-2">
        <Button type="submit" size="sm" loading={post.isPending} disabled={!body.trim()}>
          {parentNoteId ? 'Reply' : 'Add note'}
        </Button>
        {onDone ? (
          <Button type="button" size="sm" variant="ghost" onClick={onDone}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}

function NoteCard({ note, caseId, canWrite, nested }: { note: Note; caseId: string; canWrite: boolean; nested?: boolean }) {
  const qc = useQueryClient();
  const [replying, setReplying] = useState(false);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(note.body);
  const [deleting, setDeleting] = useState(false);
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: caseKeys.notes(caseId) });
    void qc.invalidateQueries({ queryKey: caseKeys.detail(caseId) });
  };
  const update = useMutation({
    mutationFn: (body: { body?: string; isPinned?: boolean }) => api.patch(`/notes/${note.id}`, body),
    onSuccess: () => {
      setEditing(false);
      refresh();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const remove = useMutation({
    mutationFn: () => api.delete(`/notes/${note.id}`),
    onSuccess: () => {
      setDeleting(false);
      refresh();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  return (
    <div className={cn(!nested && 'rounded-xl border bg-card p-4', nested && 'border-l-2 pl-3')}>
      <div className="flex items-start gap-2">
        <Avatar name={note.author.fullName} className="size-8 text-xs" />
        <div className="min-w-0 flex-1">
          <p className="text-sm">
            <span className="font-medium">{note.author.fullName}</span>{' '}
            <span className="text-xs text-muted-foreground">
              · <time dateTime={note.createdAt}>{relativeTime(note.createdAt)}</time>
              {note.editedAt ? ' · edited' : ''}
            </span>
            {note.isPinned ? (
              <Badge tone="gold" className="ml-2">
                <Pin className="size-3" aria-hidden /> Pinned
              </Badge>
            ) : null}
          </p>
          {editing ? (
            <div className="mt-2 grid gap-2">
              <Textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} aria-label="Edit note" />
              <div className="flex gap-2">
                <Button size="sm" loading={update.isPending} disabled={!text.trim()} onClick={() => update.mutate({ body: text.trim() })}>
                  Save
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <p className="mt-1 text-sm whitespace-pre-wrap">{note.body}</p>
          )}
          {canWrite && !editing ? (
            <div className="mt-1 flex flex-wrap gap-1">
              {!nested ? (
                <Button variant="ghost" size="sm" onClick={() => setReplying(true)}>
                  <Reply /> Reply
                </Button>
              ) : null}
              {note.canEdit ? (
                <>
                  {!nested ? (
                    <Button variant="ghost" size="sm" onClick={() => update.mutate({ isPinned: !note.isPinned })}>
                      {note.isPinned ? <PinOff /> : <Pin />} {note.isPinned ? 'Unpin' : 'Pin'}
                    </Button>
                  ) : null}
                  <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
                    <Pencil /> Edit
                  </Button>
                  <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setDeleting(true)}>
                    <Trash2 /> Delete
                  </Button>
                </>
              ) : null}
            </div>
          ) : null}
          {note.replies.length ? (
            <div className="mt-3 grid gap-3">
              {note.replies.map((r) => (
                <NoteCard key={r.id} note={r} caseId={caseId} canWrite={canWrite} nested />
              ))}
            </div>
          ) : null}
          {replying ? (
            <div className="mt-3">
              <NoteComposer caseId={caseId} parentNoteId={note.id} onDone={() => setReplying(false)} />
            </div>
          ) : null}
        </div>
      </div>
      <ConfirmDialog open={deleting} onOpenChange={setDeleting} title="Delete note?" confirmLabel="Delete" destructive loading={remove.isPending} onConfirm={() => remove.mutate()} />
    </div>
  );
}

// ============================================================================ Timeline

function TimelineTab({ caseId }: { caseId: string }) {
  const [page, setPage] = useState(1);
  const q = useCaseEvents(caseId, page);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Matter timeline</CardTitle>
        <p className="text-sm text-muted-foreground">Append-only record of everything that happened on this matter.</p>
      </CardHeader>
      {q.isPending ? (
        <LoadingRows rows={5} />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : q.data.data.length === 0 ? (
        <EmptyState title="No events" className="py-8" />
      ) : (
        <>
          <ol className="relative mx-5 mb-4 border-l pl-5">
            {q.data.data.map((ev) => (
              <li key={ev.id} className="relative pb-4">
                <span className="absolute top-1.5 -left-[25px] size-2.5 rounded-full border-2 border-card bg-primary" aria-hidden />
                <p className="text-sm">{ev.title}</p>
                <p className="text-xs text-muted-foreground">
                  {ev.actor?.fullName ?? 'System'} · <time dateTime={ev.occurredAt}>{formatDateTime(ev.occurredAt)}</time> · <span className="font-mono">{ev.eventType.toLowerCase()}</span>
                </p>
              </li>
            ))}
          </ol>
          <Pagination meta={q.data.meta} onPage={setPage} />
        </>
      )}
    </Card>
  );
}

/** CNR with copy + "open eCourts": the portal's search sits behind a CAPTCHA, so the user pastes it there. */
function CnrValue({ cnr }: { cnr: string }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(cnr);
      toast.success('CNR copied', { description: 'Paste it into the CNR search on the eCourts portal.' });
    } catch {
      toast.error('Could not copy. Select the number and copy it manually.');
    }
  };
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="font-mono" title={cnr}>
        {displayCnr(cnr)}
      </span>
      <Button variant="ghost" size="sm" className="h-7 px-2" onClick={() => void copy()} aria-label="Copy CNR">
        <Copy /> Copy
      </Button>
      <Button variant="ghost" size="sm" className="h-7 px-2" asChild>
        <a href={ECOURTS_SERVICES_URL} target="_blank" rel="noopener noreferrer" title="Opens the official eCourts services portal in a new tab and copies the CNR" onClick={() => void navigator.clipboard?.writeText(cnr).catch(() => undefined)}>
          <ExternalLink /> eCourts
        </a>
      </Button>
    </span>
  );
}
