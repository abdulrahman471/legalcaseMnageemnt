import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

export interface NotificationDto {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

const KEY = ['notifications'] as const;

export function useNotifications(opts: { unreadOnly?: boolean; limit?: number } = {}) {
  return useQuery({
    queryKey: [...KEY, opts],
    queryFn: async ({ signal }) => {
      const r = await api.list<NotificationDto, { unread: number }>('/notifications', { unreadOnly: opts.unreadOnly, limit: opts.limit ?? 20 }, signal);
      return { items: r.data, unread: r.meta?.unread ?? 0 };
    },
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}

export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.patch(`/notifications/${id}/read`, {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

export function useMarkAllRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.patch('/notifications/read-all', {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}
