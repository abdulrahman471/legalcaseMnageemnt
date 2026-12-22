import { CASE_LINK_KINDS, CASE_LINK_KIND_LABELS, type CaseLinkKind } from '@lexflow/shared';
import { Link2, List, Network, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { ConfirmDialog, EmptyState, ErrorState, FormAlert, LoadingRows } from '@/components/common';
import { EntityPicker, type OptionsHook } from '@/components/EntityPicker';
import { Button } from '@/components/ui/button';
import { Field, Select, Textarea } from '@/components/ui/form-controls';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/overlays';
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/surfaces';
import { useCasePickerOptions } from '@/features/cases/api';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/utils';
import {
  useAddLink,
  useCaseGraph,
  useCaseLinks,
  useRemoveLink,
  type CaseGraph,
  type CaseLink,
  type GraphNode,
  type GraphNodeType,
} from './api';

/** What each node is, written out: the glyph and the legend carry the meaning, colour only helps. */
const TYPE: Record<GraphNodeType, { glyph: string; name: string; fill: string }> = {
  MATTER: { glyph: 'M', name: 'This matter', fill: 'fill-primary' },
  LINKED_MATTER: { glyph: 'L', name: 'Linked matter', fill: 'fill-[var(--chart-2,#2a9d8f)]' },
  RELATED_MATTER: { glyph: 'S', name: 'Matter sharing a party', fill: 'fill-[var(--chart-4,#8d6cab)]' },
  PARTY: { glyph: 'P', name: 'Party', fill: 'fill-[var(--chart-3,#e9a23b)]' },
  ADVOCATE: { glyph: 'A', name: 'Advocate', fill: 'fill-[var(--chart-1,#3b6fd4)]' },
  HEARING: { glyph: 'H', name: 'Hearing', fill: 'fill-[var(--chart-5,#c4566b)]' },
  DOCUMENTS: { glyph: 'D', name: 'Documents', fill: 'fill-muted-foreground' },
  OBLIGATION: { glyph: 'O', name: 'Open duty', fill: 'fill-[var(--warning,#d08c00)]' },
};
/** Matter picker without the matter itself (archived matters are left out by the shared picker). */
function casePickerExcluding(excludeId: string): OptionsHook {
  return (search, enabled) => {
    const r = useCasePickerOptions(search, enabled);
    return { ...r, data: r.data?.filter((o) => o.id !== excludeId) };
  };
}

const ORDER: GraphNodeType[] = ['LINKED_MATTER', 'PARTY', 'ADVOCATE', 'HEARING', 'DOCUMENTS', 'OBLIGATION'];
const short = (s: string, n = 18) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Graph tab of a matter: a radial diagram (with a list view of the same data) and its links. */
export function CaseGraphTab({ caseId, writable }: { caseId: string; writable: boolean }) {
  const [view, setView] = useState<'diagram' | 'list'>('diagram');
  const q = useCaseGraph(caseId);
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader className="flex flex-row items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Network className="size-4" aria-hidden /> Relationship graph
            </CardTitle>
            <CardDescription>
              Parties, advocates, hearings, papers, open duties, linked matters and other matters of the firm
              where the same party appears.
            </CardDescription>
          </div>
          <div className="flex gap-1" role="group" aria-label="Graph view">
            <Button
              size="sm"
              variant={view === 'diagram' ? 'default' : 'outline'}
              aria-pressed={view === 'diagram'}
              onClick={() => setView('diagram')}
            >
              <Network /> Diagram
            </Button>
            <Button
              size="sm"
              variant={view === 'list' ? 'default' : 'outline'}
              aria-pressed={view === 'list'}
              onClick={() => setView('list')}
            >
              <List /> List
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {q.isPending ? (
            <LoadingRows rows={6} />
          ) : q.isError ? (
            <ErrorState error={q.error} onRetry={() => void q.refetch()} />
          ) : (
            <>
              {view === 'diagram' ? <RadialGraph g={q.data} /> : <GraphList g={q.data} />}
              <Legend />
              {q.data.limits.truncated ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  Showing at most {q.data.limits.hearings} latest hearings, {q.data.limits.obligations} open
                  duties and {q.data.limits.relatedMatters} matters sharing a party.
                </p>
              ) : null}
              <p className="mt-2 text-xs text-muted-foreground">
                Matters sharing a party are matched by name only (exact or near-exact). Check before relying
                on it.
              </p>
            </>
          )}
        </CardContent>
      </Card>
      <LinksCard caseId={caseId} writable={writable} />
    </div>
  );
}

