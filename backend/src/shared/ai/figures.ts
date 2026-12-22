import { findDates } from '../extraction/dates';

/**
 * A cheap, deterministic check that an AI statement's figures appear in the text it cites. Dates are
 * compared as calendar days (so "5 Jan 2025" matches "05.01.2025"); other numbers are compared as
 * digit strings without Indian or Western grouping commas (so "4,50,000" matches "450000").
 * Returns the figures in `claim` that the evidence does not contain. It cannot prove a statement
 * right; it catches the common failure of a wrong date, amount or section number.
 */
export function unmatchedFigures(claim: string, evidence: string): string[] {
  const evidenceDates = new Set(findDates(evidence).map((d) => d.iso));
  const evidenceNumbers = new Set(numbersIn(stripDates(evidence)));
  const missing: string[] = [];
  for (const d of findDates(claim)) if (!evidenceDates.has(d.iso)) missing.push(d.iso);
  for (const n of numbersIn(stripDates(claim))) if (!evidenceNumbers.has(n)) missing.push(n);
  return missing;
}

function stripDates(text: string): string {
  let out = text;
  for (const d of findDates(text).reverse()) out = `${out.slice(0, d.start)} ${out.slice(d.end)}`;
  return out;
}

/** Digit runs with grouping commas removed. Placeholders like [PARTY-1] are not figures. */
function numbersIn(text: string): string[] {
  return (text.replace(/\[[A-Z]+(?:-\d+)?\]/g, ' ').match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => n.replace(/,/g, '').replace(/\.0+$/, '')).filter(Boolean);
}
