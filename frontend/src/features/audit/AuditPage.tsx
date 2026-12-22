import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, ScrollText } from 'lucide-react';
import { Fragment, useState } from 'react';
import { EmptyState, ErrorState, LoadingRows, PageHeader, Pagination, SearchInput } from '@/components/common';
import { EntityPicker } from '@/components/EntityPicker';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/form-controls';
import { Card, Table, TBody, TD, TH, THead, TR } from '@/components/ui/surfaces';
import { api } from '@/lib/api';
import { useUrlFilters } from '@/lib/url-state';
import { cn, formatDateTime, fromDateInput } from '@/lib/utils';
import { useMemberPickerOptions } from '@/features/settings/api';

/** Mirrors backend audit.types.ts AuditLogDto. */
interface AuditLog {
  id: string;
  action: string;
  resourceType: string;
  resourceId: string | null;
  actor: { id: string; fullName: string; email: string } | null;
  beforeJson: unknown;
  afterJson: unknown;
  metadataJson: unknown;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const nextDay = (d: string) => {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + 1);
  return x.toISOString().slice(0, 10);
};

/** Tone the action by its verb so destructive or failed events stand out in a long log. */
function actionTone(action: string): string {
  if (/fail|denied|lock|revoke|delete|remove|suspend|cancel/i.test(action)) return 'text-destructive';
  if (/reveal|download|export|role|permission/i.test(action)) return 'text-[color-mix(in_oklch,var(--warning),black_35%)] dark:text-warning';
  return '';
}

