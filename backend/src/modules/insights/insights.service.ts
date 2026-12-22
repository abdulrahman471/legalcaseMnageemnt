import type { Prisma } from '@prisma/client';
import { HEARING_TYPE_LABELS, getLifecycle } from '@lexflow/shared';
import { withTenant } from '../../shared/db/prisma';
import { notFound } from '../../shared/errors';
import { formatIstDateTime } from '../../shared/format';
import { can, type Actor } from '../../shared/http/context';
import { caseAccessWhere, casesService } from '../cases/cases.service';
import { documentAccessWhere } from '../documents/documents.service';
import { istToday } from '../obligations/obligations.service';
import { taskAccessWhere } from '../tasks/tasks.service';
import { insightsRepository, LINK_LIMIT, type InsightHearingRow } from './insights.repository';
import type {
  AdvocateWorkloadDto,
  CaseJourneyDto,
  InsightDto,
  InsightLink,
  InsightsDto,
  InsightSeverity,
  JourneyActionDto,
  WorkloadBand,
  WorkloadDto,
  WorkloadMetrics,
} from './insights.types';
import type { InsightsQuery, WorkloadQuery } from './insights.validation';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Tunable thresholds, kept together so the rules are easy to read and to change. */
export const INSIGHT_RULES = {
  /** A hearing this long past its start with no outcome is flagged. */
  outcomeGraceHours: 12,
  /** Look-ahead for clashes and unassigned hearings. */
  lookAheadDays: 14,
  /** Open matter with no timeline activity for this long. */
  staleDays: 60,
  /** Closed matter not archived after this long. */
  archiveAfterDays: 30,
  /** A task overdue by more than this is high severity. */
  overdueHighDays: 7,
} as const;

const SEVERITY_ORDER: Record<InsightSeverity, number> = { high: 0, medium: 1, low: 2 };

const hearingLabel = (h: InsightHearingRow) => `${formatIstDateTime(h.startAt)} · ${h.purpose || HEARING_TYPE_LABELS[h.hearingType]}`;
const hearingLink = (h: InsightHearingRow, label = hearingLabel(h)): InsightLink => ({
  kind: 'hearing',
  id: h.id,
  caseId: h.case.id,
  caseRef: h.case.caseRef,
  label,
  date: h.startAt.toISOString(),
});
const caseLink = (c: { id: string; caseRef: string; title: string }, date: Date | null): InsightLink => ({
  kind: 'case',
  id: c.id,
  caseId: c.id,
  caseRef: c.caseRef,
  label: c.title,
  date: date?.toISOString() ?? null,
});

/** Hearings of the same advocate whose times overlap. Returns every hearing involved, earliest first. */
export function findClashes(hearings: InsightHearingRow[]): { hearings: InsightHearingRow[]; pairs: number } {
  const byLawyer = new Map<string, InsightHearingRow[]>();
  for (const h of hearings) {
    if (!h.assignedLawyerId) continue;
    const list = byLawyer.get(h.assignedLawyerId) ?? [];
    list.push(h);
    byLawyer.set(h.assignedLawyerId, list);
  }
  const involved = new Map<string, InsightHearingRow>();
  let pairs = 0;
  for (const list of byLawyer.values()) {
    list.sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length && list[j]!.startAt < list[i]!.endAt; j++) {
        pairs += 1;
        involved.set(list[i]!.id, list[i]!);
        involved.set(list[j]!.id, list[j]!);
      }
    }
  }
  return { hearings: [...involved.values()].sort((a, b) => a.startAt.getTime() - b.startAt.getTime()), pairs };
}

