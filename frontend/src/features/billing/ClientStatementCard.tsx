import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { EmptyState, ErrorState, LoadingRows } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle, Table, TBody, TD, TH, THead, TR } from '@/components/ui/surfaces';
import { useAuth } from '@/lib/auth';
import { useClientStatement } from './api';
import { formatDay, inr, positive } from './format';
import { NewInvoiceDialog } from './InvoiceBits';

/** Statement of account on the client page (billing:read): issued invoices and receipts with a running balance. */
export function ClientStatementCard({ clientId, clientName, archived }: { clientId: string; clientName: string; archived?: boolean }) {
  const { can } = useAuth();
  const q = useClientStatement(clientId);
  const [creating, setCreating] = useState(false);

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-2">
        <div className="grid gap-1">
          <CardTitle>Statement of account</CardTitle>
          <CardDescription>Issued invoices and payments received, oldest first</CardDescription>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" asChild>
            <Link to={`/billing?client=${clientId}&clientName=${encodeURIComponent(clientName)}`}>All invoices</Link>
          </Button>
          {can('billing:manage') && !archived ? (
            <Button size="sm" onClick={() => setCreating(true)}>
              <Plus /> New invoice
            </Button>
          ) : null}
        </div>
      </CardHeader>
      {q.isPending ? (
        <LoadingRows rows={3} />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : q.data.lines.length === 0 ? (
        <EmptyState title="Nothing invoiced yet" description="Issued invoices and the payments against them appear here." className="border-t py-8" />
      ) : (
        <div className="border-t">
          <Table>
            <caption className="sr-only">Statement of account for {q.data.client.name}</caption>
            <THead>
              <TR>
                <TH>Date</TH>
                <TH>Reference</TH>
                <TH className="hidden md:table-cell">Particulars</TH>
                <TH className="text-right">Debit</TH>
                <TH className="text-right">Credit</TH>
                <TH className="text-right">Balance</TH>
              </TR>
            </THead>
            <TBody>
              {q.data.lines.map((l, i) => (
                <TR key={`${l.kind}-${l.reference}-${i}`}>
                  <TD className="whitespace-nowrap">{formatDay(l.date)}</TD>
                  <TD className="whitespace-nowrap">
                    {l.kind === 'INVOICE' ? (
                      <Link to={`/billing/invoices/${l.invoiceId}`} className="font-mono text-sm font-medium text-primary hover:underline">
                        {l.reference}
                      </Link>
                    ) : (
                      <span className="font-mono text-sm">{l.reference}</span>
                    )}
                    <span className="block text-xs text-muted-foreground md:hidden">{l.description}</span>
                  </TD>
                  <TD className="hidden text-sm md:table-cell">{l.description}</TD>
                  <TD className="text-right whitespace-nowrap tabular-nums">{positive(l.debit) ? inr(l.debit) : ''}</TD>
                  <TD className="text-right whitespace-nowrap text-success tabular-nums">{positive(l.credit) ? inr(l.credit) : ''}</TD>
                  <TD className="text-right font-medium whitespace-nowrap tabular-nums">{inr(l.balance)}</TD>
                </TR>
              ))}
            </TBody>
            <tfoot className="border-t bg-muted/40 text-sm font-semibold">
              <tr>
                <th scope="row" colSpan={3} className="hidden px-3 py-2.5 text-left md:table-cell">
                  Totals
                </th>
                <th scope="row" colSpan={2} className="px-3 py-2.5 text-left md:hidden">
                  Totals
                </th>
                <td className="px-3 py-2.5 text-right tabular-nums">{inr(q.data.invoiced)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{inr(q.data.received)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">
                  {inr(q.data.balance)}
                  <span className="block text-xs font-normal text-muted-foreground">{positive(q.data.balance) ? 'due from client' : 'settled'}</span>
                </td>
              </tr>
            </tfoot>
          </Table>
        </div>
      )}
      {creating ? <NewInvoiceDialog client={{ id: clientId, label: clientName }} onClose={() => setCreating(false)} /> : null}
    </Card>
  );
}
