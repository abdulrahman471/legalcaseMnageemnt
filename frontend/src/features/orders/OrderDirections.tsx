import {
  OBLIGATION_KINDS,
  OBLIGATION_KIND_LABELS,
  ORDER_PROPOSAL_KIND_LABELS,
  type ObligationKind,
} from '@lexflow/shared';
import { CalendarClock, ListChecks } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { ErrorState, FormAlert, LoadingRows } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Checkbox, Input, Select } from '@/components/ui/form-controls';
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/surfaces';
import { ApiError, errorMessage } from '@/lib/api';
import { useCreateFromProposals, useOrderProposals, type OrderProposal, type OrderProposals } from './api';

interface Draft {
  selected: boolean;
  title: string;
  dueDate: string;
  kind: ObligationKind;
}

const CONFIDENCE: Record<
  OrderProposal['confidence'],
  { label: string; tone: 'success' | 'warning' | 'neutral' }
> = {
  HIGH: { label: 'Date written in the order', tone: 'success' },
  MEDIUM: { label: 'Date counted from the order date', tone: 'warning' },
  LOW: { label: 'No date found', tone: 'neutral' },
};

/**
 * "Extract directions" panel on a case document: proposes the directions in the order with their
 * page and sentence; the advocate edits and ticks them, and only "Create selected" records anything.
 */
export function OrderDirectionsPanel({
  documentId,
  caseId,
  writable,
}: {
  documentId: string;
  caseId: string;
  writable: boolean;
}) {
  const [asked, setAsked] = useState(false);
  const [usedOrderDate, setUsedOrderDate] = useState<string | null>(null);
  const q = useOrderProposals(documentId, usedOrderDate, asked);
  const notExtracted = q.error instanceof ApiError && q.error.status === 422;
  // Kept here so "Open the register" survives the refresh that follows a creation.
  const create = useCreateFromProposals(caseId, documentId);

  return (
    <Card className="lg:col-span-3">
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2">
            <ListChecks className="size-4" aria-hidden /> Directions in this order
          </CardTitle>
          <CardDescription>
            Finds directions and dates in the extracted text. Nothing is added to the register until you
            select them and click “Create selected”.
          </CardDescription>
        </div>
        {!asked ? (
          <Button variant="outline" onClick={() => setAsked(true)}>
            <ListChecks /> Extract directions
          </Button>
        ) : null}
      </CardHeader>
      {asked ? (
        <CardContent className="grid gap-4">
          {q.isPending ? (
            <LoadingRows rows={4} />
          ) : notExtracted ? (
            <p className="text-sm text-muted-foreground">
              {errorMessage(q.error)}{' '}
              <Button variant="link" className="h-auto p-0" onClick={() => void q.refetch()}>
                Try again
              </Button>
            </p>
          ) : q.isError ? (
            <ErrorState error={q.error} onRetry={() => void q.refetch()} />
          ) : (
            <ProposalEditor
              key={q.dataUpdatedAt}
              data={q.data}
              caseId={caseId}
              create={create}
              writable={writable}
              usedOrderDate={usedOrderDate}
              onRecount={setUsedOrderDate}
            />
          )}
        </CardContent>
      ) : null}
    </Card>
  );
}