export const insightsService = {
  list: (actor: Actor, q: InsightsQuery): Promise<InsightsDto> =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const { auth } = actor;
      if (q.caseId) await casesService.assertCaseAccess(scope, auth, q.caseId);

      const caseWhere: Prisma.CaseWhereInput = q.caseId ? { AND: [caseAccessWhere(auth), { id: q.caseId }] } : caseAccessWhere(auth);
      const now = new Date();
      const items: InsightDto[] = [];
      const push = (item: InsightDto) => {
        if (item.count > 0) items.push(item);
      };

      if (can(auth, 'hearings:read')) {
        const [missing, upcoming] = await Promise.all([
          insightsRepository.pastScheduledHearings(scope, caseWhere, new Date(now.getTime() - INSIGHT_RULES.outcomeGraceHours * HOUR)),
          insightsRepository.upcomingHearings(scope, caseWhere, now, new Date(now.getTime() + INSIGHT_RULES.lookAheadDays * DAY)),
        ]);

        push({
          code: 'HEARING_OUTCOME_MISSING',
          severity: 'high',
          title: 'Hearing outcomes not recorded',
          detail:
            'These hearings have taken place but still show as scheduled. Record what happened and the next date, so the diary and the client stay up to date.',
          count: missing.count,
          links: missing.rows.map((h) => hearingLink(h)),
        });

        const clashes = findClashes(upcoming);
        push({
          code: 'HEARING_CLASH',
          severity: 'high',
          title: 'Advocate double-booked',
          detail: `In the next ${INSIGHT_RULES.lookAheadDays} days, the same advocate is listed for hearings whose times overlap (${clashes.pairs} overlap${clashes.pairs === 1 ? '' : 's'}). Arrange cover or seek a pass-over.`,
          count: clashes.hearings.length,
          links: clashes.hearings.slice(0, LINK_LIMIT).map((h) =>
            hearingLink(h, `${hearingLabel(h)} · ${h.assignedLawyer?.membership.user.fullName ?? 'advocate'}`),
          ),
        });

        const unassigned = upcoming.filter((h) => !h.assignedLawyerId);
        push({
          code: 'HEARING_UNASSIGNED',
          severity: 'medium',
          title: 'Hearings with no advocate',
          detail: `Hearings in the next ${INSIGHT_RULES.lookAheadDays} days with nobody assigned to appear.`,
          count: unassigned.length,
          links: unassigned.slice(0, LINK_LIMIT).map((h) => hearingLink(h)),
        });

        const noNext = await insightsRepository.openCasesWithoutNextDate(scope, caseWhere, now);
        push({
          code: 'NEXT_DATE_MISSING',
          severity: 'medium',
          title: 'Open matters with no next date',
          detail: 'These matters have had hearings but no next date is recorded. Check the cause list or the order, and add the next hearing.',
          count: noNext.count,
          links: noNext.rows.map((c) => caseLink(c, c.updatedAt)),
        });
      }

      if (can(auth, 'tasks:read')) {
        const overdue = await insightsRepository.overdueTasks(scope, taskAccessWhere(auth), q.caseId ? { caseId: q.caseId } : {}, now);
        const oldest = overdue.rows[0]?.dueDate;
        push({
          code: 'TASK_OVERDUE',
          severity: oldest && now.getTime() - oldest.getTime() > INSIGHT_RULES.overdueHighDays * DAY ? 'high' : 'medium',
          title: 'Overdue tasks',
          detail: 'Open tasks past their due date. Complete them, re-date them, or reassign them.',
          count: overdue.count,
          links: overdue.rows.map((t) => ({
            kind: 'task' as const,
            id: t.id,
            caseId: t.case?.id ?? null,
            caseRef: t.case?.caseRef ?? null,
            label: t.title,
            date: t.dueDate?.toISOString() ?? null,
          })),
        });
      }

      // Court directions and registry objections past their date (roadmap 54/60). Any overdue court
      // obligation is high: missing one can cost the matter (costs, dismissal, contempt).
      const overdueObligations = await insightsRepository.overdueObligations(scope, caseWhere, istToday(now));
      push({
        code: 'OBLIGATION_OVERDUE',
        severity: 'high',
        title: 'Court obligations overdue',
        detail: 'Directions, registry objections or other duties past their due date. Comply, record why they are waived, or re-date them on the matter.',
        count: overdueObligations.count,
        links: overdueObligations.rows.map((o) => ({
          kind: 'case' as const,
          id: o.case.id,
          caseId: o.case.id,
          caseRef: o.case.caseRef,
          label: o.title,
          date: o.dueDate?.toISOString() ?? null,
        })),
      });

      const [stale, unarchived] = await Promise.all([
        insightsRepository.staleCases(scope, caseWhere, new Date(now.getTime() - INSIGHT_RULES.staleDays * DAY)),
        insightsRepository.closedNotArchived(scope, caseWhere, new Date(now.getTime() - INSIGHT_RULES.archiveAfterDays * DAY)),
      ]);
      push({
        code: 'MATTER_STALE',
        severity: 'low',
        title: 'Quiet matters',
        detail: `Open matters with no activity for ${INSIGHT_RULES.staleDays} days and no upcoming hearing. Confirm they are still active, or put them on hold.`,
        count: stale.count,
        links: stale.rows.map((c) => caseLink(c, c.updatedAt)),
      });
      push({
        code: 'CLOSED_NOT_ARCHIVED',
        severity: 'low',
        title: 'Closed matters to archive',
        detail: `Matters closed more than ${INSIGHT_RULES.archiveAfterDays} days ago that are still in the active list. Archiving makes them read-only and keeps the list short.`,
        count: unarchived.count,
        links: unarchived.rows.map((c) => caseLink(c, c.closedAt)),
      });

      items.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || b.count - a.count);
      return { generatedAt: now.toISOString(), caseId: q.caseId ?? null, items };
    }),

  /**
   * Case journey: where the matter is in its lifecycle and rule-based next steps from its own record
   * (no advocate, no next date, outcome not recorded, open duties, closure checklist). No predictions.
   */
  journey: (actor: Actor, caseId: string): Promise<CaseJourneyDto> =>
    withTenant(actor.auth.organizationId, async (scope) => {
      await casesService.assertCaseAccess(scope, actor.auth, caseId);
      const c = await insightsRepository.journeyCase(scope, caseId);
      if (!c) throw notFound('Case');
      const now = new Date();
      const f = await insightsRepository.journeyFacts(scope, caseId, now, istToday(now), can(actor.auth, 'documents:read') ? documentAccessWhere(actor.auth) : null);
      const lifecycle = getLifecycle(c.lifecycleConfigKey);
      const found = lifecycle.stages.findIndex((st) => st.key === c.stage);
      const currentIndex = Math.max(0, found);
      return {
        caseId,
        status: c.status,
        archived: !!c.archivedAt,
        lifecycle: { key: lifecycle.key, name: lifecycle.name },
        stages: lifecycle.stages.map((st, i) => ({
          key: st.key,
          label: st.label,
          status: i < currentIndex || (c.status === 'CLOSED' && i === currentIndex) ? 'done' : i === currentIndex ? 'current' : 'upcoming',
        })),
        currentIndex,
        nextActions: journeyActions(caseId, c, f, can(actor.auth, 'hearings:read'), can(actor.auth, 'tasks:read')),
        generatedAt: now.toISOString(),
        disclaimer: "Reminders from this matter's own record, by fixed rules. They do not predict the outcome or replace the advocate's judgment.",
      };
    }),

  /**
   * Workload per advocate over matters the caller can open: active matters, hearings in the window,
   * crowded days, open and overdue tasks, open duties, and a band from WORKLOAD_RULES.
   */
  workload: (actor: Actor, q: WorkloadQuery): Promise<WorkloadDto> =>
    withTenant(actor.auth.organizationId, async (scope) => {
      const { auth } = actor;
      const now = new Date();
      const to = new Date(now.getTime() + q.days * DAY);
      const caseWhere = caseAccessWhere(auth);
      const advocates = await insightsRepository.advocates(scope);
      const userIds = advocates.map((a) => a.userId);
      const showTasks = can(auth, 'tasks:read');
      const [assignments, activeMatters, hearings, tasks, obligations] = await Promise.all([
        insightsRepository.activeAssignments(scope, caseWhere),
        insightsRepository.activeMatterCount(scope, caseWhere),
        insightsRepository.windowHearings(scope, caseWhere, now, to),
        showTasks && userIds.length ? insightsRepository.openTasksBy(scope, userIds, taskAccessWhere(auth), caseWhere, now) : Promise.resolve(null),
        userIds.length ? insightsRepository.openObligationsBy(scope, userIds, caseWhere) : Promise.resolve([]),
      ]);
      const count = <K extends string>(rows: { _count: { _all: number } }[], key: (r: never) => K | null) => {
        const m = new Map<K, number>();
        for (const r of rows) {
          const k = key(r as never);
          if (k) m.set(k, (m.get(k) ?? 0) + r._count._all);
        }
        return m;
      };
      const lead = count(assignments.filter((a) => a.assignmentRole === 'LEAD'), (r: { lawyerId: string }) => r.lawyerId);
      const all = count(assignments, (r: { lawyerId: string }) => r.lawyerId);
      const openTasks = tasks ? count(tasks[0], (r: { assigneeId: string | null }) => r.assigneeId) : null;
      const overdueTasks = tasks ? count(tasks[1], (r: { assigneeId: string | null }) => r.assigneeId) : null;
      const owned = count(obligations, (r: { ownerId: string | null }) => r.ownerId);
      const perLawyer = new Map<string, Map<string, number>>();
      let unassignedHearings = 0;
      for (const h of hearings) {
        if (!h.assignedLawyerId) {
          unassignedHearings++;
          continue;
        }
        const days = perLawyer.get(h.assignedLawyerId) ?? new Map<string, number>();
        const d = istToday(h.startAt).toISOString().slice(0, 10);
        days.set(d, (days.get(d) ?? 0) + 1);
        perLawyer.set(h.assignedLawyerId, days);
      }

      const rows: AdvocateWorkloadDto[] = advocates.map((a) => {
        const days = perLawyer.get(a.id) ?? new Map<string, number>();
        const metrics: WorkloadMetrics = {
          activeMatters: all.get(a.id) ?? 0,
          leadMatters: lead.get(a.id) ?? 0,
          assistingMatters: (all.get(a.id) ?? 0) - (lead.get(a.id) ?? 0),
          hearings: [...days.values()].reduce((x, y) => x + y, 0),
          busyDays: [...days.values()].filter((n) => n >= WORKLOAD_RULES.busyDayHearings).length,
          openTasks: openTasks ? (openTasks.get(a.userId) ?? 0) : null,
          overdueTasks: overdueTasks ? (overdueTasks.get(a.userId) ?? 0) : null,
          openObligations: owned.get(a.userId) ?? 0,
        };
        const { band, reasons } = workloadBand(metrics, q.days, a.maxActiveCases);
        return { lawyerId: a.id, userId: a.userId, fullName: a.membership.user.fullName, designation: a.designation, maxActiveCases: a.maxActiveCases, ...metrics, band, reasons };
      });
      const order: Record<WorkloadBand, number> = { OVERLOADED: 0, HEAVY: 1, BALANCED: 2, LIGHT: 3 };
      rows.sort((x, y) => order[x.band] - order[y.band] || y.activeMatters - x.activeMatters || x.fullName.localeCompare(y.fullName));
      const sum = (pick: (r: AdvocateWorkloadDto) => number | null) => rows.reduce((t, r) => t + (pick(r) ?? 0), 0);
      return {
        days: q.days,
        from: now.toISOString(),
        to: to.toISOString(),
        generatedAt: now.toISOString(),
        scope: can(auth, 'cases:read_all') ? 'FIRM' : 'ASSIGNED_MATTERS',
        advocates: rows,
        totals: {
          activeMatters,
          hearings: hearings.length,
          busyDays: sum((r) => r.busyDays),
          openTasks: showTasks ? sum((r) => r.openTasks) : null,
          overdueTasks: showTasks ? sum((r) => r.overdueTasks) : null,
          openObligations: sum((r) => r.openObligations),
          unassignedHearings,
          bands: {
            LIGHT: rows.filter((r) => r.band === 'LIGHT').length,
            BALANCED: rows.filter((r) => r.band === 'BALANCED').length,
            HEAVY: rows.filter((r) => r.band === 'HEAVY').length,
            OVERLOADED: rows.filter((r) => r.band === 'OVERLOADED').length,
          },
        },
        rules: { ...WORKLOAD_RULES },
      };
    }),
};

