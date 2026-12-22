import { AlertTriangle, BookOpenText, CalendarClock, CheckCircle2, CircleAlert, FileSearch, FileText, Info, Lock, RefreshCw, ScanSearch, Sparkles, XCircle } from 'lucide-react';
import { useDeferredValue, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { EmptyState, ErrorState, LoadingRows, SearchInput } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Label, Select, Textarea } from '@/components/ui/form-controls';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/overlays';
import { Badge, Card, CardContent, CardHeader, CardTitle, Skeleton, Table, TBody, TD, TH, THead, TR } from '@/components/ui/surfaces';
import { useAiStatus, type DraftSource } from '@/features/ai/api';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cn, formatDate, formatDateTime } from '@/lib/utils';
import {
  pageLabel,
  snippetParts,
  useAiOutputs,
  useAsk,
  useChronology,
  useDocumentSearch,
  useExtractionStatus,
  useGaps,
  useRequestExtraction,
  useReviewOutput,
  type AiOutput,
  type AiOutputKind,
  type ChronologyEntry,
  type DocumentExtraction,
  type ExtractionStatusName,
  type GapItem,
} from './api';

/**
 * Matter intelligence: the text of this matter's documents, made useful. Search with page
 * references, a dated chronology, record checks, and questions answered from the documents that an
 * advocate approves or rejects. Everything here uses only documents the signed-in person can open.
 */
