import { Clock, Receipt } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { PageHeader } from '@/components/common';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/overlays';
import { useAuth } from '@/lib/auth';
import { ExpensesPanel, TimeEntriesPanel } from './TimePanels';

/** Timesheet and expense register. Members see their own rows; billing staff see the firm's. */
export function TimePage() {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'expenses' ? 'expenses' : 'time';
  const canLog = can('time:write');

  return (
    <>
      <PageHeader
        title="Time & expenses"
        description={
          can('billing:read')
            ? 'Everything logged on the firm\'s matters, ready to bill. Invoiced rows are locked.'
            : 'Your time and costs on matters you work on. Rows already on an invoice are locked.'
        }
      />
      <Tabs
        value={tab}
        onValueChange={(v) =>
          setParams(
            (p) => {
              const n = new URLSearchParams(p);
              if (v === 'time') n.delete('tab');
              else n.set('tab', v);
              return n;
            },
            { replace: true },
          )
        }
      >
        <TabsList>
          <TabsTrigger value="time">
            <Clock className="size-3.5" /> Time
          </TabsTrigger>
          <TabsTrigger value="expenses">
            <Receipt className="size-3.5" /> Expenses
          </TabsTrigger>
        </TabsList>
        <TabsContent value="time">
          <TimeEntriesPanel canLog={canLog} title="Timesheet" />
        </TabsContent>
        <TabsContent value="expenses">
          <ExpensesPanel canLog={canLog} />
        </TabsContent>
      </Tabs>
    </>
  );
}
