import { findDates } from './dates';

/**
 * Finds court directions in the text of an order ("Reply be filed within four weeks", "List on
 * 12.03.2027", "deposit Rs. 50,000 on or before 15th February 2027") and proposes a due date for each.
 * Deterministic rules only: no AI, nothing guessed. Every proposal carries the exact sentence it came
 * from, and a time limit counted from something other than the order date ("from receipt",
 * "thereafter") is never turned into a date.
 */

export type DirectionKind = 'COURT_DIRECTION' | 'FILING' | 'DEPOSIT' | 'SERVICE' | 'HEARING_DATE';
export type DirectionConfidence = 'HIGH' | 'MEDIUM' | 'LOW';

export interface PageText {
  pageNumber: number;
  /** DOCX/TXT sections are numbered instead of paged. */
  pageIsSection: boolean;
  text: string;
}

export interface DirectionProposal {
  /** Stable within one extraction: page and offset of the sentence. */
  key: string;
  kind: DirectionKind;
  title: string;
  /** YYYY-MM-DD, or null with `dueDateReason`. */
  dueDate: string | null;
  dueDateReason: string | null;
  /** How the date was found: written in the order, counted from the order date, or none. */
  basis: 'EXPLICIT_DATE' | 'COMPUTED' | 'NONE';
  confidence: DirectionConfidence;
  source: { pageNumber: number; pageIsSection: boolean; start: number; end: number; sentence: string };
}

export interface OrderDateFinding {
  /** YYYY-MM-DD, or null when the order does not say "dated …". */
  iso: string | null;
  source: 'TEXT' | 'USER' | 'NONE';
  pageNumber: number | null;
}

export interface DirectionsResult {
  orderDate: OrderDateFinding;
  proposals: DirectionProposal[];
}

/** Most proposals returned for one document. */
export const MAX_PROPOSALS = 60;

// ----------------------------------------------------------------------------- Sentences

/** Words before a full stop that do not end a sentence. Single letters (initials, "C.P.C.") are covered separately. */
const ABBREVIATIONS = new Set([
  'rs',
  'no',
  'nos',
  'mr',
  'mrs',
  'ms',
  'dr',
  'sh',
  'shri',
  'smt',
  'hon',
  'honble',
  'ld',
  'vs',
  'viz',
  'etc',
  'ltd',
  'pvt',
  'co',
  'sec',
  'secs',
  'art',
  'arts',
  'cl',
  'para',
  'paras',
  'dt',
  'dtd',
  'inc',
  'adv',
  'sr',
  'jr',
  'st',
  'govt',
  'misc',
  'appl',
  'crl',
  'civ',
  'w.p',
  'wp',
  'ia',
  'i.a',
  'r',
  'o',
  'u/s',
  'approx',
  'resp',
  'pet',
  'ref',
  'annex',
  'exh',
  'ex',
  'pg',
  'pp',
]);

export interface Span {
  start: number;
  end: number;
}

/**
 * Splits text into clauses: at a sentence end (".", "!", "?", "।", ";", a blank line), never at the
 * dot inside "12.01.2027", "Rs. 500", "No. 2" or "C.P.C.". A single line break is treated as a space
 * (PDF text wraps lines mid-sentence).
 */
export function clauses(text: string): Span[] {
  const out: Span[] = [];
  let start = 0;
  const push = (end: number) => {
    const raw = text.slice(start, end);
    const lead = raw.length - raw.trimStart().length;
    const body = raw.trim();
    if (body.length >= 3) out.push({ start: start + lead, end: start + lead + body.length });
    start = end;
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    const next = text[i + 1] ?? '';
    if (ch === '\n' && next === '\n') {
      push(i);
      continue;
    }
    if (ch === ';' || ch === '!' || ch === '?' || ch === '।') {
      push(i + 1);
      continue;
    }
    if (ch === '.') {
      if (next && !/\s/.test(next)) continue; // 12.01.2027, C.P.C, 3.5
      const word =
        /([\p{L}/.]+)$/u
          .exec(text.slice(Math.max(0, i - 12), i))?.[1]
          ?.toLowerCase()
          .replace(/^\.+/, '') ?? '';
      // Initials, known abbreviations and dotted acronyms (C.P.C., Cr.P.C.) do not end a sentence.
      if (word.length === 1 || word.includes('.') || ABBREVIATIONS.has(word)) continue;
      push(i + 1);
    }
  }
  push(text.length);
  return out;
}

