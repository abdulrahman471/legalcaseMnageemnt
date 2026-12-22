import type { PartyRole } from '@prisma/client';
import { withTenant } from '../../shared/db/prisma';
import type { Actor } from '../../shared/http/context';
import { auditService } from '../audit/audit.service';
import { caseAccessWhere } from '../cases/cases.service';
import { conflictsRepository } from './conflicts.repository';
import type {
  ConflictCheckDto,
  ConflictMatchDto,
  ConflictNameResultDto,
  ConflictRisk,
  ConflictSide,
  MatchLevel,
} from './conflicts.types';
import type { ConflictCheckBody } from './conflicts.validation';

/**
 * Conflict-of-interest search over the firm's own records: clients, their contact people and the
 * parties of every matter. It is a search aid for the advocate's own judgment — it never decides
 * whether a matter may be accepted.
 */

export const CONFLICT_DISCLAIMER =
  "Search aid only. It compares names with this firm's own clients, contacts and matter parties; it does not search courts, " +
  'other firms or the internet, and it can miss spelling variants or aliases. An advocate must review every match before ' +
  "the matter is accepted (the advocate's duty to the client, Bar Council of India Rules, Part VI, Chapter II).";

/** Honorifics and company suffixes that say nothing about who the person is. */
const NOISE = new Set([
  'm', 's', 'mr', 'mrs', 'ms', 'miss', 'smt', 'shri', 'sri', 'shrimati', 'kumari', 'km', 'dr', 'adv', 'advocate',
  'the', 'and', 'of', 'pvt', 'private', 'ltd', 'limited', 'llp', 'inc', 'co', 'company', 'corp', 'corporation',
  'o', 'late',
]);
/** Very common Indian name parts: never enough on their own to fetch or to match. */
const COMMON = new Set([
  'kumar', 'singh', 'sharma', 'devi', 'kumari', 'lal', 'prasad', 'das', 'rao', 'reddy', 'patel', 'shah', 'khan',
  'gupta', 'verma', 'yadav', 'mohammed', 'mohd', 'md', 'india', 'indian', 'bharat', 'enterprises', 'traders',
  'industries', 'services', 'solutions', 'group', 'associates', 'bank', 'trust', 'society', 'state', 'union',
]);
const MAX_MATCHES_PER_NAME = 25;

export interface NameParts {
  core: string[];
  initials: string[];
}

export function nameParts(raw: string): NameParts {
  const words = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter(Boolean);
  const core = [...new Set(words.filter((w) => w.length > 1 && !NOISE.has(w)))];
  const initials = words.filter((w) => w.length === 1 && w !== 'm' && w !== 's' && w !== 'o');
  return { core, initials };
}

/** Optimal-string-alignment distance, capped: we only care whether it is 0, 1 or more. */
function closeSpelling(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, d[i - 2]![j - 2]! + 1);
      d[i]![j] = v;
    }
  }
  return d[a.length]![b.length]! <= 1;
}

/** Compares two names; null when they are not worth showing. */
export function compareNames(a: NameParts, b: NameParts): { level: MatchLevel; score: number } | null {
  if (!a.core.length || !b.core.length) return null;
  const used = new Set<number>();
  let shared = 0;
  let distinctive = 0;
  for (const t of a.core) {
    const k = b.core.findIndex((u, i) => !used.has(i) && closeSpelling(t, u));
    if (k >= 0) {
      used.add(k);
      shared++;
      if (!COMMON.has(t)) distinctive++;
    }
  }
  if (!shared) return null;
  const score = Math.round((200 * shared) / (a.core.length + b.core.length));
  const same = shared === a.core.length && shared === b.core.length;
  if (same && a.core.join(' ') === b.core.join(' ')) return { level: 'EXACT', score: 100 };
  if (same) return { level: 'STRONG', score: Math.max(score, 95) };
  const smaller = Math.min(a.core.length, b.core.length);
  // "Ravi Shankar Iyer" ⊇ "Ravi Iyer": every word of the shorter name is in the longer one.
  if (shared === smaller && smaller >= 2 && distinctive >= 1) return { level: 'STRONG', score };
  if (shared >= 2 && distinctive >= 1) return { level: 'POSSIBLE', score };
  // One distinctive shared word, and the rest of the shorter name is initials that fit: "A. K. Sharma".
  const leftover = b.core.filter((_, i) => !used.has(i)).map((w) => w[0]);
  const initialsFit = a.initials.length > 0 && a.initials.every((c) => leftover.includes(c));
  if (shared === 1 && (distinctive === 1 || initialsFit) && (smaller === 1 || initialsFit)) {
    return { level: 'POSSIBLE', score: Math.min(score, 70) };
  }
  return null;
}

/** Words worth fetching candidates by: the distinctive ones, or all of them if none is. */
export function searchTokens(p: NameParts): string[] {
  const long = p.core.filter((t) => t.length >= 3);
  const distinctive = long.filter((t) => !COMMON.has(t));
  return (distinctive.length ? distinctive : long.length ? long : p.core).slice(0, 6);
}

