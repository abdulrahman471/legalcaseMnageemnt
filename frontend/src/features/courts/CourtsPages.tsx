import { useMutation, useQueryClient } from '@tanstack/react-query';
import { INDIAN_STATES } from '@lexflow/shared';
import { ArrowLeft, Building2, DoorOpen, Landmark, Lock, MapPin, Pencil, Plus } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { Can, Detail, EmptyState, ErrorState, FormAlert, LoadingRows, PageHeader, Pagination, SearchInput } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/form-controls';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/overlays';
import { Badge, Card, CardContent, CardHeader, CardTitle, Table, TBody, TD, TH, THead, TR } from '@/components/ui/surfaces';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useUrlFilters } from '@/lib/url-state';
import { useCourt, useCourts, useCourtTypes, type Court, type CourtDetail, type CourtLocation } from './api';

function useInvalidateCourts() {
  const qc = useQueryClient();
  return () => void qc.invalidateQueries({ queryKey: ['courts'] });
}

const apiError = (err: unknown) =>
  err instanceof ApiError && Array.isArray(err.details) && err.details.length
    ? (err.details as { message?: string }[])
        .map((d) => d.message)
        .filter(Boolean)
        .join(' ') || err.message
    : errorMessage(err);

// ============================================================================ Directory

export function CourtsPage() {
  const navigate = useNavigate();
  const types = useCourtTypes();
  const { values, page, set } = useUrlFilters(['search', 'type', 'state', 'add'] as const);
  const q = useCourts({ page, limit: 50, search: values.search || undefined, courtTypeCode: values.type || undefined, state: values.state || undefined });

  return (
    <>
      <PageHeader
        title="Courts"
        description="The court directory your matters and hearings refer to: courts, benches and court halls. Entries are maintained by hand — LEXFLOW does not sync with eCourts."
        actions={
          <Can permission="courts:manage">
            <Button onClick={() => set({ add: '1' })}>
              <Plus /> Add court
            </Button>
          </Can>
        }
      />
      <Card>
        <div className="flex flex-col gap-3 border-b p-3 lg:flex-row lg:items-center">
          <SearchInput value={values.search} onChange={(v) => set({ search: v })} placeholder="Court name or city" className="lg:max-w-sm lg:flex-1" />
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <Select aria-label="Court type" value={values.type} onChange={(e) => set({ type: e.target.value })} className="sm:w-48">
              <option value="">All court types</option>
              {types.data?.map((t) => (
                <option key={t.id} value={t.code}>
                  {t.name}
                </option>
              ))}
            </Select>
            <Select aria-label="State" value={values.state} onChange={(e) => set({ state: e.target.value })} className="sm:w-48">
              <option value="">All states / UTs</option>
              {INDIAN_STATES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
          </div>
        </div>
        {q.isPending ? (
          <LoadingRows rows={8} />
        ) : q.isError ? (
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        ) : q.data.data.length === 0 ? (
          <EmptyState icon={<Landmark />} title="No courts found" description="Add the court yourself if it is not in the directory." />
        ) : (
          <>
            <Table>
              <THead>
                <TR>
                  <TH>Court</TH>
                  <TH className="hidden md:table-cell">Type</TH>
                  <TH className="hidden sm:table-cell">Location</TH>
                  <TH className="hidden lg:table-cell">Benches</TH>
                  <TH>Source</TH>
                </TR>
              </THead>
              <TBody>
                {q.data.data.map((c) => (
                  <TR key={c.id} className="cursor-pointer" onClick={() => navigate(`/courts/${c.id}`)}>
                    <TD className="max-w-[22rem]">
                      <Link to={`/courts/${c.id}`} onClick={(e) => e.stopPropagation()} className="font-medium hover:underline">
                        {c.name}
                      </Link>
                      {c.shortName ? <div className="text-xs text-muted-foreground">{c.shortName}</div> : null}
                    </TD>
                    <TD className="hidden md:table-cell text-sm">{c.courtType.name}</TD>
                    <TD className="hidden sm:table-cell text-sm">{[c.city, c.district, c.state].filter(Boolean).join(', ') || '—'}</TD>
                    <TD className="hidden lg:table-cell text-sm tabular-nums">{c.locationCount}</TD>
                    <TD>
                      <SourceBadge court={c} />
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <Pagination meta={q.data.meta} onPage={(p) => set({ page: p })} />
          </>
        )}
      </Card>
      <CourtDialog open={values.add === '1'} onOpenChange={(o) => !o && set({ add: null })} onSaved={(c) => navigate(`/courts/${c.id}`)} />
    </>
  );
}

function SourceBadge({ court }: { court: Pick<Court, 'isOwn' | 'isGlobal'> }) {
  return court.isOwn ? <Badge tone="primary">Added by your firm</Badge> : <Badge>Shared directory</Badge>;
}

// ============================================================================ Court form

type CourtDialogProps = { open: boolean; onOpenChange: (o: boolean) => void; court?: CourtDetail; onSaved?: (c: Court) => void };

/** Remounted on every open so the form always starts from the current record. */
function CourtDialog(props: CourtDialogProps) {
  return <CourtDialogInner key={props.open ? `open-${props.court?.id ?? 'new'}` : 'closed'} {...props} />;
}

const BLANK_COURT = { courtTypeId: '', name: '', shortName: '', state: '', district: '', city: '', jurisdiction: '' };

function CourtDialogInner({ open, onOpenChange, court, onSaved }: CourtDialogProps) {
  const types = useCourtTypes();
  const invalidate = useInvalidateCourts();
  const [v, setV] = useState(() =>
    court
      ? { courtTypeId: court.courtType.id, name: court.name, shortName: court.shortName ?? '', state: court.state ?? '', district: court.district ?? '', city: court.city ?? '', jurisdiction: court.jurisdiction ?? '' }
      : BLANK_COURT,
  );
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () => {
      const body = {
        courtTypeId: v.courtTypeId,
        name: v.name.trim(),
        shortName: v.shortName.trim() || null,
        state: v.state || null,
        district: v.district.trim() || null,
        city: v.city.trim() || null,
        jurisdiction: v.jurisdiction.trim() || null,
      };
      return court ? api.patch<Court>(`/courts/${court.id}`, body) : api.post<Court>('/courts', body);
    },
    onSuccess: (c) => {
      invalidate();
      toast.success(court ? 'Court updated' : 'Court added to your directory');
      onOpenChange(false);
      onSaved?.(c);
    },
    onError: (err) => setError(apiError(err)),
  });

  const field = (k: keyof typeof BLANK_COURT) => ({ value: v[k], onChange: (e: { target: { value: string } }) => setV((s) => ({ ...s, [k]: e.target.value })) });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={court ? 'Edit court' : 'Add a court'} description="Visible only to your firm. Enter details exactly as they appear on court records." wide>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!v.courtTypeId) return setError('Choose the type of court');
            if (v.name.trim().length < 3) return setError('Give the full name of the court');
            save.mutate();
          }}
        >
          <FormAlert message={error} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Type of court" htmlFor="court-type">
              <Select id="court-type" {...field('courtTypeId')}>
                <option value="">Choose…</option>
                {types.data?.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Short name" htmlFor="court-short" hint="Shown in lists, e.g. Saket DC">
              <Input id="court-short" maxLength={40} {...field('shortName')} />
            </Field>
            <Field label="Full name" htmlFor="court-name" className="sm:col-span-2">
              <Input id="court-name" maxLength={200} placeholder="District & Sessions Court, Saket" {...field('name')} />
            </Field>
            <Field label="State / UT" htmlFor="court-state">
              <Select id="court-state" {...field('state')}>
                <option value="">—</option>
                {INDIAN_STATES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="District" htmlFor="court-district">
              <Input id="court-district" maxLength={80} {...field('district')} />
            </Field>
            <Field label="City" htmlFor="court-city">
              <Input id="court-city" maxLength={80} {...field('city')} />
            </Field>
            <Field label="Jurisdiction" htmlFor="court-jurisdiction" hint="Optional note, e.g. pecuniary or territorial limits">
              <Input id="court-jurisdiction" maxLength={200} {...field('jurisdiction')} />
            </Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending}>
              {court ? 'Save' : 'Add court'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================ Court detail

export function CourtDetailPage() {
  const { id } = useParams();
  const q = useCourt(id);
  if (q.isPending) return <LoadingRows rows={8} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  return <CourtView c={q.data} />;
}

function CourtView({ c }: { c: CourtDetail }) {
  const { can } = useAuth();
  const manage = can('courts:manage');
  const [dialog, setDialog] = useState<{ kind: 'edit' } | { kind: 'location' } | { kind: 'room'; location: CourtLocation } | null>(null);

  return (
    <>
      <div className="mb-2">
        <Link to="/courts" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" /> Courts
        </Link>
      </div>
      <PageHeader
        title={c.name}
        description={c.courtType.name}
        actions={
          manage ? (
            <>
              {c.isOwn ? (
                <Button variant="outline" onClick={() => setDialog({ kind: 'edit' })}>
                  <Pencil /> Edit
                </Button>
              ) : (
                <span className="inline-flex items-center gap-1 self-center text-xs text-muted-foreground">
                  <Lock className="size-3.5" /> Shared directory entries are read-only
                </span>
              )}
              <Button onClick={() => setDialog({ kind: 'location' })}>
                <Plus /> Add bench / complex
              </Button>
            </>
          ) : null
        }
      >
        <div className="mt-2">
          <SourceBadge court={c} />
        </div>
      </PageHeader>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Details</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            <Detail label="Short name">{c.shortName ?? '—'}</Detail>
            <Detail label="Location">{[c.city, c.district, c.state].filter(Boolean).join(', ') || '—'}</Detail>
            <Detail label="Jurisdiction">{c.jurisdiction ?? '—'}</Detail>
            <p className="text-xs text-muted-foreground">Verify cause lists and case status on the official eCourts or High Court portal; LEXFLOW does not fetch court data.</p>
          </CardContent>
        </Card>

        <div className="flex flex-col gap-4 lg:col-span-2">
          {c.locations.length === 0 ? (
            <Card>
              <EmptyState icon={<Building2 />} title="No benches or court complexes yet" description="Add the bench or complex so hearings can record the exact court hall." />
            </Card>
          ) : (
            c.locations.map((l) => (
              <Card key={l.id}>
                <CardHeader className="flex-row items-start justify-between gap-2">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <MapPin className="size-4" /> {l.benchName}
                    </CardTitle>
                    <p className="mt-1 text-xs text-muted-foreground">{[l.complexName, l.city, l.address].filter(Boolean).join(' · ')}</p>
                  </div>
                  {manage ? (
                    <Button size="sm" variant="outline" onClick={() => setDialog({ kind: 'room', location: l })}>
                      <DoorOpen /> Add court hall
                    </Button>
                  ) : null}
                </CardHeader>
                <CardContent className="px-0">
                  {l.courtrooms.length === 0 ? (
                    <p className="px-5 text-sm text-muted-foreground">No court halls recorded.</p>
                  ) : (
                    <Table>
                      <THead>
                        <TR>
                          <TH>Court hall</TH>
                          <TH className="hidden sm:table-cell">Floor</TH>
                          <TH>Presiding</TH>
                          <TH className="hidden md:table-cell">Notes</TH>
                        </TR>
                      </THead>
                      <TBody>
                        {l.courtrooms.map((r) => (
                          <TR key={r.id}>
                            <TD className="font-medium">{r.roomNumber}</TD>
                            <TD className="hidden sm:table-cell text-sm">{r.floor ?? '—'}</TD>
                            <TD className="text-sm">{r.presidingJudge ?? '—'}</TD>
                            <TD className="hidden md:table-cell text-sm text-muted-foreground">{r.notes ?? ''}</TD>
                          </TR>
                        ))}
                      </TBody>
                    </Table>
                  )}
                </CardContent>
              </Card>
            ))
          )}
        </div>
      </div>

      {manage && c.isOwn ? <CourtDialog open={dialog?.kind === 'edit'} onOpenChange={(o) => !o && setDialog(null)} court={c} /> : null}
      {manage ? (
        <>
          <SimpleCreateDialog
            open={dialog?.kind === 'location'}
            onOpenChange={(o) => !o && setDialog(null)}
            title={`Add a bench or court complex to ${c.shortName ?? c.name}`}
            path={`/courts/${c.id}/locations`}
            success="Bench added"
            fields={[
              { key: 'benchName', label: 'Bench / complex name', required: 2, placeholder: 'Principal Bench' },
              { key: 'city', label: 'City', required: 2 },
              { key: 'complexName', label: 'Court complex', placeholder: 'Saket Court Complex' },
              { key: 'address', label: 'Address' },
            ]}
          />
          <SimpleCreateDialog
            open={dialog?.kind === 'room'}
            onOpenChange={(o) => !o && setDialog(null)}
            title={dialog?.kind === 'room' ? `Add a court hall to ${dialog.location.benchName}` : 'Add a court hall'}
            path={dialog?.kind === 'room' ? `/courts/locations/${dialog.location.id}/courtrooms` : ''}
            success="Court hall added"
            fields={[
              { key: 'roomNumber', label: 'Court hall / room no.', required: 1, placeholder: '12' },
              { key: 'floor', label: 'Floor' },
              { key: 'presidingJudge', label: 'Presiding officer', hint: 'Only as published in the cause list' },
              { key: 'notes', label: 'Notes' },
            ]}
          />
        </>
      ) : null}
    </>
  );
}

/** Remounted on each open so the form always starts fresh. */
function SimpleCreateDialog(props: Parameters<typeof SimpleCreateDialogInner>[0]) {
  return <SimpleCreateDialogInner key={props.open ? 'open' : 'closed'} {...props} />;
}

function SimpleCreateDialogInner({
  open,
  onOpenChange,
  title,
  path,
  success,
  fields,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  path: string;
  success: string;
  fields: { key: string; label: string; required?: number; placeholder?: string; hint?: ReactNode }[];
}) {
  const invalidate = useInvalidateCourts();
  const [v, setV] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () => api.post(path, Object.fromEntries(fields.map((f) => [f.key, v[f.key]?.trim() || (f.required ? '' : null)]))),
    onSuccess: () => {
      invalidate();
      toast.success(success);
      onOpenChange(false);
    },
    onError: (err) => setError(apiError(err)),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const missing = fields.find((f) => f.required && (v[f.key]?.trim().length ?? 0) < f.required);
    if (missing) return setError(`${missing.label} is required`);
    save.mutate();
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={title}>
        <form className="flex flex-col gap-4" onSubmit={submit}>
          <FormAlert message={error} />
          {fields.map((f) => (
            <Field key={f.key} label={f.required ? f.label : `${f.label} (optional)`} htmlFor={`f-${f.key}`} hint={f.hint}>
              <Input id={`f-${f.key}`} value={v[f.key] ?? ''} placeholder={f.placeholder} maxLength={400} onChange={(e) => setV((s) => ({ ...s, [f.key]: e.target.value }))} />
            </Field>
          ))}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending}>
              Add
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
