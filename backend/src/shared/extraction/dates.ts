/**
 * Finds calendar dates written in legal text, the way they are written in Indian practice:
 * "12.03.2024", "12/03/2024", "12-03-2024" (day first), "12th March 2024", "12 Mar, 2024",
 * "12th day of March, 2024" and "March 12, 2024". Deterministic: no AI, no guessing of missing years.
 */

export interface DateMention {
  /** YYYY-MM-DD */
  iso: string;
  /** Where the date text starts and ends in the input. */
  start: number;
  end: number;
  /** Numeric date whose day and month could both be months (03.04.2024): read day-first by convention. */
  dayFirstAssumed: boolean;
}

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6,
  jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11,
  dec: 12, december: 12,
};
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const ORD = '(?:st|nd|rd|th)?';

const PATTERNS: { re: RegExp; parts: (m: RegExpExecArray) => [number, number, number, boolean] }[] = [
  {
    // 12.03.2024 / 12/03/2024 / 12-03-2024 (the same separator twice)
    re: /(?<![\d./-])(\d{1,2})([./-])(\d{1,2})\2(\d{4})(?![\d./-]?\d)/g,
    parts: (m) => [+m[4]!, +m[3]!, +m[1]!, +m[1]! <= 12 && +m[3]! <= 12 && m[1] !== m[3]],
  },
  {
    // 12th March 2024, 12 Mar, 2024, 12th day of March, 2024
    re: new RegExp(`(?<![\\p{L}\\d])(\\d{1,2})${ORD}\\s+(?:day\\s+of\\s+)?${MONTH}\\.?,?\\s+(\\d{4})(?!\\d)`, 'giu'),
    parts: (m) => [+m[3]!, MONTHS[m[2]!.toLowerCase()]!, +m[1]!, false],
  },
  {
    // March 12, 2024 / Mar 12th 2024
    re: new RegExp(`(?<![\\p{L}])${MONTH}\\.?\\s+(\\d{1,2})${ORD},?\\s+(\\d{4})(?!\\d)`, 'giu'),
    parts: (m) => [+m[3]!, MONTHS[m[1]!.toLowerCase()]!, +m[2]!, false],
  },
];

const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

export function findDates(text: string, now = new Date()): DateMention[] {
  const maxYear = now.getUTCFullYear() + 10;
  const found: DateMention[] = [];
  for (const { re, parts } of PATTERNS) {
    re.lastIndex = 0;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      const [year, month, day, dayFirstAssumed] = parts(m);
      if (year < 1950 || year > maxYear || month < 1 || month > 12 || day < 1 || day > daysIn(year, month)) continue;
      const start = m.index;
      const end = m.index + m[0].length;
      if (found.some((f) => start < f.end && end > f.start)) continue; // already matched by an earlier pattern
      const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      found.push({ iso, start, end, dayFirstAssumed });
    }
  }
  return found.sort((a, b) => a.start - b.start);
}

/** The sentence (or line) around a position, at most about `max` characters, with "…" where cut. */
export function sentenceAround(text: string, start: number, end: number, max = 260): string {
  const boundary = /[.!?।\n]/;
  let from = start;
  while (from > 0 && start - from < max / 2 && !boundary.test(text[from - 1]!)) from--;
  let to = end;
  while (to < text.length && to - end < max / 2 && !boundary.test(text[to]!)) to++;
  if (to < text.length && boundary.test(text[to]!) && text[to] !== '\n') to++;
  const cutStart = from > 0 && !boundary.test(text[from - 1]!);
  const cutEnd = to < text.length && !boundary.test(text[to - 1]!);
  const body = text.slice(from, to).replace(/\s+/g, ' ').trim();
  return `${cutStart ? '…' : ''}${body}${cutEnd ? '…' : ''}`;
}