const ADVERSE_ROLES = new Set<PartyRole>([
  'PETITIONER', 'RESPONDENT', 'PLAINTIFF', 'DEFENDANT', 'APPELLANT', 'COMPLAINANT', 'ACCUSED', 'INTERVENOR',
]);
const RISK_ORDER: Record<ConflictRisk, number> = { CONFLICT: 0, REVIEW: 1, CLEAR: 2 };
const LEVEL_ORDER: Record<MatchLevel, number> = { EXACT: 0, STRONG: 1, POSSIBLE: 2 };
const worst = (risks: ConflictRisk[]): ConflictRisk => risks.reduce<ConflictRisk>((w, r) => (RISK_ORDER[r] < RISK_ORDER[w] ? r : w), 'CLEAR');

/** Rates one match. A conflict needs a close match; a similar name is always "review". */
function rate(side: ConflictSide, level: MatchLevel, kind: 'client' | 'adverse' | 'other', where: string): Pick<ConflictMatchDto, 'risk' | 'reason'> {
  const similar = level === 'POSSIBLE' ? 'Similar name. ' : '';
  let conflict = false;
  let reason: string;
  if (kind === 'client') {
    conflict = side === 'OPPOSING';
    reason = conflict
      ? `Is or was the firm's client${where} — acting against them needs review.`
      : `Already known to the firm as a client${where}.`;
  } else if (kind === 'adverse') {
    conflict = side === 'CLIENT';
    reason = conflict
      ? `Was on the other side${where} — the firm acted against them.`
      : `Already a party on the other side${where}.`;
  } else {
    reason = `Appears${where} (not as a client or a contesting party).`;
  }
  return { risk: conflict && level !== 'POSSIBLE' ? 'CONFLICT' : 'REVIEW', reason: similar + reason };
}

export const conflictsService = {
  check: (actor: Actor, body: ConflictCheckBody) =>
    withTenant(actor.auth.organizationId, async (scope): Promise<ConflictCheckDto> => {
      const queries = body.names.map((n) => ({ ...n, parts: nameParts(n.name) }));
      const tokens = [...new Set(queries.flatMap((q) => searchTokens(q.parts)))];
      const [clients, contacts, parties] = tokens.length
        ? await Promise.all([
            conflictsRepository.clients(scope, tokens, body.excludeClientId),
            conflictsRepository.contacts(scope, tokens, body.excludeClientId),
            conflictsRepository.parties(scope, tokens, body.excludeCaseId),
          ])
        : [[], [], []];
      const open = await conflictsRepository.accessibleCaseIds(
        scope,
        [...new Set(parties.map((p) => p.case.id))],
        caseAccessWhere(actor.auth),
      );
      const clientParts = clients.map((c) => ({ row: c, parts: nameParts(c.name) }));
      const contactParts = contacts.map((c) => ({ row: c, parts: nameParts(c.name) }));
      const partyParts = parties.map((p) => ({ row: p, parts: nameParts(p.name) }));

      const results: ConflictNameResultDto[] = queries.map((q) => {
        const matches: ConflictMatchDto[] = [];
        for (const { row, parts } of clientParts) {
          const m = compareNames(q.parts, parts);
          if (!m) continue;
          const archived = row.status === 'INACTIVE' ? ' (former client)' : '';
          matches.push({
            source: 'CLIENT', matchedName: row.name, ...m, ...rate(q.side, m.level, 'client', archived),
            client: { id: row.id, name: row.name, status: row.status }, case: null, restricted: false, partyRole: null, ourSide: true,
          });
        }
        for (const { row, parts } of contactParts) {
          const m = compareNames(q.parts, parts);
          if (!m) continue;
          matches.push({
            source: 'CLIENT_CONTACT', matchedName: row.name, ...m,
            ...rate(q.side, m.level, 'client', ` as a contact person of ${row.client.name}`),
            client: { id: row.client.id, name: row.client.name, status: row.client.status }, case: null, restricted: false, partyRole: null, ourSide: true,
          });
        }
        for (const { row, parts } of partyParts) {
          const m = compareNames(q.parts, parts);
          if (!m) continue;
          const visible = open.has(row.case.id);
          const kind = row.isOurClient ? 'client' : ADVERSE_ROLES.has(row.partyRole) ? 'adverse' : 'other';
          const where = visible ? ` in ${row.case.caseRef}` : ' in a matter you are not assigned to';
          matches.push({
            source: 'CASE_PARTY', matchedName: row.name, ...m, ...rate(q.side, m.level, kind, where),
            client: visible ? { ...row.case.primaryClient } : null,
            case: visible ? { id: row.case.id, caseRef: row.case.caseRef, title: row.case.title, status: row.case.status } : null,
            restricted: !visible,
            partyRole: row.partyRole,
            ourSide: row.isOurClient,
          });
        }
        matches.sort((a, b) => RISK_ORDER[a.risk] - RISK_ORDER[b.risk] || LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level] || b.score - a.score);
        return { name: q.name, side: q.side, risk: worst(matches.map((m) => m.risk)), matches: matches.slice(0, MAX_MATCHES_PER_NAME) };
      });

      const risk = worst(results.map((r) => r.risk));
      await auditService.record(scope, actor, {
        action: 'conflict.check',
        resourceType: 'ConflictCheck',
        resourceId: body.excludeCaseId ?? body.excludeClientId ?? null,
        metadata: {
          searched: results.map((r) => ({ name: r.name, side: r.side, risk: r.risk, matches: r.matches.length })),
          risk,
        },
      });
      return { risk, checkedAt: new Date().toISOString(), results, disclaimer: CONFLICT_DISCLAIMER };
    }),
};
