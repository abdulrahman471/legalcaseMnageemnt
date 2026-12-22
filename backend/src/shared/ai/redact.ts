/**
 * Removes Indian personal identifiers from document text before it is sent to an AI provider. They
 * are replaced with a fixed label and never put back: no answer needs a PAN or a phone number, and
 * pleadings carry many that belong to people who are not parties (witnesses, family, counsel).
 */

export type RedactionKind = 'PAN' | 'AADHAAR' | 'PHONE' | 'EMAIL' | 'IFSC' | 'ACCOUNT';

const RULES: { kind: RedactionKind; re: RegExp }[] = [
  { kind: 'EMAIL', re: /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu },
  { kind: 'PAN', re: /(?<![\p{L}\p{N}])[A-Z]{5}\d{4}[A-Z](?![\p{L}\p{N}])/gu },
  { kind: 'IFSC', re: /(?<![\p{L}\p{N}])[A-Z]{4}0[A-Z0-9]{6}(?![\p{L}\p{N}])/gu },
  // Aadhaar: 12 digits, usually written 4-4-4; never starts with 0 or 1.
  { kind: 'AADHAAR', re: /(?<![\p{N}])[2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4}(?![\p{N}])/gu },
  // Indian mobile numbers, with or without +91 / 0.
  { kind: 'PHONE', re: /(?<![\p{N}])(?:\+91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}(?![\p{N}])/gu },
  // Bank accounts: 9–18 plain digits standing alone. Amounts carry commas and dates separators, and
  // digits glued to letters are references such as a CNR (DLCT010012342024), so none of those is hit.
  // A full stop counts as part of a number only when a digit follows it, so "a/c 001234567890." is hit.
  { kind: 'ACCOUNT', re: /(?<![\p{L}\p{N},/-]|\d\.)\d{9,18}(?![\p{L}\p{N},/-]|\.\d)/gu },
];

export function redactIdentifiers(text: string): { text: string; counts: Partial<Record<RedactionKind, number>> } {
  const counts: Partial<Record<RedactionKind, number>> = {};
  let out = text;
  for (const { kind, re } of RULES) {
    out = out.replace(re, () => {
      counts[kind] = (counts[kind] ?? 0) + 1;
      return `[${kind}]`;
    });
  }
  return { text: out, counts };
}
