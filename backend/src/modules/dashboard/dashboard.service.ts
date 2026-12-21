import type { Prisma } from '@prisma/client';
import { CASE_STATUSES, TASK_STATUSES } from '@lexflow/shared';
import { withTenant } from '../../shared/db/prisma';
import { can, type Actor, type MemberAuth } from '../../shared/http/context';
import { caseAccessWhere } from '../cases/cases.service';
import { documentAccessWhere } from '../documents/documents.service';
import { taskAccessWhere } from '../tasks/tasks.service';
import { dashboardRepository as repo } from './dashboard.repository';
import type { DashboardDto, SearchResultsDto } from './dashboard.types';
import type { SearchParamsQuery } from './dashboard.validation';

const DAY = 24 * 60 * 60 * 1000;
const IST_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });
const istDate = (d: Date) => IST_DAY.format(d); // yyyy-mm-dd
const istMidnight = (d: Date) => new Date(`${istDate(d)}T00:00:00+05:30`);

/** Show which court number matched, so a CNR / filing-number search is self-explanatory. */
const matchedReference = (
  c: { cnrNumber: string | null; courtCaseNumber: string | null; courtReferences: { referenceNumber: string }[] },
  q: string,
): string | null => {
  const needle = q.toLowerCase();
  if (c.cnrNumber?.toLowerCase().includes(needle)) return c.cnrNumber;
  if (c.courtCaseNumber?.toLowerCase().includes(needle)) return c.courtCaseNumber;
  return c.courtReferences[0]?.referenceNumber ?? null;
};

const hearingAccess = (auth: MemberAuth): Prisma.HearingWhereInput => {
  const c = caseAccessWhere(auth);
  return Object.keys(c).length ? { case: c } : {};
};

export const dashboardService = {
  /** Firm overview. Each widget is computed only when the member holds the permission behind it. */
  overview: (actor: Actor) =>
    withTenant(actor.auth.organizationId, async (scope): Promise<DashboardDto> => {
      const auth = actor.auth;
      const canCases = can(auth, 'cases:read');
      const canHearings = canCases && can(auth, 'hearings:read');
      const canTasks = can(auth, 'tasks:read');
      const caseWhere = caseAccessWhere(auth);
      const now = new Date();
      const today = istMidnight(now);
      const in7 = new Date(today.getTime() + 7 * DAY);
      const in14 = new Date(today.getTime() + 14 * DAY);

      const dto: DashboardDto = {
        kpis: { activeCases: null, activeClients: null, hearingsNext7Days: null, myOpenTasks: null, myOverdueTasks: null },
        casesByStatus: null,
        casesByCategory: null,
        hearingsByDay: null,
        tasksByStatus: null,
        upcomingHearings: null,
        myTasks: null,
        recentActivity: null,
      };

      if (canCases) {
        const [active, byStatus, byCategory, events] = await Promise.all([
          repo.countCases(scope, { AND: [caseWhere, { archivedAt: null, status: { in: ['OPEN', 'ON_HOLD'] } }] }),
          repo.casesGroupedByStatus(scope, caseWhere),
          repo.casesGroupedByCategory(scope, caseWhere),
          repo.recentCaseEvents(scope, caseWhere, 10),
        ]);
        dto.kpis.activeCases = active;
        dto.casesByStatus = CASE_STATUSES.map((key) => ({ key, count: byStatus.find((r) => r.status === key)?._count._all ?? 0 }));
        dto.casesByCategory = byCategory
          .map((r) => ({ key: r.category, count: r._count._all }))
          .filter((r) => r.count > 0)
          .sort((a, b) => b.count - a.count);
        dto.recentActivity = events.map((e) => ({
          id: e.id,
          eventType: e.eventType,
          title: e.title,
          occurredAt: e.occurredAt,
          case: e.case,
          actor: e.actor,
        }));
      }

      if (can(auth, 'clients:read')) dto.kpis.activeClients = await repo.countActiveClients(scope);

      if (canHearings) {
        const access = hearingAccess(auth);
        const [count7, upcoming, starts] = await Promise.all([
          repo.countHearingsBetween(scope, access, now, in7),
          repo.hearingsBetween(scope, access, now, in7, 8),
          repo.hearingStartsBetween(scope, access, today, in14),
        ]);
        dto.kpis.hearingsNext7Days = count7;
        dto.upcomingHearings = upcoming.map((h) => ({
          id: h.id,
          startAt: h.startAt,
          hearingType: h.hearingType,
          purpose: h.purpose,
          case: h.case,
          court: h.court,
          assignedLawyerName: h.assignedLawyer?.membership.user.fullName ?? null,
        }));
        const buckets = new Map<string, number>();
        for (let i = 0; i < 14; i++) buckets.set(istDate(new Date(today.getTime() + i * DAY)), 0);
        for (const s of starts) {
          const k = istDate(s.startAt);
          if (buckets.has(k)) buckets.set(k, (buckets.get(k) ?? 0) + 1);
        }
        dto.hearingsByDay = [...buckets].map(([date, count]) => ({ date, count }));
      }

      if (canTasks) {
        const access = taskAccessWhere(auth);
        const mine: Prisma.TaskWhereInput = { assigneeId: auth.userId, status: { not: 'DONE' } };
        const [byStatus, open, overdue, myTasks] = await Promise.all([
          repo.tasksGroupedByStatus(scope, access),
          repo.countTasks(scope, mine),
          repo.countTasks(scope, { AND: [mine, { dueDate: { lt: now } }] }),
          repo.myOpenTasks(scope, auth.userId, 8),
        ]);
        dto.tasksByStatus = TASK_STATUSES.map((key) => ({ key, count: byStatus.find((r) => r.status === key)?._count._all ?? 0 }));
        dto.kpis.myOpenTasks = open;
        dto.kpis.myOverdueTasks = overdue;
        dto.myTasks = myTasks.map((t) => ({
          id: t.id,
          title: t.title,
          status: t.status,
          priority: t.priority,
          dueDate: t.dueDate,
          isOverdue: !!t.dueDate && t.dueDate < now,
          case: t.case,
        }));
      }
      return dto;
    }),

  /** Global search across the modules the member can read, with each module's own access rules. */
  search: (actor: Actor, q: SearchParamsQuery) =>
    withTenant(actor.auth.organizationId, async (scope): Promise<SearchResultsDto> => {
      const auth = actor.auth;
      const [cases, clients, documents, tasks] = await Promise.all([
        can(auth, 'cases:read') ? repo.searchCases(scope, caseAccessWhere(auth), q.q, q.limit) : Promise.resolve([]),
        can(auth, 'clients:read') ? repo.searchClients(scope, q.q, q.limit) : Promise.resolve([]),
        can(auth, 'documents:read') ? repo.searchDocuments(scope, documentAccessWhere(auth), q.q, q.limit) : Promise.resolve([]),
        can(auth, 'tasks:read') ? repo.searchTasks(scope, taskAccessWhere(auth), q.q, q.limit) : Promise.resolve([]),
      ]);
      return {
        cases: cases.map((c) => ({
          id: c.id,
          caseRef: c.caseRef,
          title: c.title,
          status: c.status,
          matchedReference: matchedReference(c, q.q),
        })),
        clients,
        documents: documents.map((d) => ({ id: d.id, title: d.title, caseRef: d.case?.caseRef ?? null })),
        tasks,
      };
    }),
};