/** Editable proposals; remounted (fresh drafts) whenever a new extraction arrives. */
function ProposalEditor({
  data,
  caseId,
  create,
  writable,
  usedOrderDate,
  onRecount,
}: {
  data: OrderProposals;
  caseId: string;
  create: ReturnType<typeof useCreateFromProposals>;
  writable: boolean;
  usedOrderDate: string | null;
  onRecount: (iso: string) => void;
}) {
  const [orderDate, setOrderDate] = useState(usedOrderDate ?? data.orderDate.iso ?? '');
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() =>
    Object.fromEntries(
      data.proposals.map((p) => [
        p.key,
        { selected: false, title: p.title, dueDate: p.dueDate ?? '', kind: p.obligationKind },
      ]),
    ),
  );
  const selected = data.proposals.filter((p) => drafts[p.key]?.selected);
  const set = (key: string, patch: Partial<Draft>) =>
    setDrafts((d) => ({ ...d, [key]: { ...d[key]!, ...patch } }));

  const submit = () =>
    create.mutate(
      {
        orderDate: orderDate || null,
        items: selected.map((p) => {
          const d = drafts[p.key]!;
          return {
            title: d.title.trim(),
            kind: d.kind,
            dueDate: d.dueDate || null,
            pageNumber: p.source.pageNumber,
            proposalKind: p.kind,
            sourceSentence: p.source.sentence.slice(0, 600),
          };
        }),
      },
      {
        onSuccess: (r) => {
          toast.success(
            `${r.created.length} ${r.created.length === 1 ? 'duty' : 'duties'} added to the register${r.skipped.length ? `, ${r.skipped.length} already there` : ''}`,
          );
        },
      },
    );

  return (
    <>
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-sm" htmlFor="order-date">
          Date of the order
          <Input
            id="order-date"
            type="date"
            value={orderDate}
            onChange={(e) => setOrderDate(e.target.value)}
            className="w-44"
          />
        </label>
        <Button
          variant="outline"
          size="sm"
          disabled={!orderDate || orderDate === (usedOrderDate ?? data.orderDate.iso ?? '')}
          onClick={() => onRecount(orderDate)}
        >
          <CalendarClock /> Recount “within” dates
        </Button>
        <span className="text-xs text-muted-foreground" aria-live="polite">
          {data.orderDate.source === 'TEXT'
            ? `Found in the order${data.orderDate.pageNumber ? ` (page ${data.orderDate.pageNumber})` : ''}.`
            : data.orderDate.source === 'USER'
              ? 'Entered by you.'
              : 'Not found in the text: enter it to count “within N days”.'}
        </span>
      </div>
      {data.proposals.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No directions with a date or time limit were found. Scanned orders need readable text.
        </p>
      ) : (
        <ul className="grid gap-3" aria-label="Proposed directions">
          {data.proposals.map((p) => {
            const d = drafts[p.key];
            if (!d) return null;
            const c = CONFIDENCE[p.confidence];
            return (
              <li key={p.key} className="rounded-md border p-3">
                <div className="flex items-start gap-3">
                  <Checkbox
                    id={`pick-${p.key}`}
                    className="mt-1.5"
                    checked={d.selected}
                    disabled={!writable}
                    aria-label={`Select: ${d.title}`}
                    onChange={(e) => set(p.key, { selected: e.target.checked })}
                  />
                  <div className="grid min-w-0 flex-1 gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="outline">{ORDER_PROPOSAL_KIND_LABELS[p.kind]}</Badge>
                      <Badge tone={c.tone}>{c.label}</Badge>
                      {p.alreadyRecorded ? <Badge tone="primary">Already in the register</Badge> : null}
                      <span className="text-xs text-muted-foreground">
                        {p.source.pageIsSection ? 'Section' : 'Page'} {p.source.pageNumber}
                      </span>
                    </div>
                    <blockquote className="border-l-2 pl-2 text-sm text-muted-foreground italic">
                      “{p.source.sentence}”
                    </blockquote>
                    <div className="grid gap-2 sm:grid-cols-[1fr_10rem_11rem]">
                      <Input
                        aria-label="Title"
                        value={d.title}
                        maxLength={300}
                        disabled={!writable}
                        onChange={(e) => set(p.key, { title: e.target.value })}
                      />
                      <Input
                        aria-label="Due date"
                        type="date"
                        value={d.dueDate}
                        disabled={!writable}
                        onChange={(e) => set(p.key, { dueDate: e.target.value })}
                      />
                      <Select
                        aria-label="Register kind"
                        value={d.kind}
                        disabled={!writable}
                        onChange={(e) => set(p.key, { kind: e.target.value as ObligationKind })}
                      >
                        {OBLIGATION_KINDS.map((k) => (
                          <option key={k} value={k}>
                            {OBLIGATION_KIND_LABELS[k]}
                          </option>
                        ))}
                      </Select>
                    </div>
                    {p.dueDateReason ? (
                      <p className="text-xs text-muted-foreground">{p.dueDateReason}</p>
                    ) : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <FormAlert message={create.isError ? errorMessage(create.error) : null} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">{data.disclaimer}</p>
        {writable ? (
          <div className="flex items-center gap-2">
            {create.isSuccess ? (
              <Link to={`/cases/${caseId}?tab=compliance`} className="text-sm underline">
                Open the register
              </Link>
            ) : null}
            <Button
              disabled={!selected.length || selected.some((p) => !drafts[p.key]?.title.trim())}
              loading={create.isPending}
              onClick={submit}
            >
              Create selected ({selected.length})
            </Button>
          </div>
        ) : null}
      </div>
    </>
  );
}
