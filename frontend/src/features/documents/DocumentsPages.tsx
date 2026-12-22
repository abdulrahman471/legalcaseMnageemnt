import { useMutation } from '@tanstack/react-query';
import { DOCUMENT_CATEGORY_LABELS, DOCUMENT_VISIBILITY_LABELS, type DocumentCategory, type DocumentVisibility } from '@lexflow/shared';
import { ArrowLeft, Download, FilePlus2, FileText, FileUp, Fingerprint, History, Pencil, RotateCcw, ShieldCheck, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { Can, ConfirmDialog, Detail, EmptyState, ErrorState, FormAlert, LoadingRows, PageHeader, Pagination, SearchInput } from '@/components/common';
import { EnumOptions, VisibilityBadge } from '@/components/domain';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/form-controls';
import { Dialog, DialogContent, DialogFooter, Tabs, TabsList, TabsTrigger } from '@/components/ui/overlays';
import { Badge, Card, CardContent, CardHeader, CardTitle, Table, TBody, TD, TH, THead, TR } from '@/components/ui/surfaces';
import { api, ApiError, downloadFile, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useUrlFilters } from '@/lib/url-state';
import { formatBytes, formatDate, formatDateTime } from '@/lib/utils';
import { OrderDirectionsPanel } from '@/features/orders/OrderDirections';
import { useDeletedDocuments, useDocument, useDocuments, useDocumentVersions, type DeletedDocument, type DocumentDetail, type LegalDocument } from './api';
import { UploadDocumentDialog, UploadVersionDialog, useInvalidateDocuments, VISIBILITY_HINT } from './DocumentDialogs';

const SORTS = {
  newest: { label: 'Newest first', sortBy: 'createdAt', sortOrder: 'desc' },
  oldest: { label: 'Oldest first', sortBy: 'createdAt', sortOrder: 'asc' },
  title: { label: 'Title A–Z', sortBy: 'title', sortOrder: 'asc' },
  category: { label: 'Category', sortBy: 'category', sortOrder: 'asc' },
} as const;

function useDownload() {
  return useMutation({
    mutationFn: (d: Pick<LegalDocument, 'id' | 'title' | 'version'>) => downloadFile(`/documents/${d.id}/download`, d.version?.originalFilename ?? d.title),
    onError: (err) => toast.error(errorMessage(err, 'Download failed')),
  });
}

/** Downloads one specific (possibly superseded) version; access-logged like the main download. */
function useVersionDownload(documentId: string) {
  return useMutation({
    mutationFn: (v: { id: string; originalFilename: string }) => downloadFile(`/documents/${documentId}/versions/${v.id}/download`, v.originalFilename),
    onError: (err) => toast.error(errorMessage(err, 'Download failed')),
  });
}

// ============================================================================ List

export function DocumentsPage() {
  const navigate = useNavigate();
  const { can } = useAuth();
  const { values, page, set } = useUrlFilters(['q', 'category', 'visibility', 'mine', 'sort', 'upload', 'view'] as const);
  const canRestore = can('documents:delete');
  const deletedView = canRestore && values.view === 'deleted';
  const sort = SORTS[values.sort as keyof typeof SORTS] ?? SORTS.newest;
  const q = useDocuments(
    {
      page,
      limit: 25,
      q: values.q || undefined,
      category: (values.category as DocumentCategory) || undefined,
      visibility: (values.visibility as DocumentVisibility) || undefined,
      mine: values.mine === '1' || undefined,
      sortBy: sort.sortBy,
      sortOrder: sort.sortOrder,
    },
    !deletedView,
  );
  const download = useDownload();
  const filtered = !!(values.q || values.category || values.visibility || values.mine);

  return (
    <>
      <PageHeader
        title="Documents"
        description="Pleadings, orders and evidence across your matters. Files are only ever served through an authorised download — never a public link."
        actions={
          <Can permission="documents:write">
            <Button onClick={() => set({ upload: '1' })}>
              <FilePlus2 /> Upload
            </Button>
          </Can>
        }
      />
      {canRestore ? (
        <Tabs className="mb-3" value={deletedView ? 'deleted' : 'all'} onValueChange={(v) => set({ view: v === 'deleted' ? 'deleted' : null, category: null, visibility: null, mine: null, sort: null })}>
          <TabsList>
            <TabsTrigger value="all">All documents</TabsTrigger>
            <TabsTrigger value="deleted">Recently deleted</TabsTrigger>
          </TabsList>
        </Tabs>
      ) : null}
      {deletedView ? (
        <DeletedDocumentsPanel search={values.q} page={page} onSearch={(v) => set({ q: v })} onPage={(p) => set({ page: p })} />
      ) : (
        <Card>
          <div className="flex flex-col gap-3 border-b p-3 lg:flex-row lg:items-center">
            <SearchInput value={values.q} onChange={(v) => set({ q: v })} placeholder="Title or file name" className="lg:max-w-xs lg:flex-1" />
            <div className="grid grid-cols-2 gap-2 sm:flex">
              <Select aria-label="Category" value={values.category} onChange={(e) => set({ category: e.target.value })} className="sm:w-44">
                <EnumOptions labels={DOCUMENT_CATEGORY_LABELS} placeholder="All categories" />
              </Select>
              <Select aria-label="Visibility" value={values.visibility} onChange={(e) => set({ visibility: e.target.value })} className="sm:w-40">
                <EnumOptions labels={DOCUMENT_VISIBILITY_LABELS} placeholder="Any visibility" />
              </Select>
              <Select aria-label="Sort by" value={values.sort || 'newest'} onChange={(e) => set({ sort: e.target.value === 'newest' ? null : e.target.value })} className="sm:w-40">
                {Object.entries(SORTS).map(([k, s]) => (
                  <option key={k} value={k}>
                    Sort: {s.label}
                  </option>
                ))}
              </Select>
            </div>
            <label className="flex items-center gap-2 text-sm whitespace-nowrap lg:ml-auto">
              <Checkbox checked={values.mine === '1'} onChange={(e) => set({ mine: e.target.checked ? '1' : null })} />
              Uploaded by me
            </label>
          </div>
          {q.isPending ? (
            <LoadingRows rows={8} />
          ) : q.isError ? (
            <ErrorState error={q.error} onRetry={() => void q.refetch()} />
          ) : q.data.data.length === 0 ? (
            <EmptyState
              icon={<FileText />}
              title={filtered ? 'No documents match these filters' : 'No documents yet'}
              description={filtered ? 'Try clearing a filter.' : 'Upload a pleading, order or evidence file against a matter or client. Private documents of other members are not listed.'}
            />
          ) : (
            <>
              <Table>
                <THead>
                  <TR>
                    <TH>Document</TH>
                    <TH className="hidden md:table-cell">Linked to</TH>
                    <TH className="hidden lg:table-cell">Category</TH>
                    <TH className="hidden sm:table-cell">Visibility</TH>
                    <TH className="hidden xl:table-cell">Uploaded</TH>
                    <TH className="w-12">
                      <span className="sr-only">Download</span>
                    </TH>
                  </TR>
                </THead>
                <TBody>
                  {q.data.data.map((d) => (
                    <TR key={d.id} className="cursor-pointer" onClick={() => navigate(`/documents/${d.id}`)}>
                      <TD className="max-w-[18rem]">
                        <Link to={`/documents/${d.id}`} onClick={(e) => e.stopPropagation()} className="font-medium hover:underline">
                          {d.title}
                        </Link>
                        <div className="truncate text-xs text-muted-foreground">
                          {d.version ? `${d.version.originalFilename} · ${formatBytes(d.version.sizeBytes)}` : 'No file'}
                          {d.currentVersion > 1 ? ` · v${d.currentVersion}` : ''}
                        </div>
                      </TD>
                      <TD className="hidden md:table-cell text-sm">
                        {d.case ? (
                          <Link to={`/cases/${d.case.id}`} onClick={(e) => e.stopPropagation()} className="hover:underline">
                            {d.case.caseRef}
                          </Link>
                        ) : d.client ? (
                          <Link to={`/clients/${d.client.id}`} onClick={(e) => e.stopPropagation()} className="hover:underline">
                            {d.client.name}
                          </Link>
                        ) : (
                          '—'
                        )}
                      </TD>
                      <TD className="hidden lg:table-cell text-sm">{DOCUMENT_CATEGORY_LABELS[d.category]}</TD>
                      <TD className="hidden sm:table-cell">
                        <VisibilityBadge visibility={d.visibility} />
                      </TD>
                      <TD className="hidden xl:table-cell text-sm">
                        {formatDate(d.createdAt)} · {d.uploadedBy.fullName}
                      </TD>
                      <TD onClick={(e) => e.stopPropagation()}>
                        {d.canDownload ? (
                          <Button variant="ghost" size="icon-sm" aria-label={`Download ${d.title}`} loading={download.isPending && download.variables?.id === d.id} onClick={() => download.mutate(d)}>
                            <Download />
                          </Button>
                        ) : null}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
              <Pagination meta={q.data.meta} onPage={(p) => set({ page: p })} />
            </>
          )}
        </Card>
      )}
      <UploadDocumentDialog open={values.upload === '1'} onOpenChange={(o) => !o && set({ upload: null })} />
    </>
  );
}

// ============================================================================ Recently deleted

function DeletedDocumentsPanel({ search, page, onSearch, onPage }: { search: string; page: number; onSearch: (v: string) => void; onPage: (p: number) => void }) {
  const invalidate = useInvalidateDocuments();
  const q = useDeletedDocuments({ page, limit: 25, q: search || undefined });
  const restore = useMutation({
    mutationFn: (d: Pick<DeletedDocument, 'id' | 'title'>) => api.post<LegalDocument>(`/documents/${d.id}/restore`),
    onSuccess: (d) => {
      invalidate();
      toast.success(`Restored “${d.title}”`);
    },
    onError: (err) => toast.error(errorMessage(err, 'Restore failed')),
  });
  const windowDays = q.data?.meta?.restoreWindowDays;

  return (
    <Card>
      <div className="flex flex-col gap-3 border-b p-3 lg:flex-row lg:items-center">
        <SearchInput value={search} onChange={onSearch} placeholder="Title or file name" className="lg:max-w-xs lg:flex-1" />
        <p className="text-xs text-muted-foreground lg:ml-auto">
          {windowDays ? `Removed documents can be restored for ${windowDays} days. ` : ''}The stored files are always retained for the firm’s records.
        </p>
      </div>
      {q.isPending ? (
        <LoadingRows rows={6} />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : q.data.data.length === 0 ? (
        <EmptyState icon={<Trash2 />} title={search ? 'No deleted documents match' : 'Nothing has been deleted'} description="Documents removed from a matter or client appear here." />
      ) : (
        <>
          <Table>
            <THead>
              <TR>
                <TH>Document</TH>
                <TH className="hidden md:table-cell">Linked to</TH>
                <TH className="hidden sm:table-cell">Removed</TH>
                <TH className="hidden lg:table-cell">Restorable until</TH>
                <TH className="w-28">
                  <span className="sr-only">Restore</span>
                </TH>
              </TR>
            </THead>
            <TBody>
              {q.data.data.map((d) => (
                <TR key={d.id}>
                  <TD className="max-w-[18rem]">
                    <div className="font-medium">{d.title}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {d.version ? `${d.version.originalFilename} · ${formatBytes(d.version.sizeBytes)}` : 'No file'}
                      {d.currentVersion > 1 ? ` · v${d.currentVersion}` : ''}
                    </div>
                  </TD>
                  <TD className="hidden md:table-cell text-sm">{d.case ? d.case.caseRef : d.client ? d.client.name : '—'}</TD>
                  <TD className="hidden sm:table-cell text-sm">
                    {formatDateTime(d.deletedAt)}
                    {d.deletedBy ? ` · ${d.deletedBy.fullName}` : ''}
                  </TD>
                  <TD className="hidden lg:table-cell text-sm">{d.canRestore ? formatDate(d.restorableUntil) : <Badge tone="neutral">Window passed</Badge>}</TD>
                  <TD>
                    {d.canRestore ? (
                      <Button variant="outline" size="sm" loading={restore.isPending && restore.variables?.id === d.id} onClick={() => restore.mutate(d)}>
                        <RotateCcw /> Restore
                      </Button>
                    ) : (
                      <span className="inline-flex" title={`Deleted more than ${windowDays ?? ''} days ago — it can no longer be restored. The file is still retained.`}>
                        <Button variant="outline" size="sm" disabled aria-label={`Restore ${d.title} (restore window has passed)`}>
                          <RotateCcw /> Restore
                        </Button>
                      </span>
                    )}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
          <Pagination meta={q.data.meta} onPage={onPage} />
        </>
      )}
    </Card>
  );
}

// ============================================================================ Detail

export function DocumentDetailPage() {
  const { id } = useParams();
  const q = useDocument(id);
  if (q.isPending) return <LoadingRows rows={10} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  return <DocumentView d={q.data} />;
}

function DocumentView({ d }: { d: DocumentDetail }) {
  const navigate = useNavigate();
  const invalidate = useInvalidateDocuments();
  const download = useDownload();
  const { can } = useAuth();
  const [dialog, setDialog] = useState<'edit' | 'delete' | 'version' | null>(null);
  const remove = useMutation({
    mutationFn: () => api.delete(`/documents/${d.id}`),
    onSuccess: () => {
      invalidate();
      toast.success('Document removed');
      navigate(d.case ? `/cases/${d.case.id}?tab=documents` : '/documents');
    },
  });

  return (
    <>
      <div className="mb-2">
        <Link to="/documents" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" /> Documents
        </Link>
      </div>
      <PageHeader
        title={d.title}
        description={
          d.case ? (
            <Link to={`/cases/${d.case.id}`} className="hover:underline">
              {d.case.caseRef} — {d.case.title}
            </Link>
          ) : d.client ? (
            <Link to={`/clients/${d.client.id}`} className="hover:underline">
              {d.client.name}
            </Link>
          ) : undefined
        }
        actions={
          <>
            {d.canDelete ? (
              <Button variant="outline" onClick={() => setDialog('delete')}>
                <Trash2 /> Remove
              </Button>
            ) : null}
            {d.canEdit ? (
              <Button variant="outline" onClick={() => setDialog('edit')}>
                <Pencil /> Edit details
              </Button>
            ) : null}
            {d.canEdit ? (
              <Button variant="outline" onClick={() => setDialog('version')}>
                <FileUp /> Upload new version
              </Button>
            ) : null}
            {d.canDownload ? (
              <Button loading={download.isPending} onClick={() => download.mutate(d)}>
                <Download /> Download
              </Button>
            ) : (
              <span title="Your role does not include downloading documents" className="inline-flex">
                <Button disabled>
                  <Download /> Download
                </Button>
              </span>
            )}
          </>
        }
      >
        <VisibilityBadge visibility={d.visibility} />
      </PageHeader>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Details</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Detail label="Category">{DOCUMENT_CATEGORY_LABELS[d.category]}</Detail>
            <Detail label="Visibility">
              {DOCUMENT_VISIBILITY_LABELS[d.visibility]}
              <p className="text-xs text-muted-foreground">{VISIBILITY_HINT[d.visibility]}</p>
            </Detail>
            <Detail label="Uploaded by">
              {d.uploadedBy.fullName} · {formatDateTime(d.createdAt)}
            </Detail>
            <Detail label="Last changed">{formatDateTime(d.updatedAt)}</Detail>
            {d.description ? (
              <Detail label="Description" className="sm:col-span-2">
                <p className="whitespace-pre-wrap">{d.description}</p>
              </Detail>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Fingerprint className="size-4" /> File integrity
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            {d.version ? (
              <>
                <Detail label={`Version ${d.version.versionNumber} of ${d.currentVersion}`}>{d.version.originalFilename}</Detail>
                <Detail label="Type & size">
                  {d.version.mimeType} · {formatBytes(d.version.sizeBytes)}
                </Detail>
                <Detail label="SHA-256 checksum">
                  <code className="block font-mono text-[11px] break-all">{d.version.sha256Checksum}</code>
                </Detail>
                <p className="text-xs text-muted-foreground">
                  Recorded when the file was uploaded and never changed afterwards. It can help whoever prepares an electronic-record certificate; it is not a certificate itself.
                </p>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">No file version recorded.</p>
            )}
          </CardContent>
        </Card>

        <VersionHistory d={d} />

        {d.case && can('cases:read') ? <OrderDirectionsPanel documentId={d.id} caseId={d.case.id} writable={can('cases:write')} /> : null}

        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="size-4" /> Access log
            </CardTitle>
          </CardHeader>
          <CardContent className="px-0">
            {d.accessLog === null ? (
              <p className="px-5 text-sm text-muted-foreground">The access log is visible to the uploader and to members with audit access.</p>
            ) : d.accessLog.length === 0 ? (
              <p className="px-5 text-sm text-muted-foreground">Nobody has downloaded or viewed this file yet.</p>
            ) : (
              <Table>
                <THead>
                  <TR>
                    <TH>When</TH>
                    <TH>Who</TH>
                    <TH>Action</TH>
                    <TH className="hidden sm:table-cell">Version</TH>
                    <TH className="hidden md:table-cell">IP address</TH>
                  </TR>
                </THead>
                <TBody>
                  {d.accessLog.map((a) => (
                    <TR key={a.id}>
                      <TD className="whitespace-nowrap text-sm">{formatDateTime(a.createdAt)}</TD>
                      <TD className="text-sm">{a.user.fullName}</TD>
                      <TD className="text-sm capitalize">{a.action.toLowerCase().replaceAll('_', ' ')}</TD>
                      <TD className="hidden sm:table-cell text-sm">v{a.versionNumber}</TD>
                      <TD className="hidden md:table-cell font-mono text-xs">{a.ipAddress ?? '—'}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      {d.canEdit ? <EditDocumentDialog d={d} open={dialog === 'edit'} onOpenChange={(o) => setDialog(o ? 'edit' : null)} /> : null}
      {d.canEdit ? <UploadVersionDialog d={d} open={dialog === 'version'} onOpenChange={(o) => setDialog(o ? 'version' : null)} /> : null}
      <ConfirmDialog
        open={dialog === 'delete'}
        onOpenChange={(o) => setDialog(o ? 'delete' : null)}
        title="Remove this document?"
        description="It disappears from the matter for everyone. The stored file and its access history are retained for the firm's records."
        confirmLabel="Remove"
        destructive
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </>
  );
}

function VersionHistory({ d }: { d: DocumentDetail }) {
  const q = useDocumentVersions(d.id);
  const download = useVersionDownload(d.id);
  return (
    <Card className="lg:col-span-3">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <History className="size-4" /> Version history
        </CardTitle>
      </CardHeader>
      <CardContent className="px-0">
        {q.isPending ? (
          <LoadingRows rows={2} className="px-5" />
        ) : q.isError ? (
          <ErrorState error={q.error} onRetry={() => void q.refetch()} className="mx-5" />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Version</TH>
                <TH>File</TH>
                <TH className="hidden md:table-cell">Uploaded</TH>
                <TH className="hidden lg:table-cell">SHA-256</TH>
                <TH className="w-12">
                  <span className="sr-only">Download</span>
                </TH>
              </TR>
            </THead>
            <TBody>
              {q.data.map((v) => (
                <TR key={v.id}>
                  <TD className="whitespace-nowrap text-sm">
                    v{v.versionNumber} {v.isCurrent ? <Badge tone="success">Current</Badge> : null}
                  </TD>
                  <TD className="max-w-[16rem] text-sm">
                    <div className="truncate">{v.originalFilename}</div>
                    <div className="text-xs text-muted-foreground">{formatBytes(v.sizeBytes)}</div>
                  </TD>
                  <TD className="hidden md:table-cell text-sm">
                    {formatDateTime(v.createdAt)} · {v.uploadedBy.fullName}
                  </TD>
                  <TD className="hidden lg:table-cell">
                    <code className="font-mono text-[11px]" title={v.sha256Checksum}>
                      {v.sha256Checksum.slice(0, 16)}…
                    </code>
                  </TD>
                  <TD>
                    {d.canDownload ? (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Download version ${v.versionNumber}`}
                        loading={download.isPending && download.variables?.id === v.id}
                        onClick={() => download.mutate(v)}
                      >
                        <Download />
                      </Button>
                    ) : null}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

/** Remounted on each open so the form always starts fresh. */
function EditDocumentDialog(props: Parameters<typeof EditDocumentDialogInner>[0]) {
  return <EditDocumentDialogInner key={props.open ? 'open' : 'closed'} {...props} />;
}

function EditDocumentDialogInner({ d, open, onOpenChange }: { d: DocumentDetail; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { can } = useAuth();
  const invalidate = useInvalidateDocuments();
  const [title, setTitle] = useState(d.title);
  const [description, setDescription] = useState(d.description ?? '');
  const [category, setCategory] = useState<DocumentCategory>(d.category);
  const [visibility, setVisibility] = useState<DocumentVisibility>(d.visibility);
  const [error, setError] = useState<string | null>(null);


  const save = useMutation({
    mutationFn: () => api.patch(`/documents/${d.id}`, { title: title.trim(), description: description.trim() || null, category, visibility }),
    onSuccess: () => {
      invalidate();
      toast.success('Document updated');
      onOpenChange(false);
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : errorMessage(err)),
  });
  const canPublish = can('documents:publish_client');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Edit document details" description="The file itself cannot be changed here.">
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (title.trim().length < 1) return setError('Give the document a title');
            save.mutate();
          }}
        >
          <FormAlert message={error} />
          <Field label="Title" htmlFor="doc-edit-title">
            <Input id="doc-edit-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Category" htmlFor="doc-edit-category">
              <Select id="doc-edit-category" value={category} onChange={(e) => setCategory(e.target.value as DocumentCategory)}>
                <EnumOptions labels={DOCUMENT_CATEGORY_LABELS} />
              </Select>
            </Field>
            <Field label="Visibility" htmlFor="doc-edit-visibility" hint={VISIBILITY_HINT[visibility]}>
              <Select id="doc-edit-visibility" value={visibility} onChange={(e) => setVisibility(e.target.value as DocumentVisibility)}>
                {(Object.keys(DOCUMENT_VISIBILITY_LABELS) as DocumentVisibility[]).map((v) => (
                  <option key={v} value={v} disabled={v === 'CLIENT_VISIBLE' && !canPublish && d.visibility !== 'CLIENT_VISIBLE'}>
                    {DOCUMENT_VISIBILITY_LABELS[v]}
                    {v === 'CLIENT_VISIBLE' && !canPublish ? ' (needs permission)' : ''}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Description" htmlFor="doc-edit-description">
            <Textarea id="doc-edit-description" rows={3} value={description} maxLength={1000} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