// ----------------------------------------------------------------------------- Time limits

const NUMBER_WORDS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  eighteen: 18,
  twenty: 20,
  thirty: 30,
  forty: 40,
  'forty-five': 45,
  'forty five': 45,
  sixty: 60,
  ninety: 90,
};
const NUMBER = `(\\d{1,3}|${Object.keys(NUMBER_WORDS)
  .sort((a, b) => b.length - a.length)
  .join('|')})`;
/** "within four weeks", "within 4 (four) weeks", "within a period of 30 days", "within a fortnight". */
const WITHIN = new RegExp(
  `\\bwithin\\s+(?:a\\s+period\\s+of\\s+)?${NUMBER}\\s*(?:\\(\\s*[\\w\\s-]{1,15}\\)\\s*)?(days?|weeks?|months?|fortnights?)\\b`,
  'i',
);
/** A time limit counted from an event whose date the order does not give. */
const RELATIVE_TO_EVENT =
  /\b(?:thereafter|from\s+(?:the\s+(?:date\s+of\s+)?)?(?:receipt|service|filing|communication|supply|production|uploading)|of\s+(?:the\s+)?(?:receipt|service)|after\s+(?:receipt|service|filing))\b/i;

export function parseNumber(raw: string): number | null {
  const k = raw.toLowerCase().replace(/\s+/g, ' ');
  if (/^\d+$/.test(k)) return Number(k);
  return NUMBER_WORDS[k] ?? null;
}

export function addPeriod(iso: string, n: number, unit: 'day' | 'week' | 'month'): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (unit === 'day') d.setUTCDate(d.getUTCDate() + n);
  else if (unit === 'week') d.setUTCDate(d.getUTCDate() + 7 * n);
  else {
    // Calendar months; a day that does not exist in the target month falls back to its last day.
    const day = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + n);
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, last));
  }
  return d.toISOString().slice(0, 10);
}

// ----------------------------------------------------------------------------- Kinds and titles

const HEARING_TRIGGER =
  /\b(?:next\s+date(?:\s+of\s+hearing)?|re-?list(?:ed)?|list(?:ed)?(?:\s+(?:again|the\s+matter|this\s+matter|the\s+case|for\s+\w+(?:\s+\w+)?))?\s+on|put\s+up\s+(?:on|for)|returnable\s+(?:on|by)|(?:stands?\s+)?adjourned\s+to|fixed\s+for\s+\w+(?:\s+\w+)?\s+on|to\s+come\s+up\s+on|posted\s+(?:to|on))\b/i;
const FILING_DOCS =
  'reply|rejoinder|replication|written\\s+statements?|counter[-\\s]?affidavits?|additional\\s+affidavits?|affidavits?|objections?|written\\s+submissions?|written\\s+arguments?|synopsis|status\\s+report|compliance\\s+report|list\\s+of\\s+(?:dates|documents|witnesses)|documents?|vakalatnama|memo\\s+of\\s+appearance|response|paper\\s*book|compilation|translations?|application|counter';
const FILING = new RegExp(
  `\\b(?:file|filed|filing|place\\s+on\\s+record|placed\\s+on\\s+record|submit|submitted)\\b[^.]*?\\b(${FILING_DOCS})\\b|\\b(${FILING_DOCS})\\b[^.]*?\\b(?:be|to\\s+be|shall\\s+be|may\\s+be)\\s+(?:filed|placed\\s+on\\s+record|submitted)\\b`,
  'i',
);
const DEPOSIT = /\bdeposit(?:ed|s|ing)?\b/i;
const SERVICE =
  /\b(?:serve[ds]?|service\s+(?:be|of|to|upon|on|shall)|effect\s+service|issue\s+(?:fresh\s+)?notice|notice\s+(?:be|to\s+be|shall\s+be)\s+issued|dasti|process\s+fee|steps\s+for\s+service|summons\s+(?:be|to\s+be)\s+issued)\b/i;
