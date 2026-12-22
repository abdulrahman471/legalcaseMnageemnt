import type { Prisma } from '@prisma/client';
import { withTenant } from '../../shared/db/prisma';
import { notFound } from '../../shared/errors';
import { formatIstDateTime } from '../../shared/format';
import type { Actor, MemberAuth } from '../../shared/http/context';
import { istToday } from '../../shared/money';
import { caseAccessWhere } from '../cases/cases.service';
import { preparationRepository, type ReadinessHearingRow } from './preparation.repository';
import type { CheckStatus, HearingReadinessDto, ReadinessCheckDto, ReadinessLevel } from './preparation.types';
import type { ReadinessListQuery } from './preparation.validation';

/**
 * Hearing preparation scorecard: rule-based checks over the firm's own record, explained one by one,
 * so an advocate sees what is missing before the date. Read-only; nothing is decided for them.
 */

const DAY = 86_400_000;
const IST_MS = 330 * 60_000;
/** The IST calendar day of an instant, as a UTC-midnight Date (how DATE columns are read). */
const istDay = (d: Date) => istToday(d);

export const READINESS_WEIGHTS: Record<ReadinessCheckDto['key'], number> = {
  advocate: 20,
  clash: 15,
  directions: 15,
  tasks: 15,
  previousOutcome: 10,
  courtroom: 8,
  parties: 5,
  documents: 5,
  purpose: 4,
  clientContact: 3,
};

/** No advocate, a double booking, an overdue court direction or a lost outcome put the date itself at risk. */
export const CRITICAL_CHECKS = new Set<ReadinessCheckDto['key']>(['advocate', 'clash', 'directions', 'previousOutcome']);

