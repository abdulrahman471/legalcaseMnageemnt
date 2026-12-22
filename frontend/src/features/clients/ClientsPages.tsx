import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CLIENT_TYPE_LABELS, INDIAN_STATES, type ClientStatus, type ClientType } from '@lexflow/shared';
import {
  Archive,
  ArchiveRestore,
  Building2,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  ShieldQuestion,
  Star,
  Trash2,
  UserRound,
} from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { z } from 'zod';
import {
  Can,
  ConfirmDialog,
  Detail,
  EmptyState,
  ErrorState,
  FormAlert,
  LoadingRows,
  PageHeader,
  Pagination,
  SearchInput,
} from '@/components/common';
import { CaseStatusBadge, EnumOptions, NextHearing } from '@/components/domain';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/form-controls';
import { Dialog, DialogContent, DialogFooter, Tabs, TabsList, TabsTrigger } from '@/components/ui/overlays';
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from '@/components/ui/surfaces';
import { ClientStatementCard } from '@/features/billing/ClientStatementCard';
import { InlineConflictCheck } from '@/features/conflicts/InlineConflictCheck';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { applyServerErrors } from '@/lib/forms';
import { useUrlFilters } from '@/lib/url-state';
import { compact, formatDate, formatDateTime } from '@/lib/utils';
import { useCases } from '@/features/cases/api';
import { DuplicateNotice } from '@/components/DuplicateNotice';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import {
  clientKeys,
  useClient,
  useClientDuplicates,
  useClients,
  type Client,
  type ClientContact,
  type ClientDetail,
  type ClientDuplicateField,
} from './api';

// ============================================================================ List