// ----------------------------------------------------------------------------- Case journey rules

type JourneyFacts = Awaited<ReturnType<typeof insightsRepository.journeyFacts>>;
type JourneyCase = NonNullable<Awaited<ReturnType<typeof insightsRepository.journeyCase>>>;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function journeyActions(caseId: string, c: Pick<JourneyCase, 'status' | 'outcome' | 'archivedAt'>, f: JourneyFacts, hearingsVisible: boolean, tasksVisible: boolean): JourneyActionDto[] {
  const base = `/cases/${caseId}`;
  const out: JourneyActionDto[] = [];
  const add = (a: JourneyActionDto) => out.push(a);
  if (c.status === 'CLOSED') {
    if (!c.outcome) add({ code: 'DISPOSAL_OUTCOME_MISSING', severity: 'high', title: 'Record the outcome', detail: 'The matter is closed without an outcome.', href: base });
    if (f.futureCount) {
      add({
        code: 'CLOSURE_FUTURE_HEARINGS',
        severity: 'high',
        title: 'Cancel or vacate future hearings',
        detail: `${plural(f.futureCount, 'hearing is', 'hearings are')} still scheduled on a closed matter.`,
        href: `${base}?tab=hearings`,
      });
    }
    if (f.openTasks) {
      add({ code: 'CLOSURE_OPEN_TASKS', severity: 'medium', title: 'Finish or close open tasks', detail: `${plural(f.openTasks, 'task is', 'tasks are')} still open.`, href: tasksVisible ? `${base}?tab=tasks` : base });
    }
    if (f.openObligations) {
      add({ code: 'OBLIGATIONS_OPEN', severity: 'medium', title: 'Resolve open duties', detail: `${plural(f.openObligations, 'court direction or duty')} still open on a closed matter.`, href: `${base}?tab=compliance` });
    }
    if (!out.length && !c.archivedAt) {
      add({ code: 'READY_TO_ARCHIVE', severity: 'low', title: 'Archive the matter', detail: 'Nothing is pending. Archiving makes the matter read-only and keeps the active list short.', href: base });
    }
    return out;
  }
  if (c.status === 'ON_HOLD') add({ code: 'MATTER_ON_HOLD', severity: 'low', title: 'Matter is on hold', detail: 'Reopen it when work resumes; reminders below still apply.', href: base });
  if (!f.advocates) add({ code: 'NO_ADVOCATE', severity: 'high', title: 'Assign an advocate', detail: 'No advocate is assigned to this matter.', href: base });
  if (f.unrecorded) {
    add({
      code: 'HEARING_OUTCOME_MISSING',
      severity: 'high',
      title: 'Record what happened at the last hearing',
      detail: `${plural(f.unrecordedCount, 'past hearing has', 'past hearings have')} no outcome recorded (from ${formatIstDateTime(f.unrecorded.startAt)}).`,
      href: hearingsVisible ? `/hearings/${f.unrecorded.id}` : `${base}?tab=hearings`,
    });
  }
  if (!f.nextHearing && c.status === 'OPEN') {
    add({ code: 'NO_HEARING_SCHEDULED', severity: 'medium', title: 'Schedule the next date', detail: 'The matter is open but no future hearing is in the diary.', href: `${base}?tab=hearings` });
  }
  if (f.overdueObligations) {
    add({ code: 'OBLIGATIONS_OVERDUE', severity: 'high', title: 'Overdue court directions', detail: `${plural(f.overdueObligations, 'duty is', 'duties are')} past the due date.`, href: `${base}?tab=compliance` });
  } else if (f.openObligations) {
    add({ code: 'OBLIGATIONS_OPEN', severity: 'low', title: 'Open court directions', detail: `${plural(f.openObligations, 'duty is', 'duties are')} open on the matter.`, href: `${base}?tab=compliance` });
  }
  if (f.pleadings === 0) {
    add({ code: 'NO_PLEADING', severity: 'low', title: 'Add the pleading', detail: 'No pleading or petition is in the matter file (that you can see).', href: `${base}?tab=documents` });
  }
  out.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
  return out;
}

