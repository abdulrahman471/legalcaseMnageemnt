import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  CASE_CATEGORIES,
  CASE_CATEGORY_LABELS,
  CASE_STATUS_LABELS,
  PARTY_ROLES,
  PARTY_ROLE_LABELS,
  PRIORITIES,
  PRIORITY_LABELS,
  type CaseCategory,
  type CaseStatus,
  type Priority,
} from '@lexflow/shared';
import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Controller, useFieldArray, useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { z } from 'zod';
import {
  Can,
  EmptyState,
  ErrorState,
  FormAlert,
  LoadingRows,
  PageHeader,
  Pagination,
  SearchInput,
} from '@/components/common';
import { CaseStatusBadge, EnumOptions, NextHearing, PriorityBadge } from '@/components/domain';
import { EntityPicker } from '@/components/EntityPicker';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/form-controls';
import { Dialog, DialogContent, DialogFooter, Tabs, TabsList, TabsTrigger } from '@/components/ui/overlays';
import { Card, Table, TBody, TD, TH, THead, TR } from '@/components/ui/surfaces';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { applyServerErrors } from '@/lib/forms';
import { useUrlFilters } from '@/lib/url-state';
import { compact, fromDateInput } from '@/lib/utils';
import { useClient, useClientPickerOptions } from '@/features/clients/api';
import { useCourt, useCourtPickerOptions } from '@/features/courts/api';
import { useLawyerPickerOptions } from '@/features/team/api';
import { CaseDuplicateNotice } from './CaseDuplicateNotice';
import { cnrField, cnrHint } from './cnr';
import { caseKeys, useCases, type CaseDetail, type CaseListParams } from './api';

const SORTS: Record<
  string,
  { label: string; sortBy: NonNullable<CaseListParams['sortBy']>; sortOrder: 'asc' | 'desc' }
> = {
  updated: { label: 'Recently updated', sortBy: 'updatedAt', sortOrder: 'desc' },
  hearing: { label: 'Next hearing', sortBy: 'nextHearingDate', sortOrder: 'asc' },
  priority: { label: 'Priority', sortBy: 'priority', sortOrder: 'desc' },
  ref: { label: 'Case reference', sortBy: 'caseRef', sortOrder: 'desc' },
  title: { label: 'Title A–Z', sortBy: 'title', sortOrder: 'asc' },
};

