import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { EmptyState, ErrorState, LoadingRows, Pagination } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/surfaces';
import { ExpensesPanel, TimeEntriesPanel } from '@/features/time/TimePanels';
import { useAuth } from '@/lib/auth';
import { useInvoices } from './api';
import { InvoiceTable, NewInvoiceDialog } from './InvoiceBits';

/**
 * A matter's Billing tab: its invoices (billing:read), and its time and expenses. Members without
 * billing access see only what they logged themselves (the API filters it).
 */
export function MatterBillingTab({ caseId, caseLabel, client, archived }: { caseId: string; caseLabel: string; client: { id: string; name: string }; archived: boolean }) {
  const { can } = useAuth();
  const canLog = can('time:write') && !archived;
  const matter = { id: caseId, label: caseLabel };
  return (
    <div className="grid gap-4">
      {can('billing:read') ? <MatterInvoices caseId={caseId} caseLabel={caseLabel} client={client} archived={archived} /> : null}
      <TimeEntriesPanel fixedCase={matter} canLog={canLog} />
      <ExpensesPanel fixedCase={matter} canLog={canLog} />
    </div>
  );
}

function MatterInvoices({ caseId, caseLabel, client, archived }: { caseId: string; caseLabel: string; client: { id: string; name: string }; archived: boolean }) {
  const { can } = useAuth();
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const q = useInvoices({ caseId, page, limit: 10 });
  const canCreate = can('billing:manage') && !archived;
  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-2">
        <div className="grid gap-1">
          <CardTitle>Invoices</CardTitle>
          <CardDescription>
            Raised on this matter for {client.name}.{' '}
            {can('clients:read') ? (
              <Link to={`/clients/${client.id}`} className="text-primary hover:underline">
                Client statement
              </Link>
            ) : null}
          </CardDescription>
        </div>
        {canCreate ? (
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus /> New invoice
          </Button>
        ) : null}
      </CardHeader>
      {q.isPending ? (
        <LoadingRows rows={3} />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : q.data.data.length === 0 ? (
        <EmptyState title="No invoices on this matter" description={canCreate ? 'Start a draft: the matter\'s unbilled time and expenses are added for you.' : undefined} className="border-t py-8" />
      ) : (
        <div className="border-t">
          <InvoiceTable rows={q.data.data} showClient={false} showMatter={false} dim={q.isPlaceholderData} />
          <Pagination meta={q.data.meta} onPage={setPage} />
        </div>
      )}
      {creating ? <NewInvoiceDialog client={{ id: client.id, label: client.name }} matter={{ id: caseId, label: caseLabel }} onClose={() => setCreating(false)} /> : null}
    </Card>
  );
}
