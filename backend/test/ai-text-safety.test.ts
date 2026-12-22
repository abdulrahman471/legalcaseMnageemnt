import { describe, expect, it } from 'vitest';
import { unmatchedFigures } from '../src/shared/ai/figures';
import { Pseudonymiser } from '../src/shared/ai/pseudonymise';
import { redactIdentifiers } from '../src/shared/ai/redact';

/** Text that leaves LEXFLOW for an AI provider: synthetic identifiers only. */

describe('redactIdentifiers', () => {
  it('replaces Indian identifiers with labels and counts them', () => {
    const text =
      'PAN ABCDE1234F; Aadhaar 2345 6789 0123; mobile +91 98765 43210 or 9876543210; ' +
      'mail ravi.k@example.in; IFSC HDFC0001234; a/c 001234567890.';
    const { text: out, counts } = redactIdentifiers(text);
    for (const raw of ['ABCDE1234F', '2345 6789 0123', '98765 43210', '9876543210', 'ravi.k@example.in', 'HDFC0001234', '001234567890']) {
      expect(out).not.toContain(raw);
    }
    expect(counts).toEqual({ PAN: 1, AADHAAR: 1, PHONE: 2, EMAIL: 1, IFSC: 1, ACCOUNT: 1 });
    expect(out).toContain('PAN [PAN]');
  });

  it('leaves amounts, dates, section numbers, case numbers and CNRs alone', () => {
    const text = 'Rs. 12,75,000 paid on 12.03.2024 under Section 138; O.S. No. 1234/2024; CNR DLCT010012342024; 1,00,00,000.';
    const { text: out, counts } = redactIdentifiers(text);
    expect(out).toBe(text);
    expect(counts).toEqual({});
  });
});

describe('unmatchedFigures', () => {
  const evidence = 'The defendant paid an advance of Rs. 4,50,000 on 12.03.2024 under clause 7.';
  it('accepts the same date or amount written differently', () => {
    expect(unmatchedFigures('An advance of Rs. 450000 was paid on 12 March 2024 (clause 7).', evidence)).toEqual([]);
  });
  it('reports a wrong date, amount or clause', () => {
    expect(unmatchedFigures('Rs. 5,00,000 was paid on 13 March 2024 under clause 9.', evidence)).toEqual(['2024-03-13', '500000', '9']);
  });
  it('ignores placeholders', () => {
    expect(unmatchedFigures('[PARTY-2] paid [CLIENT].', evidence)).toEqual([]);
  });
});

describe('Pseudonymiser.maskPassage', () => {
  const p = new Pseudonymiser([
    { name: 'Meenakshi Sundaram', token: '[PARTY-1]' },
    { name: 'Kaveri Infra Projects', token: '[PARTY-2]' },
  ]);
  it('masks a name cut in two at the start or end of a passage', () => {
    expect(p.maskPassage('Sundaram on 3 May paid the sum to Kaveri Infra')).toBe('[PARTY-1] on 3 May paid the sum to [PARTY-2]');
    expect(p.maskPassage('Infra Projects denied it; notice to Meenakshi')).toBe('[PARTY-2] denied it; notice to [PARTY-1]');
  });
  it('does not mask a name part in the middle of a passage', () => {
    expect(p.maskPassage('The road to Kaveri bridge was closed.')).toBe('The road to Kaveri bridge was closed.');
  });
  it('still masks whole names anywhere and puts them back', () => {
    const masked = p.maskPassage('Meenakshi  Sundaram v. KAVERI INFRA PROJECTS');
    expect(masked).toBe('[PARTY-1] v. [PARTY-2]');
    expect(p.unmask(masked)).toBe('Meenakshi Sundaram v. Kaveri Infra Projects');
  });
});