export function CasesPage() {
  const { access } = useAuth();
  const { values, page, set } = useUrlFilters([
    'search',
    'status',
    'category',
    'priority',
    'view',
    'sort',
    'mine',
    'clientId',
    'new',
  ] as const);
  const navigate = useNavigate();
  const sort = SORTS[values.sort] ?? SORTS.updated!;
  const q = useCases({
    page,
    limit: 20,
    search: values.search || undefined,
    status: (values.status as CaseStatus) || undefined,
    category: (values.category as CaseCategory) || undefined,
    priority: (values.priority as Priority) || undefined,
    clientId: values.clientId || undefined,
    archived: values.view === 'archived',
    mine: values.mine === '1' || undefined,
    sortBy: sort.sortBy,
    sortOrder: sort.sortOrder,
  });
  const filtered = !!(
    values.search ||
    values.status ||
    values.category ||
    values.priority ||
    values.mine ||
    values.clientId
  );

  return (
    <>
      <PageHeader
        title="Cases"
        description="Your firm's matters — search by title, case reference, CNR or court case number."
        actions={
          <Can permission="cases:write">
            <Button onClick={() => set({ new: '1' })}>
              <Plus /> Register case
            </Button>
          </Can>
        }
      />
      <Card>
        <div className="flex flex-col gap-3 border-b p-3">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <Tabs
              value={values.view === 'archived' ? 'archived' : 'current'}
              onValueChange={(v) => set({ view: v === 'archived' ? 'archived' : null })}
            >
              <TabsList>
                <TabsTrigger value="current">Current</TabsTrigger>
                <TabsTrigger value="archived">Archived</TabsTrigger>
              </TabsList>
            </Tabs>
            <SearchInput
              value={values.search}
              onChange={(v) => set({ search: v })}
              placeholder="Title, SLA/2026/…, CNR or case no."
              className="lg:max-w-sm lg:flex-1"
            />
            {access?.lawyerProfileId ? (
              <label className="flex items-center gap-2 text-sm whitespace-nowrap">
                <Checkbox
                  checked={values.mine === '1'}
                  onChange={(e) => set({ mine: e.target.checked ? '1' : null })}
                />
                Only my matters
              </label>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <Select
              aria-label="Status"
              value={values.status}
              onChange={(e) => set({ status: e.target.value })}
              className="sm:w-36"
            >
              <EnumOptions labels={CASE_STATUS_LABELS} placeholder="Any status" />
            </Select>
            <Select
              aria-label="Practice area"
              value={values.category}
              onChange={(e) => set({ category: e.target.value })}
              className="sm:w-44"
            >
              <EnumOptions labels={CASE_CATEGORY_LABELS} placeholder="All practice areas" />
            </Select>
            <Select
              aria-label="Priority"
              value={values.priority}
              onChange={(e) => set({ priority: e.target.value })}
              className="sm:w-36"
            >
              <EnumOptions labels={PRIORITY_LABELS} placeholder="Any priority" />
            </Select>
            <Select
              aria-label="Sort by"
              value={values.sort || 'updated'}
              onChange={(e) => set({ sort: e.target.value === 'updated' ? null : e.target.value })}
              className="sm:ml-auto sm:w-44"
            >
              {Object.entries(SORTS).map(([k, s]) => (
                <option key={k} value={k}>
                  Sort: {s.label}
                </option>
              ))}
            </Select>
          </div>
          {values.clientId ? (
            <p className="text-xs text-muted-foreground">
              Filtered to one client ·{' '}
              <button
                type="button"
                className="text-primary hover:underline"
                onClick={() => set({ clientId: null })}
              >
                Show all clients
              </button>
            </p>
          ) : null}
        </div>
        {q.isPending ? (
          <LoadingRows rows={8} />
        ) : q.isError ? (
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        ) : q.data.data.length === 0 ? (
          <EmptyState
            title={
              filtered
                ? 'No matters match these filters'
                : values.view === 'archived'
                  ? 'No archived matters'
                  : 'No matters yet'
            }
            description={
              filtered
                ? 'Try clearing a filter.'
                : access?.permissions.includes('cases:read_all')
                  ? 'Register your first case to start the case diary.'
                  : 'Matters you are assigned to will appear here.'
            }
          />
        ) : (
          <>
            <Table>
              <THead>
                <TR>
                  <TH>Matter</TH>
                  <TH className="hidden md:table-cell">Client</TH>
                  <TH className="hidden xl:table-cell">Court</TH>
                  <TH className="hidden sm:table-cell">Next hearing</TH>
                  <TH className="hidden lg:table-cell">Lead advocate</TH>
                  <TH>Status</TH>
                </TR>
              </THead>
              <TBody>
                {q.data.data.map((c) => (
                  <TR key={c.id} className="cursor-pointer" onClick={() => navigate(`/cases/${c.id}`)}>
                    <TD className="max-w-[18rem]">
                      <Link
                        to={`/cases/${c.id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="font-medium hover:underline"
                      >
                        {c.caseRef}
                      </Link>
                      <div className="truncate text-sm">{c.title}</div>
                      <div className="truncate text-xs text-muted-foreground">
                        {CASE_CATEGORY_LABELS[c.category]} · {c.stageLabel}
                        {c.cnrNumber ? ` · CNR ${c.cnrNumber}` : ''}
                      </div>
                    </TD>
                    <TD className="hidden md:table-cell text-sm">{c.client.name}</TD>
                    <TD className="hidden xl:table-cell text-sm">
                      {c.court ? (c.court.shortName ?? c.court.name) : '—'}
                    </TD>
                    <TD className="hidden sm:table-cell">
                      <NextHearing date={c.nextHearingDate} />
                    </TD>
                    <TD className="hidden lg:table-cell text-sm">{c.leadAdvocate?.fullName ?? '—'}</TD>
                    <TD>
                      <div className="flex flex-col items-start gap-1">
                        <CaseStatusBadge status={c.status} archived={!!c.archivedAt} />
                        {c.priority === 'HIGH' || c.priority === 'URGENT' ? (
                          <PriorityBadge priority={c.priority} />
                        ) : null}
                      </div>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <Pagination meta={q.data.meta} onPage={(p) => set({ page: p })} />
          </>
        )}
      </Card>
      <NewCaseDialog
        open={values.new === '1'}
        clientId={values.clientId || undefined}
        onOpenChange={(o) => !o && set({ new: null })}
        onCreated={(c) => {
          if (!('visible' in c)) navigate(`/cases/${c.id}`);
        }}
      />
    </>
  );
}

// ============================================================================ Register a case

const newCaseSchema = z.object({
  title: z.string().trim().min(3, 'Must be at least 3 characters').max(300),
  primaryClientId: z.string().min(1, 'Choose the client'),
  category: z.enum(CASE_CATEGORIES),
  caseType: z.string().trim().min(2, 'e.g. Recovery suit, Bail application, Writ petition').max(120),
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
  leadLawyerId: z.string(),
  parties: z.array(
    z.object({
      partyRole: z.enum(PARTY_ROLES),
      name: z.string().trim().min(2, 'Name required').max(200),
      isOurClient: z.boolean(),
      counselName: z.string().trim().max(160),
    }),
  ),
});
type NewCaseForm = z.input<typeof newCaseSchema>;
type NewCaseValues = z.output<typeof newCaseSchema>;

type CreateResult = CaseDetail | { id: string; caseRef: string; title: string; visible: false };

function NewCaseDialog({
  open,
  onOpenChange,
  clientId,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  clientId?: string;
  onCreated: (c: CreateResult) => void;
}) {
  const qc = useQueryClient();
  const { access } = useAuth();
  const presetClient = useClient(open ? clientId : undefined);
  const [labels, setLabels] = useState<{ client?: string; court?: string; lawyer?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<NewCaseForm, unknown, NewCaseValues>({
    resolver: zodResolver(newCaseSchema),
    defaultValues: {
      title: '',
      primaryClientId: clientId ?? '',
      category: 'CIVIL',
      caseType: '',
      priority: 'MEDIUM',
      description: '',
      courtId: '',
      courtLocationId: '',
      courtCaseNumber: '',
      filingNumber: '',
      cnrNumber: '',
      filingDate: '',
      jurisdiction: '',
      judgeName: '',
      leadLawyerId: access?.lawyerProfileId ?? '',
      parties: [],
    },
  });
  const { register, control, watch, setValue, formState } = form;
  const e = formState.errors;
  const parties = useFieldArray({ control, name: 'parties' });
  const courtId = watch('courtId');
  const court = useCourt(courtId || null);

  // Preset client from the URL (e.g. "New matter" on a client page).
  if (clientId && presetClient.data && !labels.client && watch('primaryClientId') === clientId) {
    setLabels((l) => ({ ...l, client: presetClient.data.name }));
  }

  const create = useMutation({
    mutationFn: (v: NewCaseValues) => {
      const { parties: ps, filingDate, ...rest } = v;
      return api.post<CreateResult>('/cases', {
        ...compact(rest),
        filingDate: fromDateInput(filingDate) ?? undefined,
        parties: ps.map((p) => compact(p)),
      });
    },
    onSuccess: (c) => {
      void qc.invalidateQueries({ queryKey: caseKeys.all });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success(`Case ${c.caseRef} registered`, {
        description:
          'visible' in c && c.visible === false
            ? 'You are not assigned to it, so it does not appear in your list.'
            : undefined,
      });
      form.reset();
      setLabels({});
      onOpenChange(false);
      onCreated(c);
    },
    onError: (err) => setFormError(applyServerErrors(err, form.setError, Object.keys(newCaseSchema.shape))),
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) setFormError(null);
        onOpenChange(o);
      }}
    >
      <DialogContent
        title="Register a case"
        description="The case reference is generated automatically. Court details can be added later."
        wide
      >
        <form
          id="new-case-form"
          noValidate
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={form.handleSubmit((v) => create.mutate(v))}
        >
          <div className="sm:col-span-2">
            <FormAlert message={formError} />
          </div>
          <Field
            label="Case title"
            htmlFor="title"
            required
            error={e.title?.message}
            className="sm:col-span-2"
            hint="e.g. Mehta Traders v. Sunrise Logistics — recovery of dues"
          >
            <Input id="title" autoFocus aria-invalid={!!e.title} {...register('title')} />
          </Field>
          <Field label="Client" htmlFor="primaryClientId" required error={e.primaryClientId?.message}>
            <Controller
              control={control}
              name="primaryClientId"
              render={({ field }) => (
                <EntityPicker
                  id="primaryClientId"
                  value={field.value}
                  selectedLabel={labels.client}
                  invalid={!!e.primaryClientId}
                  useOptions={useClientPickerOptions}
                  placeholder="Search clients…"
                  onChange={(o) => {
                    field.onChange(o?.id ?? '');
                    setLabels((l) => ({ ...l, client: o?.label }));
                  }}
                />
              )}
            />
          </Field>
          <Field
            label="Lead advocate"
            htmlFor="leadLawyerId"
            error={e.leadLawyerId?.message}
            hint={access?.lawyerProfileId ? 'Defaults to you' : undefined}
          >
            <Controller
              control={control}
              name="leadLawyerId"
              render={({ field }) => (
                <EntityPicker
                  id="leadLawyerId"
                  value={field.value}
                  selectedLabel={
                    labels.lawyer ??
                    (field.value && field.value === access?.lawyerProfileId ? 'Me' : undefined)
                  }
                  useOptions={useLawyerPickerOptions}
                  placeholder="Assign later"
                  onChange={(o) => {
                    field.onChange(o?.id ?? '');
                    setLabels((l) => ({ ...l, lawyer: o?.label }));
                  }}
                />
              )}
            />
          </Field>
          <Field label="Practice area" htmlFor="category" required>
            <Select id="category" {...register('category')}>
              <EnumOptions labels={CASE_CATEGORY_LABELS} />
            </Select>
          </Field>
          <Field label="Case type" htmlFor="caseType" required error={e.caseType?.message}>
            <Input
              id="caseType"
              placeholder="e.g. Recovery suit"
              aria-invalid={!!e.caseType}
              {...register('caseType')}
            />
          </Field>
          <Field label="Priority" htmlFor="priority">
            <Select id="priority" {...register('priority')}>
              <EnumOptions labels={PRIORITY_LABELS} />
            </Select>
          </Field>
          <Field label="Filing date" htmlFor="filingDate" error={e.filingDate?.message}>
            <Input id="filingDate" type="date" {...register('filingDate')} />
          </Field>

          <fieldset className="grid gap-4 rounded-lg border p-3 sm:col-span-2 sm:grid-cols-2">
            <legend className="px-1 text-sm font-medium">Court</legend>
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
                    placeholder="Search courts…"
                    onChange={(o) => {
                      field.onChange(o?.id ?? '');
                      setValue('courtLocationId', '');
                      setLabels((l) => ({ ...l, court: o?.label }));
                    }}
                  />
                )}
              />
            </Field>
            <Field label="Bench / complex" htmlFor="courtLocationId" error={e.courtLocationId?.message}>
              <Select
                id="courtLocationId"
                disabled={!courtId || !court.data?.locations.length}
                {...register('courtLocationId')}
              >
                <option value="">
                  {!courtId ? 'Choose a court first' : court.isPending ? 'Loading…' : 'Not specified'}
                </option>
                {court.data?.locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.benchName} — {l.city}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label="CNR number"
              htmlFor="cnrNumber"
              error={e.cnrNumber?.message}
              hint={cnrHint(watch('cnrNumber')) ?? '16 characters from eCourts'}
            >
              <Input
                id="cnrNumber"
                className="font-mono uppercase"
                maxLength={24}
                aria-invalid={!!e.cnrNumber}
                {...register('cnrNumber')}
              />
            </Field>
            <Field label="Court case number" htmlFor="courtCaseNumber" error={e.courtCaseNumber?.message}>
              <Input
                id="courtCaseNumber"
                placeholder="e.g. CS(COMM) 512/2026"
                {...register('courtCaseNumber')}
              />
            </Field>
            <div className="empty:hidden sm:col-span-2">
              <CaseDuplicateNotice
                cnrNumber={watch('cnrNumber')}
                courtCaseNumber={watch('courtCaseNumber')}
                courtId={courtId}
              />
            </div>
            <Field label="Filing number" htmlFor="filingNumber" error={e.filingNumber?.message}>
              <Input id="filingNumber" {...register('filingNumber')} />
            </Field>
            <Field label="Judge / bench" htmlFor="judgeName" error={e.judgeName?.message}>
              <Input id="judgeName" {...register('judgeName')} />
            </Field>
            <Field
              label="Jurisdiction"
              htmlFor="jurisdiction"
              error={e.jurisdiction?.message}
              className="sm:col-span-2"
            >
              <Input
                id="jurisdiction"
                placeholder="e.g. Original civil jurisdiction"
                {...register('jurisdiction')}
              />
            </Field>
          </fieldset>

          <fieldset className="grid gap-3 rounded-lg border p-3 sm:col-span-2">
            <legend className="px-1 text-sm font-medium">Parties</legend>
            {parties.fields.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Optional — add petitioners, respondents and opposing counsel now or later.
              </p>
            ) : null}
            {parties.fields.map((p, i) => (
              <div
                key={p.id}
                className="grid gap-2 rounded-md bg-muted/40 p-2 sm:grid-cols-[9rem_1fr_1fr_auto] sm:items-end"
              >
                <Field label="Role" htmlFor={`parties.${i}.partyRole`}>
                  <Select id={`parties.${i}.partyRole`} {...register(`parties.${i}.partyRole`)}>
                    <EnumOptions labels={PARTY_ROLE_LABELS} />
                  </Select>
                </Field>
                <Field label="Name" htmlFor={`parties.${i}.name`} error={e.parties?.[i]?.name?.message}>
                  <Input id={`parties.${i}.name`} {...register(`parties.${i}.name`)} />
                </Field>
                <Field label="Counsel" htmlFor={`parties.${i}.counselName`}>
                  <Input id={`parties.${i}.counselName`} {...register(`parties.${i}.counselName`)} />
                </Field>
                <div className="flex items-center gap-2 pb-1.5">
                  <label className="flex items-center gap-1.5 text-xs whitespace-nowrap">
                    <Checkbox {...register(`parties.${i}.isOurClient`)} /> Our client
                  </label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Remove party"
                    onClick={() => parties.remove(i)}
                  >
                    <Trash2 />
                  </Button>
                </div>
              </div>
            ))}
            <div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  parties.append({
                    partyRole: parties.fields.length ? 'RESPONDENT' : 'PETITIONER',
                    name: '',
                    isOurClient: parties.fields.length === 0,
                    counselName: '',
                  })
                }
              >
                <Plus /> Add party
              </Button>
            </div>
          </fieldset>

          <Field
            label="Brief / facts"
            htmlFor="description"
            error={e.description?.message}
            className="sm:col-span-2"
          >
            <Textarea id="description" rows={3} {...register('description')} />
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="new-case-form" loading={create.isPending}>
            Register case
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