export function ClientsPage() {
  const { values, page, set } = useUrlFilters(['search', 'clientType', 'status', 'view'] as const);
  const archived = values.view === 'archived';
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();
  const q = useClients({
    page,
    limit: 20,
    search: values.search || undefined,
    clientType: (values.clientType as ClientType) || undefined,
    status: (values.status as ClientStatus) || undefined,
    archived,
    sortBy: 'name',
    sortOrder: 'asc',
  });

  return (
    <>
      <PageHeader
        title="Clients"
        description="Individuals and organisations your firm represents."
        actions={
          <>
            <Button variant="outline" asChild>
              <Link to="/clients/conflict-check">
                <ShieldQuestion /> Conflict check
              </Link>
            </Button>
            <Can permission="clients:write">
              <Button onClick={() => setCreating(true)}>
                <Plus /> New client
              </Button>
            </Can>
          </>
        }
      />
      <Card>
        <div className="flex flex-col gap-3 border-b p-3 lg:flex-row lg:items-center">
          <Tabs
            value={archived ? 'archived' : 'active'}
            onValueChange={(v) => set({ view: v === 'archived' ? 'archived' : null })}
          >
            <TabsList>
              <TabsTrigger value="active">Current</TabsTrigger>
              <TabsTrigger value="archived">Archived</TabsTrigger>
            </TabsList>
          </Tabs>
          <SearchInput
            value={values.search}
            onChange={(v) => set({ search: v })}
            placeholder="Search name, email or phone…"
            className="lg:max-w-xs lg:flex-1"
          />
          <div className="flex gap-2">
            <Select
              aria-label="Client type"
              value={values.clientType}
              onChange={(e) => set({ clientType: e.target.value })}
              className="w-40"
            >
              <EnumOptions labels={CLIENT_TYPE_LABELS} placeholder="All types" />
            </Select>
            <Select
              aria-label="Status"
              value={values.status}
              onChange={(e) => set({ status: e.target.value })}
              className="w-36"
            >
              <option value="">Any status</option>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </Select>
          </div>
        </div>
        {q.isPending ? (
          <LoadingRows />
        ) : q.isError ? (
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        ) : q.data.data.length === 0 ? (
          <EmptyState
            title={
              values.search || values.clientType || values.status
                ? 'No clients match these filters'
                : archived
                  ? 'No archived clients'
                  : 'No clients yet'
            }
            description={archived ? undefined : 'Add your first client to open matters for them.'}
          />
        ) : (
          <>
            <Table>
              <THead>
                <TR>
                  <TH>Client</TH>
                  <TH className="hidden md:table-cell">Contact</TH>
                  <TH className="hidden lg:table-cell">Location</TH>
                  <TH className="text-right">Matters</TH>
                  <TH className="hidden sm:table-cell">Status</TH>
                </TR>
              </THead>
              <TBody>
                {q.data.data.map((c) => (
                  <TR key={c.id} className="cursor-pointer" onClick={() => navigate(`/clients/${c.id}`)}>
                    <TD>
                      <Link
                        to={`/clients/${c.id}`}
                        className="flex items-center gap-2 font-medium hover:underline"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {c.clientType === 'CORPORATE' ? (
                          <Building2 className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                        ) : (
                          <UserRound className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                        )}
                        <span className="truncate">{c.name}</span>
                      </Link>
                      <span className="text-xs text-muted-foreground">
                        {CLIENT_TYPE_LABELS[c.clientType]}
                      </span>
                    </TD>
                    <TD className="hidden md:table-cell">
                      <div className="truncate text-sm">{c.email ?? '—'}</div>
                      <div className="text-xs text-muted-foreground">{c.phone ?? ''}</div>
                    </TD>
                    <TD className="hidden lg:table-cell text-sm">
                      {[c.city, c.state].filter(Boolean).join(', ') || '—'}
                    </TD>
                    <TD className="text-right tabular-nums">
                      {c.openCaseCount ?? c.caseCount}
                      <span className="text-xs text-muted-foreground"> / {c.caseCount}</span>
                    </TD>
                    <TD className="hidden sm:table-cell">
                      {c.archivedAt ? (
                        <Badge tone="neutral">Archived</Badge>
                      ) : (
                        <Badge tone={c.status === 'ACTIVE' ? 'success' : 'neutral'}>
                          {c.status === 'ACTIVE' ? 'Active' : 'Inactive'}
                        </Badge>
                      )}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <Pagination meta={q.data.meta} onPage={(p) => set({ page: p })} />
          </>
        )}
      </Card>
      <ClientFormDialog
        open={creating}
        onOpenChange={setCreating}
        onSaved={(c) => navigate(`/clients/${c.id}`)}
      />
    </>
  );
}

// ============================================================================ Create / edit

const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const clientSchema = z.object({
  clientType: z.enum(['INDIVIDUAL', 'CORPORATE']),
  name: z.string().trim().min(2, 'Must be at least 2 characters').max(200),
  email: z.union([z.literal(''), z.email('Must be a valid email')]),
  phone: z.string().trim().max(20),
  alternatePhone: z.string().trim().max(20),
  address: z.string().trim().max(400),
  city: z.string().trim().max(80),
  state: z.string(),
  pincode: z
    .string()
    .trim()
    .refine((v) => !v || /^[1-9]\d{5}$/.test(v), 'PIN code must be 6 digits'),
  pan: z
    .string()
    .trim()
    .toUpperCase()
    .refine((v) => !v || PAN_RE.test(v), 'PAN must look like ABCDE1234F'),
  gstin: z.string().trim().toUpperCase().max(15),
  occupation: z.string().trim().max(120),
  notes: z.string().trim().max(2000),
  consentRecorded: z.boolean(),
});
type ClientForm = z.infer<typeof clientSchema>;
const CLIENT_FIELDS = Object.keys(clientSchema.shape);

const DUP_FIELD_LABEL: Record<ClientDuplicateField, string> = {
  name: 'name',
  email: 'email',
  phone: 'phone number',
  pan: 'PAN',
};
const joinFields = (fields: ClientDuplicateField[]) => {
  const words = fields.map((f) => DUP_FIELD_LABEL[f]);
  return words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : (words[0] ?? '');
};

function ClientFormDialog({
  open,
  onOpenChange,
  client,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  client?: ClientDetail;
  onSaved?: (c: ClientDetail) => void;
}) {
  const qc = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<ClientForm>({
    resolver: zodResolver(clientSchema),
    values: {
      clientType: client?.clientType ?? 'INDIVIDUAL',
      name: client?.name ?? '',
      email: client?.email ?? '',
      phone: client?.phone ?? '',
      alternatePhone: client?.alternatePhone ?? '',
      address: client?.address ?? '',
      city: client?.city ?? '',
      state: client?.state ?? '',
      pincode: client?.pincode ?? '',
      pan: '',
      gstin: client?.gstin ?? '',
      occupation: client?.occupation ?? '',
      notes: client?.notes ?? '',
      consentRecorded: !!client?.consentRecordedAt,
    },
  });
  const { register, formState, setError, watch } = form;
  const e = formState.errors;

  const save = useMutation({
    mutationFn: (v: ClientForm) => {
      const { pan, consentRecorded, ...rest } = v;
      if (client) {
        // Edit: '' clears a field; PAN is only sent when a new value is typed (the stored one is masked).
        return api.patch<ClientDetail>(`/clients/${client.id}`, {
          ...rest,
          ...(pan ? { pan } : {}),
          ...(consentRecorded && !client.consentRecordedAt ? { consentRecorded: true } : {}),
        });
      }
      return api.post<ClientDetail>('/clients', {
        ...compact(rest),
        ...(pan ? { pan } : {}),
        consentRecorded,
      });
    },
    onSuccess: (c) => {
      void qc.invalidateQueries({ queryKey: clientKeys.all });
      toast.success(client ? 'Client updated' : 'Client created');
      onOpenChange(false);
      onSaved?.(c);
    },
    onError: (err) => setFormError(applyServerErrors(err, setError, CLIENT_FIELDS)),
  });

  const corporate = watch('clientType') === 'CORPORATE';
  const [wName, wEmail, wPhone, wPan] = watch(['name', 'email', 'phone', 'pan']);
  const dupInput = useDebouncedValue({ name: wName, email: wEmail, phone: wPhone, pan: wPan }, 500);
  const duplicates = useClientDuplicates(dupInput, client?.id);

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          form.reset();
          setFormError(null);
        }
        onOpenChange(o);
      }}
    >
      <DialogContent
        title={client ? 'Edit client' : 'New client'}
        description="Only the client name is required. Identifiers are stored masked."
        wide
      >
        <form
          id="client-form"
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
          {open && duplicates.data?.length ? (
            <div className="sm:col-span-2">
              <DuplicateNotice
                title={
                  duplicates.data.length === 1
                    ? 'This client may already exist in your firm'
                    : 'These clients may already exist in your firm'
                }
                items={duplicates.data.map((d) => ({
                  id: d.id,
                  href: `/clients/${d.id}`,
                  label: d.name,
                  sub: [CLIENT_TYPE_LABELS[d.clientType], d.archived ? 'Archived' : null]
                    .filter(Boolean)
                    .join(' · '),
                  reason: `Same ${joinFields(d.matched)}`,
                }))}
              />
            </div>
          ) : null}
          <Field label="Client type" htmlFor="clientType" required>
            <Select id="clientType" {...register('clientType')}>
              <EnumOptions labels={CLIENT_TYPE_LABELS} />
            </Select>
          </Field>
          <Field
            label={corporate ? 'Organisation name' : 'Full name'}
            htmlFor="name"
            required
            error={e.name?.message}
          >
            <Input id="name" autoFocus aria-invalid={!!e.name} {...register('name')} />
          </Field>
          {open ? (
            <div className="sm:col-span-2">
              <InlineConflictCheck names={[{ name: wName ?? '', side: 'CLIENT' }]} excludeClientId={client?.id} />
            </div>
          ) : null}
          <Field label="Email" htmlFor="email" error={e.email?.message}>
            <Input
              id="email"
              type="email"
              autoComplete="off"
              aria-invalid={!!e.email}
              {...register('email')}
            />
          </Field>
          <Field
            label="Mobile"
            htmlFor="phone"
            error={e.phone?.message}
            hint="Indian number, e.g. +91 98xxxxxxxx"
          >
            <Input id="phone" type="tel" aria-invalid={!!e.phone} {...register('phone')} />
          </Field>
          <Field label="Alternate phone" htmlFor="alternatePhone" error={e.alternatePhone?.message}>
            <Input
              id="alternatePhone"
              type="tel"
              aria-invalid={!!e.alternatePhone}
              {...register('alternatePhone')}
            />
          </Field>
          <Field
            label={corporate ? 'Industry' : 'Occupation'}
            htmlFor="occupation"
            error={e.occupation?.message}
          >
            <Input id="occupation" {...register('occupation')} />
          </Field>
          <Field label="Address" htmlFor="address" error={e.address?.message} className="sm:col-span-2">
            <Textarea id="address" rows={2} {...register('address')} />
          </Field>
          <Field label="City" htmlFor="city" error={e.city?.message}>
            <Input id="city" {...register('city')} />
          </Field>
          <div className="grid grid-cols-[1fr_7rem] gap-3">
            <Field label="State / UT" htmlFor="state" error={e.state?.message}>
              <Select id="state" {...register('state')}>
                <option value="">—</option>
                {INDIAN_STATES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="PIN code" htmlFor="pincode" error={e.pincode?.message}>
              <Input
                id="pincode"
                inputMode="numeric"
                maxLength={6}
                aria-invalid={!!e.pincode}
                {...register('pincode')}
              />
            </Field>
          </div>
          <Field
            label="PAN"
            htmlFor="pan"
            error={e.pan?.message}
            hint={
              client?.panMasked
                ? `Stored as ${client.panMasked}. Leave blank to keep it.`
                : 'Always shown masked; revealing it is permission-gated and audited.'
            }
          >
            <Input
              id="pan"
              autoComplete="off"
              maxLength={10}
              className="uppercase"
              aria-invalid={!!e.pan}
              {...register('pan')}
            />
          </Field>
          <Field label="GSTIN" htmlFor="gstin" error={e.gstin?.message}>
            <Input
              id="gstin"
              maxLength={15}
              className="uppercase"
              aria-invalid={!!e.gstin}
              {...register('gstin')}
            />
          </Field>
          <Field label="Internal notes" htmlFor="notes" error={e.notes?.message} className="sm:col-span-2">
            <Textarea id="notes" rows={3} {...register('notes')} />
          </Field>
          <label className="flex items-start gap-2 text-sm sm:col-span-2">
            <Checkbox
              {...register('consentRecorded')}
              disabled={!!client?.consentRecordedAt}
              className="mt-0.5"
            />
            <span>
              Client consent to process personal data has been recorded (DPDP Act, 2023)
              {client?.consentRecordedAt ? (
                <span className="block text-xs text-muted-foreground">
                  Recorded {formatDateTime(client.consentRecordedAt)}
                </span>
              ) : null}
            </span>
          </label>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="client-form" loading={save.isPending}>
            {client ? 'Save changes' : 'Create client'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================ Detail

export function ClientDetailPage() {
  const { id } = useParams<{ id: string }>();
  const q = useClient(id);
  if (q.isPending) return <LoadingRows rows={8} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  return <ClientDetailView client={q.data} />;
}

function ClientDetailView({ client }: { client: ClientDetail }) {
  const qc = useQueryClient();
  const { can } = useAuth();
  const [editing, setEditing] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [pan, setPan] = useState<string | null>(null);
  const refresh = () => void qc.invalidateQueries({ queryKey: clientKeys.all });

  const archive = useMutation({
    mutationFn: () => api.post<Client>(`/clients/${client.id}/${client.archivedAt ? 'restore' : 'archive'}`),
    onSuccess: () => {
      toast.success(client.archivedAt ? 'Client restored' : 'Client archived');
      setConfirmArchive(false);
      refresh();
    },
    onError: (err) => {
      setConfirmArchive(false);
      toast.error(errorMessage(err));
    },
  });

  const reveal = useMutation({
    mutationFn: () => api.post<{ id: string; pan: string | null }>(`/clients/${client.id}/pii-reveal`),
    onSuccess: (r) => {
      setPan(r.pan);
      // Re-mask automatically: the reveal is audited and should be short-lived on screen.
      setTimeout(() => setPan(null), 30_000);
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <>
      <nav className="mb-2 text-sm text-muted-foreground">
        <Link to="/clients" className="hover:underline">
          Clients
        </Link>{' '}
        / <span className="text-foreground">{client.name}</span>
      </nav>
      <PageHeader
        title={client.name}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            <Badge tone="outline">{CLIENT_TYPE_LABELS[client.clientType]}</Badge>
            {client.archivedAt ? (
              <Badge tone="neutral">Archived {formatDate(client.archivedAt)}</Badge>
            ) : (
              <Badge tone={client.status === 'ACTIVE' ? 'success' : 'neutral'}>
                {client.status === 'ACTIVE' ? 'Active' : 'Inactive'}
              </Badge>
            )}
            <span>Client since {formatDate(client.createdAt)}</span>
          </span>
        }
        actions={
          <>
            {can('cases:write') && !client.archivedAt ? (
              <Button asChild variant="outline">
                <Link to={`/cases?new=1&clientId=${client.id}`}>
                  <Plus /> New matter
                </Link>
              </Button>
            ) : null}
            <Can permission="clients:archive">
              <Button variant="outline" onClick={() => setConfirmArchive(true)}>
                {client.archivedAt ? <ArchiveRestore /> : <Archive />}
                {client.archivedAt ? 'Restore' : 'Archive'}
              </Button>
            </Can>
            <Can permission="clients:write">
              <Button
                onClick={() => setEditing(true)}
                disabled={!!client.archivedAt}
                title={client.archivedAt ? 'Restore the client to edit it' : undefined}
              >
                <Pencil /> Edit
              </Button>
            </Can>
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle>Profile</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-3">
              <Detail label="Email">
                {client.email ? (
                  <a href={`mailto:${client.email}`} className="text-primary hover:underline">
                    {client.email}
                  </a>
                ) : null}
              </Detail>
              <Detail label="Phone">
                {[client.phone, client.alternatePhone].filter(Boolean).join(' · ') || null}
              </Detail>
              <Detail label="Address">
                {[client.address, client.city, client.state, client.pincode].filter(Boolean).join(', ') ||
                  null}
              </Detail>
              <Detail label={client.clientType === 'CORPORATE' ? 'Industry' : 'Occupation'}>
                {client.occupation}
              </Detail>
              <Detail label="PAN">
                {client.panMasked ? (
                  <span className="inline-flex items-center gap-2 font-mono">
                    {pan ?? client.panMasked}
                    {can('clients:pii_reveal') ? (
                      pan ? (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label="Hide PAN"
                          onClick={() => setPan(null)}
                        >
                          <EyeOff />
                        </Button>
                      ) : (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label="Reveal PAN (audited)"
                          title="Reveal (recorded in the audit log)"
                          loading={reveal.isPending}
                          onClick={() => reveal.mutate()}
                        >
                          <Eye />
                        </Button>
                      )
                    ) : null}
                  </span>
                ) : null}
              </Detail>
              <Detail label="GSTIN">
                {client.gstin ? <span className="font-mono">{client.gstin}</span> : null}
              </Detail>
              <Detail label="Data-processing consent">
                {client.consentRecordedAt ? (
                  `Recorded ${formatDate(client.consentRecordedAt)}`
                ) : (
                  <span className="font-medium text-warning">Not recorded</span>
                )}
              </Detail>
              <Detail label="Internal notes">
                {client.notes ? <span className="whitespace-pre-wrap">{client.notes}</span> : null}
              </Detail>
              <Detail label="Added by">{client.createdBy?.fullName}</Detail>
            </dl>
          </CardContent>
        </Card>

        <div className="grid content-start gap-4 lg:col-span-2">
          <ClientMatters clientId={client.id} />
          {can('billing:read') ? <ClientStatementCard clientId={client.id} clientName={client.name} archived={!!client.archivedAt} /> : null}
          <ContactsCard client={client} />
        </div>
      </div>

      <ClientFormDialog open={editing} onOpenChange={setEditing} client={client} />
      <ConfirmDialog
        open={confirmArchive}
        onOpenChange={setConfirmArchive}
        title={client.archivedAt ? 'Restore client?' : 'Archive client?'}
        description={
          client.archivedAt
            ? 'The client becomes available for new matters again.'
            : 'Archived clients are hidden from lists and cannot get new matters. A client with open matters cannot be archived.'
        }
        confirmLabel={client.archivedAt ? 'Restore' : 'Archive'}
        loading={archive.isPending}
        onConfirm={() => archive.mutate()}
      />
    </>
  );
}

function ClientMatters({ clientId }: { clientId: string }) {
  const { can } = useAuth();
  const q = useCases({ clientId, limit: 50, sortBy: 'updatedAt' }, can('cases:read'));
  if (!can('cases:read')) return null;
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>Matters</CardTitle>
        <span className="text-xs text-muted-foreground">Only matters you can access are listed</span>
      </CardHeader>
      {q.isPending ? (
        <LoadingRows rows={3} />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : q.data.data.length === 0 ? (
        <EmptyState title="No matters for this client" className="py-8" />
      ) : (
        <Table>
          <THead>
            <TR>
              <TH>Matter</TH>
              <TH className="hidden sm:table-cell">Next hearing</TH>
              <TH>Status</TH>
            </TR>
          </THead>
          <TBody>
            {q.data.data.map((c) => (
              <TR key={c.id}>
                <TD>
                  <Link to={`/cases/${c.id}`} className="font-medium hover:underline">
                    {c.caseRef}
                  </Link>
                  <div className="max-w-xs truncate text-xs text-muted-foreground">{c.title}</div>
                </TD>
                <TD className="hidden sm:table-cell">
                  <NextHearing date={c.nextHearingDate} />
                </TD>
                <TD>
                  <CaseStatusBadge status={c.status} archived={!!c.archivedAt} />
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
    </Card>
  );
}

const contactSchema = z.object({
  name: z.string().trim().min(2, 'Must be at least 2 characters').max(160),
  designation: z.string().trim().max(120),
  email: z.union([z.literal(''), z.email('Must be a valid email')]),
  phone: z.string().trim().max(20),
  isPrimary: z.boolean(),
});
type ContactForm = z.infer<typeof contactSchema>;

function ContactsCard({ client }: { client: ClientDetail }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<ClientContact | 'new' | null>(null);
  const [removing, setRemoving] = useState<ClientContact | null>(null);
  const writable = !client.archivedAt;

  const remove = useMutation({
    mutationFn: (c: ClientContact) => api.delete(`/clients/${client.id}/contacts/${c.id}`),
    onSuccess: () => {
      toast.success('Contact removed');
      setRemoving(null);
      void qc.invalidateQueries({ queryKey: clientKeys.detail(client.id) });
    },
  });

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>Contact persons</CardTitle>
        <Can permission="clients:write">
          <Button size="sm" variant="outline" onClick={() => setEditing('new')} disabled={!writable}>
            <Plus /> Add contact
          </Button>
        </Can>
      </CardHeader>
      {client.contacts.length === 0 ? (
        <EmptyState
          title="No contact persons"
          description="Add the people you deal with at this client (e.g. company secretary, family member)."
          className="py-8"
        />
      ) : (
        <ul className="divide-y border-t">
          {client.contacts.map((c) => (
            <li key={c.id} className="flex items-center gap-3 px-5 py-3">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-sm font-medium">
                  {c.name}
                  {c.isPrimary ? (
                    <Badge tone="gold">
                      <Star className="size-3" aria-hidden /> Primary
                    </Badge>
                  ) : null}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {[c.designation, c.email, c.phone].filter(Boolean).join(' · ') || '—'}
                </p>
              </div>
              <Can permission="clients:write">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Edit ${c.name}`}
                  onClick={() => setEditing(c)}
                  disabled={!writable}
                >
                  <Pencil />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Remove ${c.name}`}
                  onClick={() => setRemoving(c)}
                  disabled={!writable}
                >
                  <Trash2 />
                </Button>
              </Can>
            </li>
          ))}
        </ul>
      )}
      <ContactDialog
        clientId={client.id}
        contact={editing === 'new' ? undefined : (editing ?? undefined)}
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
      />
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title="Remove contact?"
        description={removing ? `${removing.name} will be removed from this client.` : undefined}
        confirmLabel="Remove"
        destructive
        loading={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing)}
      />
    </Card>
  );
}

function ContactDialog({
  clientId,
  contact,
  open,
  onOpenChange,
}: {
  clientId: string;
  contact?: ClientContact;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const qc = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<ContactForm>({
    resolver: zodResolver(contactSchema),
    values: {
      name: contact?.name ?? '',
      designation: contact?.designation ?? '',
      email: contact?.email ?? '',
      phone: contact?.phone ?? '',
      isPrimary: contact?.isPrimary ?? false,
    },
  });
  const e = form.formState.errors;
  const save = useMutation({
    mutationFn: (v: ContactForm) =>
      contact
        ? api.patch(`/clients/${clientId}/contacts/${contact.id}`, v)
        : api.post(`/clients/${clientId}/contacts`, v),
    onSuccess: () => {
      toast.success(contact ? 'Contact updated' : 'Contact added');
      void qc.invalidateQueries({ queryKey: clientKeys.detail(clientId) });
      onOpenChange(false);
    },
    onError: (err) => setFormError(applyServerErrors(err, form.setError, Object.keys(contactSchema.shape))),
  });
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) setFormError(null);
        onOpenChange(o);
      }}
    >
      <DialogContent title={contact ? 'Edit contact' : 'Add contact person'}>
        <form
          id="contact-form"
          noValidate
          className="grid gap-4"
          onSubmit={form.handleSubmit((v) => save.mutate(v))}
        >
          <FormAlert message={formError} />
          <Field label="Name" htmlFor="c-name" required error={e.name?.message}>
            <Input id="c-name" autoFocus aria-invalid={!!e.name} {...form.register('name')} />
          </Field>
          <Field label="Designation / relation" htmlFor="c-designation" error={e.designation?.message}>
            <Input id="c-designation" {...form.register('designation')} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Email" htmlFor="c-email" error={e.email?.message}>
              <Input id="c-email" type="email" aria-invalid={!!e.email} {...form.register('email')} />
            </Field>
            <Field label="Phone" htmlFor="c-phone" error={e.phone?.message}>
              <Input id="c-phone" type="tel" aria-invalid={!!e.phone} {...form.register('phone')} />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox {...form.register('isPrimary')} /> Primary contact
          </label>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="contact-form" loading={save.isPending}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