export function MatterIntelligence({ caseId, writable }: { caseId: string; writable: boolean }) {
  const { can } = useAuth();
  const canDocs = can('documents:read');
  const status = useExtractionStatus(caseId, canDocs);
  const [tab, setTab] = useState(canDocs ? 'search' : 'gaps');
  const counts = status.data?.counts;
  const waiting = counts ? counts.QUEUED + counts.PROCESSING : 0;
  const unreadable = counts ? counts.FAILED + counts.UNSUPPORTED : 0;

  return (
    <div className="grid gap-4">
      <Card className="overflow-hidden">
        <CardHeader className="flex flex-row flex-wrap items-center gap-2 bg-gradient-to-r from-primary/8 via-transparent to-transparent">
          <ScanSearch className="size-4 text-primary" />
          <CardTitle className="text-base">Matter intelligence</CardTitle>
          {canDocs && counts ? (
            <div className="ml-auto flex flex-wrap gap-1.5">
              <Badge tone="success">
                <CheckCircle2 className="size-3" /> {counts.COMPLETED} searchable
              </Badge>
              {waiting ? (
                <Badge tone="primary">
                  <RefreshCw className="size-3 animate-spin" /> {waiting} being read
                </Badge>
              ) : null}
              {unreadable ? (
                <Badge tone="warning">
                  <CircleAlert className="size-3" /> {unreadable} not readable
                </Badge>
              ) : null}
            </div>
          ) : null}
        </CardHeader>
        <CardContent className="pt-3 text-sm text-muted-foreground">
          The text of this matter’s documents is read in the background, page by page, so you can search it, see every date it mentions, and ask questions that are answered with
          the page they come from. Only documents you can open are used.
          {status.data ? (
            <span className="mt-1 block text-xs">
              Reads {status.data.readableFormats.join(' and ')} files now. Not yet on this server: {status.data.pendingFormats.join(', ')}.
            </span>
          ) : null}
        </CardContent>
      </Card>

      <Tabs value={tab} onValueChange={setTab}>
        <div className="-mx-1 overflow-x-auto px-1">
          <TabsList>
            {canDocs ? (
              <TabsTrigger value="search">
                <FileSearch className="size-3.5" /> Search
              </TabsTrigger>
            ) : null}
            <TabsTrigger value="chronology">
              <CalendarClock className="size-3.5" /> Chronology
            </TabsTrigger>
            <TabsTrigger value="gaps">
              <AlertTriangle className="size-3.5" /> Record check
            </TabsTrigger>
            {canDocs ? (
              <TabsTrigger value="ask">
                <Sparkles className="size-3.5" /> Ask the documents
              </TabsTrigger>
            ) : null}
            {canDocs ? (
              <TabsTrigger value="documents">
                <FileText className="size-3.5" /> Reading status
              </TabsTrigger>
            ) : null}
          </TabsList>
        </div>
        {canDocs ? (
          <TabsContent value="search">
            <SearchPanel caseId={caseId} searchable={counts?.COMPLETED ?? 0} />
          </TabsContent>
        ) : null}
        <TabsContent value="chronology">
          <ChronologyPanel caseId={caseId} />
        </TabsContent>
        <TabsContent value="gaps">
          <GapsPanel caseId={caseId} />
        </TabsContent>
        {canDocs ? (
          <TabsContent value="ask">
            <AskPanel caseId={caseId} writable={writable} searchable={counts?.COMPLETED ?? 0} />
          </TabsContent>
        ) : null}
        {canDocs ? (
          <TabsContent value="documents">
            {status.isPending ? <LoadingRows rows={4} /> : status.isError ? <ErrorState error={status.error} onRetry={() => void status.refetch()} /> : <ReadingStatus caseId={caseId} documents={status.data.documents} writable={writable} />}
          </TabsContent>
        ) : null}
      </Tabs>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------------------------

function Snippet({ text }: { text: string }) {
  return (
    <p className="text-sm leading-relaxed">
      {snippetParts(text).map((p, i) =>
        p.hit ? (
          <mark key={i} className="rounded bg-accent px-0.5 text-accent-foreground">
            {p.text}
          </mark>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </p>
  );
}

function SearchPanel({ caseId, searchable }: { caseId: string; searchable: number }) {
  const [input, setInput] = useState('');
  const q = useDeferredValue(input.trim());
  const search = useDocumentSearch(caseId, q);

  return (
    <Card>
      <CardContent className="grid gap-4 pt-5">
        <SearchInput value={input} onChange={setInput} placeholder="Search the text of this matter’s documents: a name, a section, a date, a phrase…" />
        {q.length < 2 ? (
          <EmptyState
            icon={<FileSearch />}
            title={searchable ? `Search ${searchable} document${searchable === 1 ? '' : 's'}` : 'No searchable documents yet'}
            description={searchable ? 'Every result names the document and the page it is on.' : 'Upload TXT or DOCX files to this matter; their text becomes searchable within a minute.'}
          />
        ) : search.isError ? (
          <ErrorState error={search.error} onRetry={() => void search.refetch()} />
        ) : !search.data ? (
          <LoadingRows rows={3} />
        ) : search.data.hits.length === 0 ? (
          <EmptyState icon={<FileSearch />} title="No matches" description={`Nothing in ${search.data.documentsSearched} searchable document${search.data.documentsSearched === 1 ? '' : 's'} matches “${search.data.query}”.`} />
        ) : (
          <ul className={cn('grid gap-2 transition-opacity', search.isFetching && 'opacity-60')} aria-live="polite">
            {search.data.hits.map((h) => (
              <li key={h.chunkId} className="grid gap-1.5 rounded-lg border p-3 hover:border-primary/40">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <FileText className="size-4 text-muted-foreground" />
                  <Link to={`/documents/${h.document.id}`} className="font-medium hover:underline">
                    {h.document.title}
                  </Link>
                  <Badge tone="outline">{pageLabel(h.page, h.pageIsSection)}</Badge>
                  <span className="text-xs text-muted-foreground">v{h.versionNumber}</span>
                </div>
                <Snippet text={h.snippet} />
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// Chronology
// ---------------------------------------------------------------------------------------------

function ChronologyPanel({ caseId }: { caseId: string }) {
  const chronology = useChronology(caseId);
  const [show, setShow] = useState<'all' | 'record' | 'document'>('all');
  const entries = useMemo(() => (chronology.data?.entries ?? []).filter((e) => show === 'all' || e.origin === show), [chronology.data, show]);
  const byYear = useMemo(() => {
    const groups = new Map<string, ChronologyEntry[]>();
    for (const e of entries) groups.set(e.date.slice(0, 4), [...(groups.get(e.date.slice(0, 4)) ?? []), e]);
    return [...groups];
  }, [entries]);

  if (chronology.isPending) return <LoadingRows rows={5} />;
  if (chronology.isError) return <ErrorState error={chronology.error} onRetry={() => void chronology.refetch()} />;

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center gap-2">
        <CardTitle className="text-base">Chronology</CardTitle>
        <span className="text-xs text-muted-foreground">
          {chronology.data.entries.length} dates · from the matter record and {chronology.data.documentsRead} document{chronology.data.documentsRead === 1 ? '' : 's'}
        </span>
        <Select aria-label="Show" className="ml-auto w-44" value={show} onChange={(e) => setShow(e.target.value as typeof show)}>
          <option value="all">Everything</option>
          <option value="record">Matter record only</option>
          <option value="document">Dates in documents</option>
        </Select>
      </CardHeader>
      <CardContent className="grid gap-5">
        <p className="flex gap-2 text-xs text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          Built without AI: dates are read from the text exactly as written. Numeric dates are read day-first (DD/MM/YYYY), as in Indian practice; ambiguous ones are marked.
          {chronology.data.truncated ? ' This matter has many dates; the earliest and latest are shown.' : ''}
        </p>
        {byYear.length === 0 ? (
          <EmptyState icon={<CalendarClock />} title="No dates yet" description="Record the filing date and hearings, or upload documents, and their dates appear here." />
        ) : (
          byYear.map(([year, items]) => (
            <section key={year} className="grid gap-2">
              <h4 className="sticky top-0 bg-card/95 py-1 text-sm font-semibold text-primary">{year}</h4>
              <ol className="relative grid gap-3 border-l pl-5">
                {items.map((e, i) => (
                  <li key={`${e.date}-${i}`} className="relative">
                    <span className={cn('absolute top-1.5 -left-[25px] size-2.5 rounded-full ring-4 ring-card', e.origin === 'record' ? 'bg-primary' : 'bg-accent-foreground/60')} />
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold tabular-nums">{formatDate(e.date)}</span>
                      {e.origin === 'record' ? (
                        <Badge tone="primary">Matter record</Badge>
                      ) : (
                        <Link to={`/documents/${e.source.id}`} className="inline-flex items-center gap-1 rounded border bg-muted/50 px-1.5 py-0.5 hover:bg-muted">
                          <FileText className="size-3" /> {e.source.label}
                        </Link>
                      )}
                      {e.source.type === 'hearing' ? (
                        <Link to={`/hearings/${e.source.id}`} className="text-muted-foreground hover:underline">
                          Open hearing
                        </Link>
                      ) : null}
                      {e.dayFirstAssumed ? (
                        <Badge tone="warning" title="Both numbers could be a month. Check the document.">
                          Read as DD/MM
                        </Badge>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-sm">{e.text}</p>
                  </li>
                ))}
              </ol>
            </section>
          ))
        )}
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// Record check
// ---------------------------------------------------------------------------------------------

const AREA_TAB: Record<GapItem['area'], string> = { overview: 'overview', lawyers: 'overview', parties: 'parties', hearings: 'hearings', tasks: 'tasks', documents: 'documents' };
const SEVERITY: Record<GapItem['severity'], { tone: 'danger' | 'warning' | 'neutral'; label: string }> = {
  high: { tone: 'danger', label: 'Important' },
  medium: { tone: 'warning', label: 'Check' },
  low: { tone: 'neutral', label: 'Nice to have' },
};

function GapsPanel({ caseId }: { caseId: string }) {
  const gaps = useGaps(caseId);
  if (gaps.isPending) return <LoadingRows rows={4} />;
  if (gaps.isError) return <ErrorState error={gaps.error} onRetry={() => void gaps.refetch()} />;
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center gap-2">
        <CardTitle className="text-base">Record check</CardTitle>
        <span className="text-xs text-muted-foreground">Checked {formatDateTime(gaps.data.checkedAt)}</span>
        <Button size="sm" variant="ghost" className="ml-auto" onClick={() => void gaps.refetch()} loading={gaps.isFetching}>
          <RefreshCw /> Check again
        </Button>
      </CardHeader>
      <CardContent>
        {gaps.data.items.length === 0 ? (
          <EmptyState icon={<CheckCircle2 />} title="Nothing missing" description="The record has a court, a lead advocate, parties, a next date and documents, and nothing is overdue." />
        ) : (
          <ul className="grid gap-2">
            {gaps.data.items.map((g) => (
              <li key={g.key} className="flex flex-wrap items-start gap-3 rounded-lg border p-3">
                <Badge tone={SEVERITY[g.severity].tone}>{SEVERITY[g.severity].label}</Badge>
                <div className="grid min-w-0 flex-1 gap-0.5">
                  <p className="text-sm font-medium">{g.title}</p>
                  <p className="text-xs text-muted-foreground">{g.detail}</p>
                </div>
                <Button asChild size="sm" variant="outline">
                  <Link to={`/cases/${caseId}${AREA_TAB[g.area] === 'overview' ? '' : `?tab=${AREA_TAB[g.area]}`}`}>Fix</Link>
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// Reading status
// ---------------------------------------------------------------------------------------------

const STATUS_BADGE: Record<ExtractionStatusName, { tone: 'success' | 'primary' | 'warning' | 'danger' | 'neutral'; label: string }> = {
  COMPLETED: { tone: 'success', label: 'Searchable' },
  QUEUED: { tone: 'primary', label: 'Waiting' },
  PROCESSING: { tone: 'primary', label: 'Reading…' },
  FAILED: { tone: 'danger', label: 'Could not read' },
  UNSUPPORTED: { tone: 'warning', label: 'Not readable here' },
  NOT_QUEUED: { tone: 'neutral', label: 'Not read yet' },
};

function ReadingStatus({ caseId, documents, writable }: { caseId: string; documents: DocumentExtraction[]; writable: boolean }) {
  const { can } = useAuth();
  const retry = useRequestExtraction(caseId);
  const canRetry = writable && can('documents:write');
  if (documents.length === 0) return <EmptyState icon={<FileText />} title="No documents" description="Upload documents to this matter to read their text." />;
  return (
    <Card>
      <CardContent className="overflow-x-auto p-0">
        <Table>
          <THead>
            <TR>
              <TH>Document</TH>
              <TH>Status</TH>
              <TH>Read as</TH>
              <TH className="text-right">Pages</TH>
              <TH />
            </TR>
          </THead>
          <TBody>
            {documents.map((d) => (
              <TR key={d.documentId}>
                <TD className="max-w-72">
                  <Link to={`/documents/${d.documentId}`} className="font-medium hover:underline">
                    {d.title}
                  </Link>
                  <span className="ml-1 text-xs text-muted-foreground">v{d.versionNumber}</span>
                  {d.message ? <p className="mt-0.5 text-xs text-muted-foreground">{d.message}</p> : null}
                </TD>
                <TD>
                  <Badge tone={STATUS_BADGE[d.status].tone}>{STATUS_BADGE[d.status].label}</Badge>
                </TD>
                <TD className="text-xs text-muted-foreground">{d.method ?? '—'}</TD>
                <TD className="text-right tabular-nums">{d.pageCount ?? '—'}</TD>
                <TD className="text-right">
                  {canRetry && d.status !== 'QUEUED' && d.status !== 'PROCESSING' ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      loading={retry.isPending && retry.variables === d.documentId}
                      onClick={() =>
                        retry.mutate(d.documentId, {
                          onSuccess: () => toast.success('Queued to be read again'),
                          onError: (err) => toast.error(errorMessage(err)),
                        })
                      }
                    >
                      <RefreshCw /> Read again
                    </Button>
                  ) : null}
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// Ask the documents
// ---------------------------------------------------------------------------------------------

function AskPanel({ caseId, writable, searchable }: { caseId: string; writable: boolean; searchable: number }) {
  const ai = useAiStatus();
  const outputs = useAiOutputs(caseId);
  const ask = useAsk(caseId);
  const [question, setQuestion] = useState('');
  const [kind, setKind] = useState<AiOutputKind>('question');

  if (ai.isPending) return <Skeleton className="h-40 w-full" />;
  if (ai.isError) return <ErrorState error={ai.error} onRetry={() => void ai.refetch()} />;
  const off = !ai.data.canUse ? ai.data.reason : !ai.data.documentTextEnabled ? 'The firm owner has not allowed document text to be sent to the AI assistant.' : null;

  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center gap-2">
          <Sparkles className="size-4 text-primary" />
          <CardTitle className="text-base">Ask the documents</CardTitle>
          <Badge tone="gold">Answers need an advocate’s approval</Badge>
        </CardHeader>
        <CardContent className="grid gap-3">
          {off ? (
            <div className="flex flex-wrap items-center gap-3 rounded-md border bg-muted/40 p-3 text-sm">
              <Lock className="size-4 text-muted-foreground" />
              <span className="flex-1">{off}</span>
              {ai.data.canManage && ai.data.serverConfigured ? (
                <Button asChild size="sm" variant="outline">
                  <Link to="/settings/organization">Open AI settings</Link>
                </Button>
              ) : null}
            </div>
          ) : (
            <form
              className="grid gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                ask.mutate({ question: question.trim(), kind }, { onSuccess: () => setQuestion(''), onError: (err) => toast.error(errorMessage(err, 'No answer could be made')) });
              }}
            >
              <p className="text-sm text-muted-foreground">
                The passages that best match your question (up to ten, from the {searchable} searchable document{searchable === 1 ? '' : 's'} you can open) are sent to the AI provider
                {ai.data.includePartyNames ? '' : ', with party names replaced by placeholders'}. Every point in the answer cites its document and page; points it cannot support are
                flagged.
              </p>
              <div className="grid gap-1.5">
                <Label htmlFor="ask-q">Question</Label>
                <Textarea id="ask-q" rows={3} maxLength={1000} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="When was the legal notice served, and what did it demand?" />
              </div>
              <div className="flex flex-wrap items-end gap-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="ask-kind">Answer as</Label>
                  <Select id="ask-kind" value={kind} onChange={(e) => setKind(e.target.value as AiOutputKind)} className="w-56">
                    <option value="question">A direct answer</option>
                    <option value="hearing_brief">A hearing brief</option>
                  </Select>
                </div>
                <Button type="submit" disabled={question.trim().length < 5 || !searchable} loading={ask.isPending}>
                  <Sparkles /> {ask.isPending ? 'Reading the documents…' : 'Ask'}
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      {outputs.isPending ? (
        <LoadingRows rows={2} />
      ) : outputs.isError ? (
        <ErrorState error={outputs.error} onRetry={() => void outputs.refetch()} />
      ) : outputs.data.length === 0 ? (
        <EmptyState icon={<BookOpenText />} title="No answers yet" description="Answers are kept here as drafts until an advocate approves or rejects them." />
      ) : (
        outputs.data.map((o) => <OutputCard key={o.id} output={o} caseId={caseId} writable={writable} />)
      )}
    </div>
  );
}

function CitationChip({ source }: { source: DraftSource }) {
  const to = source.type === 'excerpt' || source.type === 'document' ? `/documents/${source.id}` : undefined;
  const body = (
    <>
      <span className="font-mono">{source.key}</span>
      <span className="truncate">{source.label}</span>
    </>
  );
  const cls = 'inline-flex max-w-64 items-center gap-1 rounded border bg-muted/50 px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground';
  return to ? (
    <Link to={to} title={source.label} className={cn(cls, 'hover:bg-muted hover:text-foreground')}>
      {body}
    </Link>
  ) : (
    <span className={cls}>{body}</span>
  );
}

const OUTPUT_STATUS: Record<AiOutput['status'], { tone: 'warning' | 'success' | 'danger'; label: string }> = {
  DRAFT: { tone: 'warning', label: 'Draft · awaiting review' },
  APPROVED: { tone: 'success', label: 'Approved' },
  REJECTED: { tone: 'danger', label: 'Rejected' },
};

function OutputCard({ output: o, caseId, writable }: { output: AiOutput; caseId: string; writable: boolean }) {
  const { can, access } = useAuth();
  const review = useReviewOutput(caseId);
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  // Approval is a legal judgement: the server accepts it only from a member with an advocate profile.
  const canReview = writable && can('cases:write') && !!access?.lawyerProfileId && o.status === 'DRAFT';
  const decide = (decision: 'APPROVED' | 'REJECTED') =>
    review.mutate(
      { id: o.id, decision, ...(note.trim() ? { note: note.trim() } : {}) },
      {
        onSuccess: () => {
          setRejecting(false);
          setNote('');
          toast.success(decision === 'APPROVED' ? 'Answer approved' : 'Answer rejected');
        },
        onError: (err) => toast.error(errorMessage(err)),
      },
    );

  return (
    <Card className={cn(o.status === 'DRAFT' && 'border-warning/40', o.status === 'REJECTED' && 'opacity-75')}>
      <CardHeader className="flex flex-row flex-wrap items-center gap-2">
        <CardTitle className="min-w-0 flex-1 text-sm font-semibold">
          {o.kind === 'hearing_brief' ? 'Hearing brief: ' : ''}
          {o.title}
        </CardTitle>
        {o.stale ? <Badge tone="warning">Document updated since</Badge> : null}
        <Badge tone={OUTPUT_STATUS[o.status].tone}>{OUTPUT_STATUS[o.status].label}</Badge>
      </CardHeader>
      <CardContent className="grid gap-3">
        {o.content.warnings.length ? (
          <ul className="grid gap-1 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm">
            {o.content.warnings.map((w) => (
              <li key={w} className="flex gap-2">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" /> {w}
              </li>
            ))}
          </ul>
        ) : null}
        <p className="text-sm leading-relaxed">{o.content.summary}</p>
        {o.content.sections.map((s) => (
          <section key={s.heading} className="grid gap-2">
            <h4 className="text-sm font-semibold">{s.heading}</h4>
            <ul className="grid gap-2">
              {s.points.map((p, i) => (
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
                  {p.sources.length ? (
                    <span className="flex flex-wrap gap-1">
                      {p.sources.map((src) => (
                        <CitationChip key={src.key} source={src} />
                      ))}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ))}
        {o.content.openQuestions.length ? (
          <section className="grid gap-1">
            <h4 className="text-sm font-semibold">Not answered by the documents</h4>
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {o.content.openQuestions.map((q) => (
                <li key={q}>{q}</li>
              ))}
            </ul>
          </section>
        ) : null}

        <p className="flex gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs">
          <Info className="mt-0.5 size-3.5 shrink-0" /> {o.disclaimer}
        </p>
        <p className="text-xs text-muted-foreground">
          Asked by {o.createdBy?.fullName ?? 'a former member'} on {formatDateTime(o.createdAt)} · {o.content.dataSent.excerpts} passages sent
          {o.content.dataSent.partyNamesMasked ? ', names masked' : ''} · {o.model}
          {o.reviewedBy ? (
            <>
              {' '}
              · {o.status === 'APPROVED' ? 'approved' : 'rejected'} by {o.reviewedBy.fullName} on {formatDateTime(o.reviewedAt)}
              {o.reviewNote ? `: “${o.reviewNote}”` : ''}
            </>
          ) : null}
        </p>

        {canReview ? (
          rejecting ? (
            <div className="grid gap-2 rounded-md border p-3">
              <Label htmlFor={`note-${o.id}`}>Why is it rejected?</Label>
              <Textarea id={`note-${o.id}`} rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: misreads the order of 05.01.2025" />
              <div className="flex gap-2">
                <Button size="sm" variant="destructive" disabled={!note.trim()} loading={review.isPending} onClick={() => decide('REJECTED')}>
                  <XCircle /> Reject
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setRejecting(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                loading={review.isPending}
                disabled={o.stale}
                title={o.stale ? 'A cited document has changed. Ask again, or reject this answer.' : undefined}
                onClick={() => decide('APPROVED')}
              >
                <CheckCircle2 /> I checked it: approve
              </Button>
              <Button size="sm" variant="outline" onClick={() => setRejecting(true)}>
                <XCircle /> Reject
              </Button>
            </div>
          )
        ) : o.status === 'DRAFT' && writable && can('cases:write') && !access?.lawyerProfileId ? (
          <p className="text-xs text-muted-foreground">An advocate on the matter approves or rejects AI answers.</p>
        ) : null}
      </CardContent>
    </Card>
  );
}
