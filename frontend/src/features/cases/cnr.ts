import { z } from 'zod';

/**
 * CNR (Case Number Record) helpers, matching backend cases.validation.ts and the
 * source register §3.1: the published rule is "16-character alphanumeric, without spaces or hyphens".
 */
export const normaliseCnr = (v: string) => v.toUpperCase().replace(/[\s-]/g, '');

/** Hard rule: 16 letters or digits (after removing spaces and hyphens). */
export const isValidCnr = (v: string) => /^[A-Z0-9]{16}$/.test(v);

/**
 * District/taluka layout: state + district letters, 2-digit establishment, 6-digit serial, 4-digit year.
 * Only a soft check: High Court and Supreme Court layouts are not verified, so they are never rejected.
 */
export const isDistrictCnrLayout = (v: string) => /^[A-Z]{4}\d{12}$/.test(v);

/** Readable form for display only, e.g. PBJL01-015294-2016 (always stored without hyphens). */
export const displayCnr = (v: string) =>
  isDistrictCnrLayout(v) ? `${v.slice(0, 6)}-${v.slice(6, 12)}-${v.slice(12)}` : v;

/** Zod field for the case forms: '' stays '' (no CNR yet). */
export const cnrField = () =>
  z
    .string()
    .trim()
    .transform(normaliseCnr)
    .refine((v) => !v || isValidCnr(v), 'CNR is 16 letters or digits, e.g. DLCT010012342024');

/** Soft warning under the field while typing; null when there is nothing to say. */
export function cnrHint(raw: string | undefined): string | null {
  const v = normaliseCnr(raw ?? '');
  if (!v || !isValidCnr(v)) return null;
  return isDistrictCnrLayout(v)
    ? null
    : 'Not the usual district-court layout (4 letters + 12 digits). Saved as entered: please double-check it against the court record.';
}

/**
 * The official eCourts services portal. Its CNR search is behind a CAPTCHA, so LEXFLOW only
 * opens the portal: the user pastes the CNR there themselves (no scraping, no automation).
 */
export const ECOURTS_SERVICES_URL = 'https://services.ecourts.gov.in/';
