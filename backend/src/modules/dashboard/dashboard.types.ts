import type { CaseCategory, CaseStatus, HearingType, Priority, TaskStatus } from '@prisma/client';

export interface CountByKey<K extends string = string> {
  key: K;
  count: number;
}

export interface DashboardKpis {
  activeCases: number | null;
  activeClients: number | null;
  hearingsNext7Days: number | null;
  myOpenTasks: number | null;
  myOverdueTasks: number | null;
}

export interface UpcomingHearingDto {
  id: string;
  startAt: Date;
  hearingType: HearingType;
  purpose: string | null;
  case: { id: string; caseRef: string; title: string };
  court: { id: string; name: string } | null;
  assignedLawyerName: string | null;
}

export interface MyTaskDto {
  id: string;
  title: string;
  status: TaskStatus;
  priority: Priority;
  dueDate: Date | null;
  isOverdue: boolean;
  case: { id: string; caseRef: string } | null;
}

export interface ActivityDto {
  id: string;
  eventType: string;
  title: string;
  occurredAt: Date;
  case: { id: string; caseRef: string; title: string };
  actor: { id: string; fullName: string } | null;
}

/** Every section is null when the member lacks the permission behind it (the UI hides it). */
export interface DashboardDto {
  kpis: DashboardKpis;
  casesByStatus: CountByKey<CaseStatus>[] | null;
  casesByCategory: CountByKey<CaseCategory>[] | null;
  /** One entry per day for the next 14 days (IST calendar days, yyyy-mm-dd). */
  hearingsByDay: { date: string; count: number }[] | null;
  tasksByStatus: CountByKey<TaskStatus>[] | null;
  upcomingHearings: UpcomingHearingDto[] | null;
  myTasks: MyTaskDto[] | null;
  recentActivity: ActivityDto[] | null;
}

export interface SearchResultsDto {
  cases: { id: string; caseRef: string; title: string; status: CaseStatus; matchedReference: string | null }[];
  clients: { id: string; name: string; clientType: string }[];
  documents: { id: string; title: string; caseRef: string | null }[];
  tasks: { id: string; title: string; status: TaskStatus }[];
}
