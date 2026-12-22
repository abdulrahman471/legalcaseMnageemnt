import { Bell, CheckCheck } from 'lucide-react';
import { useNavigate } from 'react-router';
import { EmptyState, ErrorState, LoadingRows, PageHeader } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/overlays';
import { Card } from '@/components/ui/surfaces';
import { useUrlFilters } from '@/lib/url-state';
import { cn, formatDateTime, relativeTime } from '@/lib/utils';
import { useMarkAllRead, useMarkRead, useNotifications, type NotificationDto } from './api';

/** Only same-origin app paths are followed; anything else is ignored. */
const safeLink = (link: string | null) => (link && link.startsWith('/') && !link.startsWith('//') ? link : null);

export function NotificationsPage() {
  const navigate = useNavigate();
  const { values, set } = useUrlFilters(['show'] as const);
  const unreadOnly = values.show === 'unread';
  const q = useNotifications({ unreadOnly, limit: 50 });
  const markRead = useMarkRead();
  const markAll = useMarkAllRead();

  const open = (n: NotificationDto) => {
    if (!n.readAt) markRead.mutate(n.id);
    const to = safeLink(n.link);
    if (to) navigate(to);
  };

  return (
    <>
      <PageHeader
        title="Notifications"
        description="Assignments, hearing changes, uploads and task activity that concern you. The 50 most recent are shown."
        actions={
          <Button variant="outline" disabled={!q.data?.unread || markAll.isPending} loading={markAll.isPending} onClick={() => markAll.mutate()}>
            <CheckCheck /> Mark all as read
          </Button>
        }
      />
      <Card>
        <div className="flex items-center gap-3 border-b p-3">
          <Tabs value={unreadOnly ? 'unread' : 'all'} onValueChange={(v) => set({ show: v === 'unread' ? 'unread' : null })}>
            <TabsList>
              <TabsTrigger value="all">All</TabsTrigger>
              <TabsTrigger value="unread">Unread{q.data?.unread ? ` (${q.data.unread})` : ''}</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
        {q.isPending ? (
          <LoadingRows rows={6} />
        ) : q.isError ? (
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        ) : q.data.items.length === 0 ? (
          <EmptyState icon={<Bell />} title={unreadOnly ? 'You are all caught up' : 'No notifications yet'} />
        ) : (
          <ul className="divide-y">
            {q.data.items.map((n) => (
              <li key={n.id}>
                <button type="button" onClick={() => open(n)} className={cn('flex w-full items-start gap-3 px-5 py-3 text-left hover:bg-muted/50', !n.readAt && 'bg-primary/5')}>
                  <span aria-hidden className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.readAt ? 'bg-transparent' : 'bg-primary')} />
                  <span className="min-w-0 flex-1">
                    <span className={cn('block text-sm', !n.readAt && 'font-semibold')}>
                      {n.title}
                      {!n.readAt ? <span className="sr-only"> (unread)</span> : null}
                    </span>
                    <span className="block text-sm text-muted-foreground">{n.body}</span>
                  </span>
                  <time dateTime={n.createdAt} title={formatDateTime(n.createdAt)} className="shrink-0 text-xs text-muted-foreground">
                    {relativeTime(n.createdAt)}
                  </time>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
