import { useQuery } from '@tanstack/react-query';
import { Briefcase, FileText, ListChecks, Search, User } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import type { CaseStatus, TaskStatus } from '@lexflow/shared';
import { CaseStatusBadge, TaskStatusBadge } from '@/components/domain';
import { Input } from '@/components/ui/form-controls';
import { Dialog, DialogContent } from '@/components/ui/overlays';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';

interface SearchResults {
  cases: { id: string; caseRef: string; title: string; status: CaseStatus; matchedReference: string | null }[];
  clients: { id: string; name: string; clientType: string }[];
  documents: { id: string; title: string; caseRef: string | null }[];
  tasks: { id: string; title: string; status: TaskStatus }[];
}

interface Hit {
  key: string;
  to: string;
  icon: ReactNode;
  title: string;
  sub?: string;
  badge?: ReactNode;
}

/** ⌘K / Ctrl+K search across cases (incl. CNR & court numbers), clients, documents and tasks. */
export function GlobalSearch() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [active, setActive] = useState(0);
  const navigate = useNavigate();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);

  const { data, isFetching, isError } = useQuery({
    queryKey: ['search', debounced],
    queryFn: ({ signal }) => api.get<SearchResults>('/search', { q: debounced, limit: 5 }, signal),
    enabled: open && debounced.length >= 2,
    staleTime: 15_000,
  });

  const hits = useMemo<Hit[]>(() => {
    if (!data) return [];
    return [
      ...data.cases.map((c) => ({ key: `c${c.id}`, to: `/cases/${c.id}`, icon: <Briefcase />, title: c.title, sub: c.matchedReference ? `${c.caseRef} · ${c.matchedReference}` : c.caseRef, badge: <CaseStatusBadge status={c.status} /> })),
      ...data.clients.map((c) => ({ key: `l${c.id}`, to: `/clients/${c.id}`, icon: <User />, title: c.name, sub: c.clientType === 'CORPORATE' ? 'Corporate client' : 'Individual client' })),
      ...data.documents.map((d) => ({ key: `d${d.id}`, to: `/documents/${d.id}`, icon: <FileText />, title: d.title, sub: d.caseRef ?? 'Client document' })),
      ...data.tasks.map((t) => ({ key: `t${t.id}`, to: `/tasks?task=${t.id}`, icon: <ListChecks />, title: t.title, badge: <TaskStatusBadge status={t.status} /> })),
    ];
  }, [data]);

  const [activeFor, setActiveFor] = useState(hits);
  if (activeFor !== hits) {
    setActiveFor(hits);
    setActive(0);
  }

  const go = (h: Hit) => {
    setOpen(false);
    setQ('');
    void navigate(h.to);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Search cases, CNR, clients and documents"
        className="ml-auto flex size-9 shrink-0 items-center justify-center gap-2 rounded-md border border-input bg-card text-sm text-muted-foreground shadow-xs hover:bg-muted sm:mx-0 sm:h-9 sm:w-full sm:max-w-md sm:justify-start sm:px-3"
      >
        <Search className="size-4 shrink-0" />
        <span className="hidden min-w-0 flex-1 truncate text-left sm:block">Search cases, CNR, clients, documents…</span>
        <kbd className="hidden rounded border bg-muted px-1.5 text-[10px] font-medium sm:inline">Ctrl K</kbd>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Search" description="Cases (incl. CNR and court numbers), clients, documents and tasks you can access." className="sm:top-[15%] sm:translate-y-0">
          <Input
            autoFocus
            value={q}
            placeholder="Type at least 2 characters"
            aria-label="Search query"
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActive((a) => Math.min(a + 1, hits.length - 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActive((a) => Math.max(a - 1, 0));
              } else if (e.key === 'Enter' && hits[active]) go(hits[active]);
            }}
          />
          <div className="mt-3 min-h-24" aria-live="polite">
            {debounced.length < 2 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">Try a case number like “SLA/2026/0001”, a CNR, or a client name.</p>
            ) : isError && !isFetching ? (
              <p role="alert" className="py-6 text-center text-sm text-destructive">Search is unavailable right now. Check your connection and try again.</p>
            ) : isFetching && !data ? (
              <p className="py-6 text-center text-sm text-muted-foreground">Searching…</p>
            ) : hits.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No matches for “{debounced}”.</p>
            ) : (
              <ul role="listbox" aria-label="Search results" className="grid gap-1">
                {hits.map((h, i) => (
                  <li key={h.key} role="option" aria-selected={i === active}>
                    <button
                      type="button"
                      onMouseEnter={() => setActive(i)}
                      onClick={() => go(h)}
                      className={cn('flex w-full items-center gap-3 rounded-md px-3 py-2 text-left [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-muted-foreground', i === active && 'bg-muted')}
                    >
                      {h.icon}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{h.title}</span>
                        {h.sub ? <span className="block truncate text-xs text-muted-foreground">{h.sub}</span> : null}
                      </span>
                      {h.badge}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