export function AuditPage() {
  const { values, page, set } = useUrlFilters(['action', 'resourceType', 'actor', 'actorName', 'from', 'to'] as const);
  const [open, setOpen] = useState<string | null>(null);
  const types = useQuery({ queryKey: ['audit', 'types'], queryFn: ({ signal }) => api.get<string[]>('/audit-logs/resource-types', undefined, signal), staleTime: 5 * 60_000 });
  const from = DAY_RE.test(values.from) ? values.from : '';
  const to = DAY_RE.test(values.to) ? values.to : '';
  const params = {
    page,
    limit: 50,
    action: values.action || undefined,
    resourceType: values.resourceType || undefined,
    actorUserId: values.actor || undefined,
    from: from ? fromDateInput(from)! : undefined,
    to: to ? fromDateInput(nextDay(to))! : undefined,
  };
  const q = useQuery({
    queryKey: ['audit', 'list', params],
    queryFn: ({ signal }) => api.list<AuditLog>('/audit-logs', params, signal),
    placeholderData: keepPreviousData,
  });
  const filtered = !!(values.action || values.resourceType || values.actor || from || to);

  return (
    <>
      <PageHeader
        title="Audit log"
        description="Append-only record of sign-ins, changes, downloads and permission use in this firm. Entries cannot be edited or deleted. Sensitive identifiers are masked."
      />
      <Card>
        <div className="grid gap-3 border-b p-3 sm:grid-cols-2 xl:grid-cols-[1fr_12rem_14rem_10rem_10rem_auto] xl:items-end">
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Action</span>
            <SearchInput value={values.action} onChange={(v) => set({ action: v })} placeholder="e.g. case.update, auth.login" />
          </div>
          <Field label="Record type" htmlFor="audit-type">
            <Select id="audit-type" value={values.resourceType} onChange={(e) => set({ resourceType: e.target.value })}>
              <option value="">All types</option>
              {types.data?.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Member" htmlFor="audit-actor">
            <EntityPicker id="audit-actor" useOptions={useMemberPickerOptions} value={values.actor} selectedLabel={values.actorName || undefined} onChange={(o) => set({ actor: o?.id ?? null, actorName: o?.label ?? null })} placeholder="Anyone" />
          </Field>
          <Field label="From" htmlFor="audit-from">
            <Input id="audit-from" type="date" value={from} max={to || undefined} onChange={(e) => set({ from: e.target.value })} />
          </Field>
          <Field label="To" htmlFor="audit-to">
            <Input id="audit-to" type="date" value={to} min={from || undefined} onChange={(e) => set({ to: e.target.value })} />
          </Field>
          <Button variant="ghost" disabled={!filtered} onClick={() => set({ action: null, resourceType: null, actor: null, actorName: null, from: null, to: null })}>
            Clear
          </Button>
        </div>
        {q.isPending ? (
          <LoadingRows rows={10} />
        ) : q.isError ? (
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        ) : q.data.data.length === 0 ? (
          <EmptyState icon={<ScrollText />} title={filtered ? 'No entries match these filters' : 'No audit entries yet'} />
        ) : (
          <>
            <Table>
              <THead>
                <TR>
                  <TH className="w-8">
                    <span className="sr-only">Expand</span>
                  </TH>
                  <TH>When (IST)</TH>
                  <TH>Action</TH>
                  <TH className="hidden md:table-cell">Record</TH>
                  <TH>Member</TH>
                  <TH className="hidden lg:table-cell">IP address</TH>
                </TR>
              </THead>
              <TBody>
                {q.data.data.map((a) => {
                  const isOpen = open === a.id;
                  return (
                    <Fragment key={a.id}>
                      <TR className="cursor-pointer" onClick={() => setOpen(isOpen ? null : a.id)}>
                        <TD>
                          <button type="button" aria-expanded={isOpen} aria-label={isOpen ? 'Hide details' : 'Show details'} className="text-muted-foreground" onClick={(e) => (e.stopPropagation(), setOpen(isOpen ? null : a.id))}>
                            {isOpen ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                          </button>
                        </TD>
                        <TD className="whitespace-nowrap text-sm tabular-nums">{formatDateTime(a.createdAt)}</TD>
                        <TD className={cn('font-mono text-xs', actionTone(a.action))}>{a.action}</TD>
                        <TD className="hidden md:table-cell text-sm">
                          {a.resourceType}
                          {a.resourceId ? <span className="ml-1 font-mono text-xs text-muted-foreground">…{a.resourceId.slice(-8)}</span> : null}
                        </TD>
                        <TD className="text-sm">{a.actor?.fullName ?? <span className="text-muted-foreground">System / anonymous</span>}</TD>
                        <TD className="hidden lg:table-cell font-mono text-xs">{a.ipAddress ?? '—'}</TD>
                      </TR>
                      {isOpen ? (
                        <tr className="border-b bg-muted/30">
                          <td colSpan={6} className="px-4 py-3">
                            <div className="grid gap-3 lg:grid-cols-3">
                              <JsonBlock label="Before" value={a.beforeJson} />
                              <JsonBlock label="After" value={a.afterJson} />
                              <JsonBlock label="Context" value={a.metadataJson} />
                            </div>
                            <p className="mt-2 text-xs text-muted-foreground">
                              {a.actor ? `${a.actor.email} · ` : ''}
                              {a.requestId ? `request ${a.requestId} · ` : ''}
                              {a.resourceId ? `record ${a.resourceId}` : ''}
                            </p>
                            {a.userAgent ? <p className="mt-1 truncate text-xs text-muted-foreground">{a.userAgent}</p> : null}
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
              </TBody>
            </Table>
            <Pagination meta={q.data.meta} onPage={(p) => set({ page: p })} />
          </>
        )}
      </Card>
    </>
  );
}

function JsonBlock({ label, value }: { label: string; value: unknown }) {
  return (
    <div className="min-w-0">
      <p className="mb-1 text-xs font-medium text-muted-foreground">{label}</p>
      {value === null || value === undefined ? (
        <p className="text-xs text-muted-foreground">—</p>
      ) : (
        <pre className="max-h-64 overflow-auto rounded-md border bg-background p-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-all">{JSON.stringify(value, null, 2)}</pre>
      )}
    </div>
  );
}
