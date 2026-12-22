import type { Prisma } from '@prisma/client';
import { fromPaise, toPaise } from '@lexflow/shared';

/** NUMERIC(…,2) from Prisma → integer paise (null stays null). Decimal.toFixed is exact, no float. */
export function decToPaise(d: Prisma.Decimal): number;
export function decToPaise(d: Prisma.Decimal | null | undefined): number | null;
export function decToPaise(d: Prisma.Decimal | null | undefined): number | null {
  return d == null ? null : toPaise(d.toFixed(2));
}

/** Paise → the "1234.50" string the API returns and Prisma accepts for a Decimal column. */
export const paiseToWire = (p: number): string => fromPaise(p);

/** A DATE column as YYYY-MM-DD. */
export const dayOf = (d: Date | null | undefined): string | null => (d ? d.toISOString().slice(0, 10) : null);

/** Today as a calendar day in India (IST), at 00:00 UTC like a DATE column. */
export function istToday(now = new Date()): Date {
  const ist = new Date(now.getTime() + 330 * 60_000);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()));
}