export function levelOf(score: number, criticalFailed = false): ReadinessLevel {
  if (criticalFailed) return 'AT_RISK';
  return score >= 85 ? 'READY' : score >= 60 ? 'NEEDS_WORK' : 'AT_RISK';
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

interface Facts {
  openTasks: Map<string, { dueDate: Date | null }[]>;
  directions: Map<string, { dueDate: Date | null }[]>;
  unrecorded: Map<string, { startAt: Date }[]>;
  advocateHearings: { id: string; assignedLawyerId: string | null; startAt: Date; endAt: Date }[];
  parties: Map<string, { ours: number; others: number }>;
  documents: Map<string, number>;
}

const group = <T extends { caseId: string | null }>(rows: T[]) => {
  const m = new Map<string, T[]>();
  for (const r of rows) if (r.caseId) m.set(r.caseId, [...(m.get(r.caseId) ?? []), r]);
  return m;
};

export function scoreHearing(h: ReadinessHearingRow, f: Facts): HearingReadinessDto {
  const checks: ReadinessCheckDto[] = [];
  const add = (key: ReadinessCheckDto['key'], label: string, status: CheckStatus, detail: string) =>
    checks.push({ key, label, status, weight: READINESS_WEIGHTS[key], critical: CRITICAL_CHECKS.has(key), detail });

  const advocate = h.assignedLawyer?.membership.user.fullName ?? null;
  add('advocate', 'Advocate assigned', advocate ? 'pass' : 'fail', advocate ? `${advocate} will appear.` : 'No advocate is assigned to appear.');

  const clashes = h.assignedLawyerId
    ? f.advocateHearings.filter((o) => o.id !== h.id && o.assignedLawyerId === h.assignedLawyerId && o.startAt < h.endAt && o.endAt > h.startAt)
    : [];
  add(
    'clash',
    'No diary clash',
    clashes.length ? 'fail' : 'pass',
    clashes.length
      ? `The advocate has ${plural(clashes.length, 'other hearing')} at the same time (from ${formatIstDateTime(clashes[0]!.startAt)}).`
      : h.assignedLawyerId
        ? 'The advocate has nothing else at this time.'
        : 'Checked once an advocate is assigned.',
  );

  const dirs = f.directions.get(h.caseId) ?? [];
  add(
    'directions',
    'Court directions complied with',
    dirs.length ? 'fail' : 'pass',
    dirs.length ? `${plural(dirs.length, 'direction')} due by the hearing ${dirs.length === 1 ? 'is' : 'are'} still open (filing, objection, deposit…).` : 'Nothing due to the court is pending.',
  );

  const tasks = f.openTasks.get(h.caseId) ?? [];
  const overdue = tasks.filter((t) => t.dueDate && t.dueDate.getTime() < Date.now()).length;
  add(
    'tasks',
    'Preparation tasks done',
    tasks.length ? (overdue ? 'fail' : 'warn') : 'pass',
    tasks.length
      ? `${plural(tasks.length, 'open task')} due before the hearing${overdue ? `, ${overdue} already overdue` : ''}.`
      : 'No open task is due before the hearing.',
  );

  const missed = (f.unrecorded.get(h.caseId) ?? []).filter((x) => x.startAt < h.startAt);
  add(
    'previousOutcome',
    'Last hearing recorded',
    missed.length ? 'fail' : 'pass',
    missed.length
      ? `The outcome of the hearing on ${formatIstDateTime(missed[missed.length - 1]!.startAt)} was never recorded: what did the court direct?`
      : 'Earlier hearings have their outcome recorded.',
  );

  add(
    'courtroom',
    'Court hall known',
    h.courtroomId ? 'pass' : h.courtId ? 'warn' : 'fail',
    h.courtroomId ? `Court hall ${h.courtroom?.roomNumber ?? ''}`.trim() + '.' : h.courtId ? 'The court is set but not the court hall.' : 'No court or court hall is set.',
  );

  const p = f.parties.get(h.caseId) ?? { ours: 0, others: 0 };
  add(
    'parties',
    'Parties on record',
    p.ours && p.others ? 'pass' : 'warn',
    p.ours && p.others ? `${plural(p.ours, 'party', 'parties')} for the client, ${p.others} on the other side.` : 'Record both our client and the other side on the matter.',
  );

  const docs = f.documents.get(h.caseId) ?? 0;
  add('documents', 'Case papers in the file', docs ? 'pass' : 'warn', docs ? `${plural(docs, 'document')} on the matter.` : 'No documents are on the matter yet.');

  add('purpose', 'Purpose stated', h.purpose ? 'pass' : 'warn', h.purpose ? h.purpose : 'Say what the hearing is for (arguments, evidence, admission…).');

  const c = h.case.primaryClient;
  add(
    'clientContact',
    'Client reachable',
    c.email || c.phone ? 'pass' : 'warn',
    c.email || c.phone ? 'The client can be told the date and outcome.' : 'The client has no email or phone on record.',
  );

  const score = Math.round(checks.reduce((s, k) => s + (k.status === 'pass' ? k.weight : k.status === 'warn' ? k.weight / 2 : 0), 0));
  return {
    hearing: {
      id: h.id,
      startAt: h.startAt.toISOString(),
      endAt: h.endAt.toISOString(),
      hearingType: h.hearingType,
      purpose: h.purpose,
      case: { id: h.case.id, caseRef: h.case.caseRef, title: h.case.title },
      advocate,
      courtroom: h.courtroom?.roomNumber ?? null,
    },
    score,
    level: levelOf(score, checks.some((k) => k.critical && k.status === 'fail')),
    checks,
  };
}

async function score(actor: Actor, where: Prisma.HearingWhereInput): Promise<HearingReadinessDto[]> {
  return withTenant(actor.auth.organizationId, async (scope) => {
    const hearings = await preparationRepository.hearings(scope, { AND: [where, { case: caseAccessWhere(actor.auth) }] });
    if (!hearings.length) return [];
    const caseIds = [...new Set(hearings.map((h) => h.caseId))];
    const last = hearings.reduce((m, h) => (h.startAt > m ? h.startAt : m), hearings[0]!.startAt);
    const first = hearings.reduce((m, h) => (h.startAt < m ? h.startAt : m), hearings[0]!.startAt);
    const lastEnd = hearings.reduce((m, h) => (h.endAt > m ? h.endAt : m), hearings[0]!.endAt);
    const lawyers = [...new Set(hearings.map((h) => h.assignedLawyerId).filter((x): x is string => !!x))];
    const [tasks, dirs, unrecorded, advocateHearings, parties, documents] = await Promise.all([
      preparationRepository.openTasks(scope, caseIds, last),
      preparationRepository.openDirections(scope, caseIds, istDay(last)),
      preparationRepository.unrecordedHearings(scope, caseIds, new Date(Math.min(Date.now(), last.getTime()))),
      lawyers.length ? preparationRepository.advocateHearings(scope, lawyers, first, lastEnd) : Promise.resolve([]),
      preparationRepository.parties(scope, caseIds),
      preparationRepository.documents(scope, caseIds),
    ]);
    const partyMap = new Map<string, { ours: number; others: number }>();
    for (const r of parties) {
      const e = partyMap.get(r.caseId) ?? { ours: 0, others: 0 };
      if (r.isOurClient) e.ours += r._count._all;
      else e.others += r._count._all;
      partyMap.set(r.caseId, e);
    }
    const docMap = new Map(documents.filter((d) => d.caseId).map((d) => [d.caseId!, d._count._all]));
    return hearings.map((h) => {
      const hearingDay = istDay(h.startAt).getTime();
      return scoreHearing(h, {
        // Only what is due by this hearing counts against it.
        openTasks: new Map([...group(tasks)].map(([k, v]) => [k, v.filter((t) => !t.dueDate || t.dueDate <= h.startAt)])),
        directions: new Map([...group(dirs)].map(([k, v]) => [k, v.filter((d) => !d.dueDate || d.dueDate.getTime() <= hearingDay)])),
        unrecorded: group(unrecorded),
        advocateHearings,
        parties: partyMap,
        documents: docMap,
      });
    });
  });
}

export const preparationService = {
  /** Scheduled hearings from now to `days` ahead (IST), lowest score first. */
  list: async (actor: Actor, q: ReadinessListQuery) => {
    const now = new Date();
    const until = new Date(istToday(now).getTime() + (q.days + 1) * DAY - IST_MS);
    const rows = await score(actor, {
      status: 'SCHEDULED',
      startAt: { gte: new Date(now.getTime() - 2 * 3_600_000), lt: until },
      ...(q.caseId ? { caseId: q.caseId } : {}),
      ...(q.mine ? { assignedLawyerId: lawyerOf(actor.auth) } : {}),
    });
    const order: Record<ReadinessLevel, number> = { AT_RISK: 0, NEEDS_WORK: 1, READY: 2 };
    rows.sort((a, b) => order[a.level] - order[b.level] || a.hearing.startAt.localeCompare(b.hearing.startAt));
    return {
      data: rows,
      meta: {
        days: q.days,
        counts: { READY: rows.filter((r) => r.level === 'READY').length, NEEDS_WORK: rows.filter((r) => r.level === 'NEEDS_WORK').length, AT_RISK: rows.filter((r) => r.level === 'AT_RISK').length },
      },
    };
  },

  get: async (actor: Actor, id: string) => {
    const [row] = await score(actor, { id });
    if (!row) throw notFound('Hearing');
    return row;
  },
};

const NO_LAWYER = '00000000-0000-0000-0000-000000000000';
const lawyerOf = (auth: MemberAuth) => auth.lawyerProfileId ?? NO_LAWYER;
