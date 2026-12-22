import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Firm-facing dates are always shown in Indian Standard Time, whatever the device timezone. */
export const TZ = 'Asia/Kolkata';

const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-IN', { timeZone: TZ, ...opts });
const DATE = fmt({ day: 'numeric', month: 'short', year: 'numeric' });
const DATE_TIME = fmt({ day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true });
const TIME = fmt({ hour: 'numeric', minute: '2-digit', hour12: true });
const WEEKDAY = fmt({ weekday: 'short', day: 'numeric', month: 'short' });
const FULL_DATE = fmt({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const YMD = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const HM = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });

type DateLike = string | number | Date | null | undefined;
const toDate = (d: DateLike) => (d === null || d === undefined || d === '' ? null : new Date(d));

export const formatDate = (d: DateLike, empty = '—') => (toDate(d) ? DATE.format(toDate(d)!) : empty);
export const formatDateTime = (d: DateLike, empty = '—') => (toDate(d) ? DATE_TIME.format(toDate(d)!) : empty);
export const formatTime = (d: DateLike) => (toDate(d) ? TIME.format(toDate(d)!) : '');
export const formatWeekday = (d: DateLike) => (toDate(d) ? WEEKDAY.format(toDate(d)!) : '');
/** "Thu, 31 Dec 2026" — weekday with the full date (use instead of weekday + formatDate). */
export const formatFullDate = (d: DateLike) => (toDate(d) ? FULL_DATE.format(toDate(d)!) : '');
/** yyyy-mm-dd of the IST calendar day. */
export const istDay = (d: DateLike) => (toDate(d) ? YMD.format(toDate(d)!) : '');

/** <input type="datetime-local"> value (IST wall-clock) ⇄ ISO instant. */
export const toIstInput = (d: DateLike) => (toDate(d) ? `${YMD.format(toDate(d)!)}T${HM.format(toDate(d)!)}` : '');
export const fromIstInput = (v: string) => (v ? new Date(`${v.length === 16 ? `${v}:00` : v}+05:30`).toISOString() : null);
/** <input type="date"> value ⇄ ISO (midnight IST). */
export const toDateInput = (d: DateLike) => (toDate(d) ? YMD.format(toDate(d)!) : '');
export const fromDateInput = (v: string) => (v ? new Date(`${v}T00:00:00+05:30`).toISOString() : null);

export function relativeTime(d: DateLike): string {
  const date = toDate(d);
  if (!date) return '';
  const diff = (date.getTime() - Date.now()) / 1000;
  const abs = Math.abs(diff);
  const rtf = new Intl.RelativeTimeFormat('en-IN', { numeric: 'auto' });
  if (abs < 60) return rtf.format(Math.round(diff), 'second');
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  if (abs < 86400 * 30) return rtf.format(Math.round(diff / 86400), 'day');
  return formatDate(date);
}

/** Whole IST calendar days from today to d (negative = past). */
export function daysFromToday(d: DateLike): number | null {
  const date = toDate(d);
  if (!date) return null;
  const a = new Date(`${istDay(date)}T00:00:00+05:30`).getTime();
  const b = new Date(`${istDay(new Date())}T00:00:00+05:30`).getTime();
  return Math.round((a - b) / 86400000);
}

export const formatBytes = (n: number) =>
  n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB`;

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');

/** Removes empty strings so optional fields are sent as "not provided". */
export function compact<T extends Record<string, unknown>>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v !== undefined)) as Partial<T>;
}