function Legend() {
  return (
    <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Legend">
      {(Object.keys(TYPE) as GraphNodeType[]).map((t) => (
        <li key={t} className="flex items-center gap-1">
          <svg viewBox="0 0 16 16" className="size-4" aria-hidden>
            <circle cx="8" cy="8" r="7" className={TYPE[t].fill} />
            <text x="8" y="11" textAnchor="middle" className="fill-white text-[9px] font-bold">
              {TYPE[t].glyph}
            </text>
          </svg>
          {TYPE[t].name}
        </li>
      ))}
    </ul>
  );
}

interface Placed extends GraphNode {
  x: number;
  y: number;
}

/** Radial layout: the matter in the middle, its own facts on an inner ring (grouped by kind), matters sharing a party on an outer ring next to that party. */
function layout(g: CaseGraph, size: number): Placed[] {
  const c = size / 2;
  const inner = g.nodes
    .filter((n) => n.key !== g.center && n.type !== 'RELATED_MATTER')
    .sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type));
  const outer = g.nodes.filter((n) => n.type === 'RELATED_MATTER');
  const placed = new Map<string, Placed>();
  const center = g.nodes.find((n) => n.key === g.center);
  if (center) placed.set(center.key, { ...center, x: c, y: c });
  const r1 = size * 0.3;
  inner.forEach((n, i) => {
    const a = (2 * Math.PI * i) / Math.max(inner.length, 1) - Math.PI / 2;
    placed.set(n.key, { ...n, x: c + r1 * Math.cos(a), y: c + r1 * Math.sin(a) });
  });
  // Outer ring: each related matter at the mean angle of the parties it shares, spread apart.
  const r2 = size * 0.45;
  const angles = outer.map((n) => {
    const from = g.edges
      .filter((e) => e.to === n.key)
      .map((e) => placed.get(e.from))
      .filter((p): p is Placed => !!p);
    const mean = from.length
      ? Math.atan2(
          from.reduce((s, p) => s + (p.y - c), 0),
          from.reduce((s, p) => s + (p.x - c), 0),
        )
      : 0;
    return { n, a: mean };
  });
  angles.sort((x, y) => x.a - y.a);
  const gap = (2 * Math.PI) / Math.max(angles.length * 1.5, 12);
  for (let i = 1; i < angles.length; i++)
    if (angles[i]!.a - angles[i - 1]!.a < gap) angles[i]!.a = angles[i - 1]!.a + gap;
  for (const { n, a } of angles)
    placed.set(n.key, { ...n, x: c + r2 * Math.cos(a), y: c + r2 * Math.sin(a) });
  return [...placed.values()];
}

