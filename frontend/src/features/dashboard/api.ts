import { useQuery } from '@tanstack/react-query';
import type { CaseCategory, CaseStatus, HearingType, Priority, TaskStatus } from '@lexflow/shared';
import { api } from '@/lib/api';

/** Mirrors backend/src/modules/dashboard/dashboard.types.ts (dates arrive as ISO strings). */
export interface CountByKey<K extends string = string> {
  key: K;
  count: number;
}

export interface DashboardDto {
  kpis: {
    activeCases: number | null;
    activeClients: number | null;
    hearingsNext7Days: number | null;
    myOpenTasks: number | null;
    myOverdueTasks: number | null;
  };
  casesByStatus: CountByKey<CaseStatus>[] | null;
  casesByCategory: CountByKey<CaseCategory>[] | null;
  hearingsByDay: { date: string; count: number }[] | null;
  tasksByStatus: CountByKey<TaskStatus>[] | null;
  upcomingHearings:
    | {
        id: string;
        startAt: string;
        hearingType: HearingType;
        purpose: string | null;
        case: { id: string; caseRef: string; title: string };
        court: { id: string; name: string } | null;
        assignedLawyerName: string | null;
      }[]
    | null;
  myTasks:
    | {
        id: string;
        title: string;
        status: TaskStatus;
        priority: Priority;
        dueDate: string | null;
        isOverdue: boolean;
        case: { id: string; caseRef: string } | null;
      }[]
    | null;
  recentActivity:
    | {
        id: string;
        eventType: string;
        title: string;
        occurredAt: string;
        case: { id: string; caseRef: string; title: string };
        actor: { id: string; fullName: string } | null;
      }[]
    | null;
}

export function useDashboard() {
  return useQuery({
    queryKey: ['dashboard'],
    queryFn: ({ signal }) => api.get<DashboardDto>('/dashboard', undefined, signal),
    refetchInterval: 120_000,
  });
}
