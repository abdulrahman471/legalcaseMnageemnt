import { Bell, CheckCheck } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { EmptyState } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/overlays';
import { cn, relativeTime } from '@/lib/utils';
import { useMarkAllRead, useMarkRead, useNotifications, type NotificationDto } from './api';

export function NotificationList({ items, onOpen }: { items: NotificationDto[]; onOpen: (n: NotificationDto) => void }) {
  if (items.length === 0) return <EmptyState icon={<Bell />} title="You're all caught up" description="Hearing, task and document updates for you appear here." className="py-8" />;
  return (
    <ul className="divide-y">
      {items.map((n) => (
        <li key={n.id}>
          <button type="button" onClick={() => onOpen(n)} className={cn('flex w-full gap-3 px-4 py-3 text-left hover:bg-muted/60', !n.readAt && 'bg-primary/5')}>
            <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.readAt ? 'bg-transparent' : 'bg-primary')} aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">{n.title}</span>
              <span className="block truncate text-sm text-muted-foreground">{n.body}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">{relativeTime(n.createdAt)}</span>
            </span>
            {!n.readAt ? <span className="sr-only">Unread</span> : null}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const { data } = useNotifications({ limit: 10 });
  const markRead = useMarkRead();
  const markAll = useMarkAllRead();
  const unread = data?.unread ?? 0;

  const openItem = (n: NotificationDto) => {
    if (!n.readAt) markRead.mutate(n.id);
    setOpen(false);
    if (n.link) void navigate(n.link);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
          <Bell />
          {unread > 0 ? (
            <span className="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-4 font-semibold text-destructive-foreground">
              {unread > 99 ? '99+' : unread}
            </span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-96 p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <p className="text-sm font-semibold">Notifications</p>
          <Button variant="ghost" size="sm" disabled={unread === 0} loading={markAll.isPending} onClick={() => markAll.mutate()}>
            <CheckCheck /> Mark all read
          </Button>
        </div>
        <div className="max-h-[60vh] overflow-y-auto">
          <NotificationList items={data?.items ?? []} onOpen={openItem} />
        </div>
        <div className="border-t p-2">
          <Button variant="ghost" size="sm" className="w-full" onClick={() => { setOpen(false); void navigate('/notifications'); }}>
            View all
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