/** Words that make a clause a direction to someone (and not a narration of the record). */
const DIRECTIVE =
  /\b(?:shall|directed|direct|is\s+to|are\s+to|be\s+(?:filed|served|deposited|issued|placed|listed|paid|produced|complied)|to\s+(?:file|serve|deposit|pay|produce|comply|appear|remain\s+present)|on\s+or\s+before|within|list(?:ed)?|returnable|next\s+date|adjourned|liberty)\b/i;
const PARTY =
  /\b(petitioners?|respondents?(?:\s+no\.?\s*\d+)?|plaintiffs?|defendants?(?:\s+no\.?\s*\d+)?|appellants?|applicants?|complainants?|accused|opposite\s+part(?:y|ies)|non-applicants?|the\s+state|claimants?)\b/i;
const AMOUNT = /(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)(?:\s*\/-)?/i;

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const tidy = (s: string) => s.replace(/\s+/g, ' ').trim();

/** "Rejoinder, if any, within two weeks thereafter": a clause that starts with the document to file. */
const LEADING_DOC = new RegExp(`^\\W*(?:and\\s+|the\\s+)?(${FILING_DOCS})\\b`, 'i');

function kindOf(clause: string, hasDate: boolean): DirectionKind | null {
  if (hasDate && HEARING_TRIGGER.test(clause)) return 'HEARING_DATE';
  if (FILING.test(clause) || (LEADING_DOC.test(clause) && /\bwithin\b|\bon\s+or\s+before\b/i.test(clause)))
    return 'FILING';
  if (DEPOSIT.test(clause)) return 'DEPOSIT';
  if (SERVICE.test(clause)) return 'SERVICE';
  if (DIRECTIVE.test(clause)) return 'COURT_DIRECTION';
  return null;
}

function titleOf(kind: DirectionKind, clause: string): string {
  const party = PARTY.exec(clause)?.[1];
  const who = party ? ` — ${cap(tidy(party).toLowerCase())}` : '';
  switch (kind) {
    case 'HEARING_DATE':
      return 'Next date of hearing';
    case 'FILING': {
      const m = FILING.exec(clause) ?? LEADING_DOC.exec(clause);
      const what = tidy((m?.[1] ?? m?.[2] ?? 'document').toLowerCase());
      return `File ${what}${who}`;
    }
    case 'DEPOSIT': {
      const amount = AMOUNT.exec(clause);
      return `Deposit${amount ? ` Rs. ${amount[1]}` : ''}${who}`;
    }
    case 'SERVICE':
      return `Effect service${who}`;
    default: {
      const t = tidy(clause).replace(/^[\d().\s]+/, '');
      return `Comply: ${t.length > 120 ? `${t.slice(0, 117).trimEnd()}…` : t}`;
    }
  }
}

// ----------------------------------------------------------------------------- Order date

const DATED_BEFORE =
  /\b(?:dated|date\s+of\s+(?:the\s+)?order|order\s+dated|order\s+date|dt\.?|dtd\.?|date\s*[:-])\s*[:\-–]?\s*$/i;

/** The date the order was made: a date written right after "dated", "order dated" or "Date:". First one wins. */
export function findOrderDate(pages: PageText[], now = new Date()): OrderDateFinding {
  for (const p of pages) {
    for (const d of findDates(p.text, now)) {
      if (DATED_BEFORE.test(p.text.slice(Math.max(0, d.start - 30), d.start)))
        return { iso: d.iso, source: 'TEXT', pageNumber: p.pageNumber };
    }
  }
  return { iso: null, source: 'NONE', pageNumber: null };
}

// ----------------------------------------------------------------------------- Extraction

/** Prepositions that make a date a deadline or a listing date. */
const DUE_BEFORE =
  /(?:on\s+or\s+before|by|before|on|till|until|upto|up\s+to|for|to|latest\s+by|not\s+later\s+than)\s*[:,]?\s*$/i;

