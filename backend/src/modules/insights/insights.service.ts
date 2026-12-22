import type { Prisma } from '@prisma/client';
import { HEARING_TYPE_LABELS } from '@lexflow/shared';
import { withTenant } from '../../shared/db/prisma';
import { formatIstDateTime } from '../../shared/format';
import { can, type Actor } from '../../shared/http/context';
import { caseAccessWhere, casesService } from '../cases/cases.service';
import { istToday } from '../obligations/obligations.service';
import { taskAccessWhere } from '../tasks/tasks.service';
import { insightsRepository, LINK_LIMIT, type InsightHearingRow } from './insights.repository';
import type { InsightDto, InsightLink, InsightsDto, InsightSeverity } from './insights.types';
import type { InsightsQuery } from './insights.validation';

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
};