function RadialGraph({ g }: { g: CaseGraph }) {
  const navigate = useNavigate();
  const size = 720;
  const nodes = useMemo(() => layout(g, size), [g]);
  const at = new Map(nodes.map((n) => [n.key, n]));
  if (nodes.length <= 1)
    return (
      <EmptyState
        title="Nothing to draw yet"
        description="Add parties, advocates, hearings or links to see the matter's relationships."
      />
    );
  const open = (n: Placed) => n.href && navigate(n.href);
  return (
    <div className="overflow-x-auto">
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="mx-auto h-auto w-full max-w-[720px] min-w-[480px]"
        role="group"
        aria-label="Relationship diagram of the matter"
      >
        <g aria-hidden>
          {g.edges.map((e, i) => {
            const a = at.get(e.from);
            const b = at.get(e.to);
            if (!a || !b) return null;
            return (
              <line
                key={i}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                className={cn(
                  'stroke-border',
                  e.kind === 'SHARED_PARTY' && 'stroke-[var(--chart-4,#8d6cab)]',
                  e.kind === 'LINK' && 'stroke-primary',
                )}
                strokeWidth={e.kind === 'LINK' ? 2 : 1.25}
                strokeDasharray={e.kind === 'SHARED_PARTY' ? '5 4' : undefined}
              />
            );
          })}
        </g>
        {nodes.map((n) => {
          const t = TYPE[n.type];
          const r = n.type === 'MATTER' ? 26 : 16;
          const edgeLabel = g.edges.find((e) => e.to === n.key)?.label;
          const name = `${t.name}: ${n.label}${n.detail ? ` — ${n.detail}` : ''}${edgeLabel && n.type !== 'MATTER' ? ` (${edgeLabel})` : ''}${n.restricted ? ' (restricted)' : ''}`;
          const clickable = !!n.href && n.type !== 'MATTER';
          return (
            <g
              key={n.key}
              transform={`translate(${n.x} ${n.y})`}
              role={clickable ? 'link' : 'img'}
              aria-label={name}
              tabIndex={clickable ? 0 : undefined}
              className={cn(
                'outline-none',
                clickable &&
                  'cursor-pointer [&:focus-visible>circle]:stroke-ring [&:focus-visible>circle]:stroke-[3px] [&:hover>circle]:opacity-85',
              )}
              onClick={clickable ? () => open(n) : undefined}
              onKeyDown={
                clickable
                  ? (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        open(n);
                      }
                    }
                  : undefined
              }
            >
              <title>{name}</title>
              <circle
                r={r}
                className={cn(t.fill, n.restricted && 'opacity-40')}
                stroke="white"
                strokeWidth={1.5}
              />
              <text
                textAnchor="middle"
                y={n.type === 'MATTER' ? 6 : 4}
                className="pointer-events-none fill-white text-[12px] font-bold"
                aria-hidden
              >
                {t.glyph}
              </text>
              <text
                textAnchor="middle"
                y={r + 14}
                className="pointer-events-none fill-foreground text-[11px]"
                aria-hidden
              >
                {short(n.label, n.type === 'MATTER' ? 26 : 18)}
              </text>
              {n.ourSide ? (
                <text
                  textAnchor="middle"
                  y={r + 26}
                  className="pointer-events-none fill-muted-foreground text-[10px]"
                  aria-hidden
                >
                  our client
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function GraphList({ g }: { g: CaseGraph }) {
  const groups = (
    [
      'LINKED_MATTER',
      'RELATED_MATTER',
      'PARTY',
      'ADVOCATE',
      'HEARING',
      'DOCUMENTS',
      'OBLIGATION',
    ] as GraphNodeType[]
  )
    .map((t) => ({ t, nodes: g.nodes.filter((n) => n.type === t) }))
    .filter((x) => x.nodes.length);
  if (!groups.length) return <EmptyState title="Nothing linked yet" />;
  const via = (key: string) =>
    g.edges
      .filter((e) => e.to === key)
      .map((e) =>
        e.kind === 'SHARED_PARTY'
          ? `${g.nodes.find((n) => n.key === e.from)?.label ?? ''}: ${e.label}`
          : e.label,
      )
      .join('; ');
  return (
    <div className="grid gap-4">
      {groups.map(({ t, nodes }) => (
        <section key={t} aria-labelledby={`graph-${t}`}>
          <h4 id={`graph-${t}`} className="mb-1 text-sm font-medium">
            {TYPE[t].name} · {nodes.length}
          </h4>
          <ul className="grid gap-1 text-sm">
            {nodes.map((n) => (
              <li key={n.key} className="flex flex-wrap items-baseline gap-x-2">
                {n.href ? (
                  <Link to={n.href} className="font-medium hover:underline">
                    {n.label}
                  </Link>
                ) : (
                  <span className={cn('font-medium', n.restricted && 'text-muted-foreground')}>
                    {n.label}
                  </span>
                )}
                {n.ourSide ? <Badge tone="primary">Our client</Badge> : null}
                {n.detail ? <span className="text-xs text-muted-foreground">{n.detail}</span> : null}
                {via(n.key) ? <span className="text-xs text-muted-foreground">· {via(n.key)}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function LinksCard({ caseId, writable }: { caseId: string; writable: boolean }) {
  const { can } = useAuth();
  const q = useCaseLinks(caseId);
  const remove = useRemoveLink(caseId);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<CaseLink | null>(null);
  const manage = writable && can('cases:write');
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Link2 className="size-4" aria-hidden /> Linked matters
          </CardTitle>
          <CardDescription>Appeals, revisions, connected and transferred matters.</CardDescription>
        </div>
        {manage ? (
          <Button size="sm" onClick={() => setAdding(true)}>
            <Plus /> Link a matter
          </Button>
        ) : null}
      </CardHeader>
      <CardContent>
        {q.isPending ? (
          <LoadingRows rows={3} />
        ) : q.isError ? (
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        ) : q.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">No linked matters.</p>
        ) : (
          <ul className="grid gap-3">
            {q.data.map((l) => (
              <li key={l.id} className="flex items-start gap-2 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="text-xs text-muted-foreground">{l.label}</div>
                  {l.case ? (
                    <Link to={`/cases/${l.case.id}`} className="font-medium hover:underline">
                      {l.case.caseRef} · {l.case.title}
                    </Link>
                  ) : (
                    <span className="text-muted-foreground">
                      Restricted matter (you are not assigned to it)
                    </span>
                  )}
                  {l.note ? <p className="text-xs text-muted-foreground">{l.note}</p> : null}
                </div>
                {manage ? (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remove link: ${l.label} ${l.case?.caseRef ?? 'restricted matter'}`}
                    onClick={() => setRemoving(l)}
                  >
                    <Trash2 />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      <LinkMatterDialog caseId={caseId} open={adding} onOpenChange={setAdding} />
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title="Remove this link?"
        description="Only the link is removed; both matters stay as they are. The removal is recorded on both timelines."
        confirmLabel="Remove link"
        loading={remove.isPending}
        onConfirm={() =>
          removing &&
          remove.mutate(removing, {
            onSuccess: () => {
              toast.success('Link removed');
              setRemoving(null);
            },
            onError: (e) => toast.error(errorMessage(e)),
          })
        }
      />
    </Card>
  );
}

function LinkMatterDialog({
  caseId,
  open,
  onOpenChange,
}: {
  caseId: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const add = useAddLink(caseId);
  const [other, setOther] = useState<{ id: string; label: string } | null>(null);
  const [kind, setKind] = useState<CaseLinkKind>('CONNECTED');
  const [note, setNote] = useState('');
  const options = useMemo(() => casePickerExcluding(caseId), [caseId]);
  const close = () => {
    onOpenChange(false);
    setOther(null);
    setNote('');
    add.reset();
  };
  return (
    <Dialog open={open} onOpenChange={(o) => (o ? onOpenChange(true) : close())}>
      <DialogContent
        title="Link a matter"
        description="Record how this matter relates to another matter of the firm that you can open."
      >
        <div className="grid gap-4">
          <Field label="This matter is" htmlFor="link-kind" required>
            <Select id="link-kind" value={kind} onChange={(e) => setKind(e.target.value as CaseLinkKind)}>
              {CASE_LINK_KINDS.map((k) => (
                <option key={k} value={k}>
                  {CASE_LINK_KIND_LABELS[k]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Other matter" htmlFor="link-case" required>
            <EntityPicker
              id="link-case"
              value={other?.id}
              selectedLabel={other?.label}
              useOptions={options}
              onChange={(o) => setOther(o ? { id: o.id, label: o.label } : null)}
              placeholder="Search by reference or title"
            />
          </Field>
          <Field
            label="Note"
            htmlFor="link-note"
            hint="Optional, e.g. the appeal number or why they are connected."
          >
            <Textarea
              id="link-note"
              value={note}
              maxLength={500}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
            />
          </Field>
          <FormAlert message={add.isError ? errorMessage(add.error) : null} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button
            disabled={!other}
            loading={add.isPending}
            onClick={() =>
              other &&
              add.mutate(
                { toCaseId: other.id, kind, note: note.trim() || null },
                {
                  onSuccess: () => {
                    toast.success('Matters linked');
                    close();
                  },
                },
              )
            }
          >
            Link matter
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