export function extractDirections(
  pages: PageText[],
  opts: { orderDate?: string | null; now?: Date } = {},
): DirectionsResult {
  const now = opts.now ?? new Date();
  const found = findOrderDate(pages, now);
  const orderDate: OrderDateFinding = opts.orderDate
    ? { iso: opts.orderDate, source: 'USER', pageNumber: null }
    : found;
  const proposals: DirectionProposal[] = [];
  const seen = new Set<string>();

  for (const page of pages) {
    for (const span of clauses(page.text)) {
      const raw = page.text.slice(span.start, span.end);
      const sentence = tidy(raw);
      // Dates in the clause, without the order's own date ("order dated 12.01.2027").
      const dates = findDates(raw, now).filter(
        (d) => !DATED_BEFORE.test(raw.slice(Math.max(0, d.start - 30), d.start)),
      );
      const within = WITHIN.exec(raw);
      const kind = kindOf(raw, dates.length > 0);
      if (!kind) continue;
      // A clause becomes a proposal when it has a time element, or is a filing/deposit/service direction.
      const timed = dates.length > 0 || !!within || /\bon\s+or\s+before\b/i.test(raw);
      if (!timed && (kind === 'COURT_DIRECTION' || !DIRECTIVE.test(raw))) continue;

      let dueDate: string | null = null;
      let reason: string | null = null;
      let basis: DirectionProposal['basis'] = 'NONE';
      const candidate =
        dates.find((d) => DUE_BEFORE.test(raw.slice(Math.max(0, d.start - 25), d.start))) ??
        (kind === 'HEARING_DATE' ? dates[0] : undefined);
      // A date before the order itself is history ("was directed on …"), not a deadline.
      const explicit =
        candidate && (!orderDate.iso || candidate.iso >= orderDate.iso) ? candidate : undefined;
      if (explicit) {
        dueDate = explicit.iso;
        basis = 'EXPLICIT_DATE';
        if (explicit.dayFirstAssumed) reason = 'Read as day-month-year (Indian format).';
      } else if (within) {
        if (RELATIVE_TO_EVENT.test(raw)) {
          reason =
            'The time runs from an event whose date the order does not give (receipt, service, an earlier step). Enter the due date.';
        } else if (!orderDate.iso) {
          reason =
            'The order date was not found. Enter the date of the order to compute the due date, or enter the due date.';
        } else {
          const n = parseNumber(within[1]!);
          const unit = within[2]!.toLowerCase();
          if (n === null || n <= 0) reason = 'The time limit could not be read. Enter the due date.';
          else {
            dueDate = unit.startsWith('fortnight')
              ? addPeriod(orderDate.iso, 14 * n, 'day')
              : addPeriod(
                  orderDate.iso,
                  n,
                  unit.startsWith('week') ? 'week' : unit.startsWith('month') ? 'month' : 'day',
                );
            basis = 'COMPUTED';
            reason = `Counted from the order date ${orderDate.iso} (${tidy(within[0])}). Check it against the order.`;
          }
        }
      } else if (candidate) {
        reason = `The date ${candidate.iso} is before the order date ${orderDate.iso}. Enter the due date.`;
      } else if (dates.length) {
        // A date that is not clearly a deadline ("the notice of 05.01.2027"): show it, do not use it.
        reason = `The order mentions ${dates.map((d) => d.iso).join(', ')} but not as a deadline. Enter the due date.`;
      } else {
        reason = 'No date or time limit is stated. Enter the due date if there is one.';
      }

      const title = titleOf(kind, raw).slice(0, 300);
      const dedupe = `${kind}|${title.toLowerCase()}|${dueDate ?? ''}`;
      if (seen.has(dedupe)) continue;
      seen.add(dedupe);
      proposals.push({
        key: `p${page.pageNumber}-${span.start}`,
        kind,
        title,
        dueDate,
        dueDateReason: reason,
        basis,
        confidence: basis === 'EXPLICIT_DATE' ? 'HIGH' : basis === 'COMPUTED' ? 'MEDIUM' : 'LOW',
        source: {
          pageNumber: page.pageNumber,
          pageIsSection: page.pageIsSection,
          start: span.start,
          end: span.end,
          sentence: sentence.length > 600 ? `${sentence.slice(0, 597)}…` : sentence,
        },
      });
      if (proposals.length >= MAX_PROPOSALS) return { orderDate, proposals };
    }
  }
  return { orderDate, proposals };
}