// ----------------------------------------------------------------------------- Workload rules

/**
 * Workload thresholds. A band is the highest one any rule reaches; LIGHT needs every "light" rule.
 * Hearings are normalised to a week so the window length does not change the band.
 */
export const WORKLOAD_RULES = {
  busyDayHearings: 3,
  heavyActiveMatters: 25,
  overloadedActiveMatters: 40,
  heavyHearingsPerWeek: 10,
  overloadedHearingsPerWeek: 15,
  heavyBusyDays: 1,
  overloadedBusyDays: 3,
  heavyOverdueTasks: 5,
  overloadedOverdueTasks: 10,
  heavyOpenObligations: 15,
  lightActiveMatters: 5,
  lightHearingsPerWeek: 2,
  /** Over the advocate's own "max active cases" is HEAVY; this many times over it is OVERLOADED. */
  overloadedCapacityRatio: 1.25,
} as const;

export function workloadBand(m: WorkloadMetrics, days: number, maxActiveCases: number | null): { band: WorkloadBand; reasons: string[] } {
  const R = WORKLOAD_RULES;
  const perWeek = (m.hearings * 7) / days;
  const overloaded: string[] = [];
  const heavy: string[] = [];
  if (m.activeMatters >= R.overloadedActiveMatters) overloaded.push(`${m.activeMatters} active matters (${R.overloadedActiveMatters}+)`);
  else if (m.activeMatters >= R.heavyActiveMatters) heavy.push(`${m.activeMatters} active matters (${R.heavyActiveMatters}+)`);
  if (perWeek >= R.overloadedHearingsPerWeek) overloaded.push(`${perWeek.toFixed(1)} hearings a week (${R.overloadedHearingsPerWeek}+)`);
  else if (perWeek >= R.heavyHearingsPerWeek) heavy.push(`${perWeek.toFixed(1)} hearings a week (${R.heavyHearingsPerWeek}+)`);
  if (m.busyDays >= R.overloadedBusyDays) overloaded.push(`${plural(m.busyDays, 'day')} with ${R.busyDayHearings}+ hearings`);
  else if (m.busyDays >= R.heavyBusyDays) heavy.push(`${plural(m.busyDays, 'day')} with ${R.busyDayHearings}+ hearings`);
  if (m.overdueTasks !== null && m.overdueTasks >= R.overloadedOverdueTasks) overloaded.push(`${m.overdueTasks} overdue tasks (${R.overloadedOverdueTasks}+)`);
  else if (m.overdueTasks !== null && m.overdueTasks >= R.heavyOverdueTasks) heavy.push(`${m.overdueTasks} overdue tasks (${R.heavyOverdueTasks}+)`);
  if (m.openObligations >= R.heavyOpenObligations) heavy.push(`${m.openObligations} open duties (${R.heavyOpenObligations}+)`);
  if (maxActiveCases && maxActiveCases > 0) {
    if (m.activeMatters >= Math.ceil(maxActiveCases * R.overloadedCapacityRatio)) overloaded.push(`${m.activeMatters} matters against a capacity of ${maxActiveCases}`);
    else if (m.activeMatters > maxActiveCases) heavy.push(`${m.activeMatters} matters against a capacity of ${maxActiveCases}`);
  }
  if (overloaded.length) return { band: 'OVERLOADED', reasons: [...overloaded, ...heavy] };
  if (heavy.length) return { band: 'HEAVY', reasons: heavy };
  if (m.activeMatters <= R.lightActiveMatters && perWeek <= R.lightHearingsPerWeek && !m.overdueTasks && m.busyDays === 0) {
    return { band: 'LIGHT', reasons: [`${plural(m.activeMatters, 'active matter')}, ${perWeek.toFixed(1)} hearings a week, nothing overdue`] };
  }
  return { band: 'BALANCED', reasons: ['Within the usual range on every rule'] };
}
