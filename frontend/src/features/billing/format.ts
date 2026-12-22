import { formatINR, isMoney, toPaise } from '@lexflow/shared';
import { ApiError, errorMessage } from '@/lib/api';
import { formatDate, istDay } from '@/lib/utils';

/**
 * Display helpers for money, calendar days and durations. The API is the authority on every
 * amount; the web app only formats what it is given (and previews a line's amount while typing).
 */

/** "1234.50" (or "-12.00") from the API → integer paise. */
export function wireToPaise(s: string | null | undefined): number {
  if (!s) return 0;
  const neg = s.startsWith('-');
  const v = toPaise(neg ? s.slice(1) : s);
  return neg ? -v : v;
}

/** "1234.50" → "₹1,234.50" (Indian digit grouping). */
export const inr = (s: string | null | undefined, empty = '—'): string => (s === null || s === undefined ? empty : formatINR(wireToPaise(s)));

/** True when a wire amount is more than zero. */
export const positive = (s: string | null | undefined): boolean => wireToPaise(s) > 0;

/** A DATE column ("2026-12-23") shown as an Indian calendar day ("23 Dec 2026"). */
export const formatDay = (ymd: string | null | undefined, empty = '—'): string => (ymd ? formatDate(`${ymd}T00:00:00+05:30`, empty) : empty);

/** Today's calendar day in India (YYYY-MM-DD), for date inputs. */
export const todayIst = (): string => istDay(new Date());

/** 90 → "1:30" (hours:minutes). */
export const formatHm = (minutes: number): string => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;

/** 90 → "1 h 30 min". */
export function durationLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/**
 * What a member types for time spent → whole minutes. Accepts minutes ("90"), hours and minutes
 * ("1:30"), or decimal hours ("1.5h", "1.25 h"). Returns null for anything else.
 */
export function parseDuration(text: string): number | null {
  const s = text.trim().toLowerCase();
  if (/^\d{1,4}$/.test(s)) return Number(s);
  const hm = /^(\d{1,2}):([0-5]\d)$/.exec(s);
  if (hm) return Number(hm[1]) * 60 + Number(hm[2]);
  const h = /^(\d{1,2}(?:\.\d{1,2})?)\s*h(?:rs?|ours?)?$/.exec(s);
  if (h) return Math.round(Number(h[1]) * 60);
  return null;
}

/** What a member types for an amount ("1,500", "₹ 2500.5") → the wire format ("1500", "2500.5"), or null. */
export function normaliseAmount(text: string): string | null {
  const s = text.replace(/[₹,\s]/g, '');
  if (!s) return null;
  return isMoney(s) ? s : null;
}

/** "1.00" → "1", "1.50" → "1.5" (quantities and GST rates). */
export const trimDecimal = (s: string | number): string => String(Number(s));

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function below100(n: number): string {
  if (n < 20) return ONES[n]!;
  const t = TENS[Math.floor(n / 10)]!;
  return n % 10 ? `${t}-${ONES[n % 10]}` : t;
}

function below1000(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  return [h ? `${ONES[h]} Hundred` : '', r ? below100(r) : ''].filter(Boolean).join(' ');
}

/** Indian system: crore, lakh, thousand. 12345678 → "One Crore Twenty-Three Lakh Forty-Five Thousand Six Hundred Seventy-Eight". */
function integerInWords(n: number): string {
  if (n === 0) return 'Zero';
  const parts: string[] = [];
  const crore = Math.floor(n / 10_000_000);
  const lakh = Math.floor((n % 10_000_000) / 100_000);
  const thousand = Math.floor((n % 100_000) / 1000);
  const rest = n % 1000;
  if (crore) parts.push(`${integerInWords(crore)} Crore`);
  if (lakh) parts.push(`${below100(lakh)} Lakh`);
  if (thousand) parts.push(`${below100(thousand)} Thousand`);
  if (rest) parts.push(below1000(rest));
  return parts.join(' ');
}

/** 12345678 paise → "Rupees One Lakh Twenty-Three Thousand Four Hundred Fifty-Six and Seventy-Eight Paise Only". */
export function amountInWords(paise: number): string {
  const abs = Math.abs(Math.round(paise));
  const rupees = Math.floor(abs / 100);
  const p = abs % 100;
  return `Rupees ${integerInWords(rupees)}${p ? ` and ${below100(p)} Paise` : ''} Only`;
}

/**
 * The server's message for a failed request, with any field-level details (a 422 from the API
 * explains what to fix, e.g. "The balance due is 5000.00; record at most that much").
 */
export function serverMessage(err: unknown, fallback = 'Something went wrong'): string {
  if (err instanceof ApiError) {
    const details = Object.entries(err.fieldErrors)
      .filter(([, m]) => !err.message.includes(m))
      .map(([k, m]) => `${k}: ${m}`);
    return details.length ? `${err.message} (${details.join('; ')})` : err.message;
  }
  return errorMessage(err, fallback);
}
