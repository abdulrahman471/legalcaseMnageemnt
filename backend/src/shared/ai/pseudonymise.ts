/**
 * Replaces personal names with stable placeholder tokens before text leaves LEXFLOW, and puts the
 * names back into the reply. The AI provider sees "[PARTY-1] v. [PARTY-2]", never the names.
 *
 * Matching is case-insensitive and whole-word (Unicode letters and digits count as word characters),
 * longest name first, so "Ramesh Kumar Sharma" is masked before "Ramesh Kumar".
 */
export interface PseudonymEntry {
  name: string;
  token: string;
}

const MIN_NAME_LENGTH = 3;
const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const collapse = (s: string) => s.trim().replace(/\s+/g, ' ');

export class Pseudonymiser {
  private readonly maskers: { re: RegExp; token: string }[];
  private readonly unmaskers: { re: RegExp; name: string }[];
  /** Leading/trailing parts of multi-word names, for text cut out of a longer document. */
  private readonly edgeMaskers: { re: RegExp; token: string }[] = [];

  constructor(entries: PseudonymEntry[]) {
    const seen = new Set<string>();
    const usable = entries
      .map((e) => ({ name: collapse(e.name), token: e.token }))
      .filter((e) => {
        const key = e.name.toLowerCase();
        if (e.name.length < MIN_NAME_LENGTH || seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .sort((a, b) => b.name.length - a.name.length);

    this.maskers = usable.map((e) => ({
      // Whitespace inside a name may vary ("Ramesh  Kumar"), so match any run of spaces.
      re: new RegExp(`(?<![\\p{L}\\p{N}])${e.name.split(' ').map(escapeRegExp).join('\\s+')}(?![\\p{L}\\p{N}])`, 'giu'),
      token: e.token,
    }));
    // A passage cut from a longer document can start or end in the middle of a name
    // ("…paid to Meenakshi" | "Sundaram on 3 May…"). The cut-off part is masked too, at the edges only.
    for (const e of usable) {
      const words = e.name.split(' ');
      for (let k = 1; k < words.length; k++) {
        const head = words.slice(0, k).join(' ');
        const tail = words.slice(k).join(' ');
        const pattern = (part: string) => part.split(' ').map(escapeRegExp).join('\\s+');
        if (head.length >= MIN_NAME_LENGTH) this.edgeMaskers.push({ re: new RegExp(`(?<![\\p{L}\\p{N}])${pattern(head)}\\s*$`, 'iu'), token: e.token });
        if (tail.length >= MIN_NAME_LENGTH) this.edgeMaskers.push({ re: new RegExp(`^\\s*${pattern(tail)}(?![\\p{L}\\p{N}])`, 'iu'), token: e.token });
      }
    }
    // The first name registered for a token is the one restored.
    const byToken = new Map<string, string>();
    for (const e of entries) if (!byToken.has(e.token)) byToken.set(e.token, collapse(e.name));
    this.unmaskers = [...byToken].map(([token, name]) => ({ re: new RegExp(escapeRegExp(token), 'g'), name }));
  }

  mask(text: string): string {
    return this.maskers.reduce((acc, m) => acc.replace(m.re, m.token), text);
  }

  /** mask(), plus parts of names cut off at the very start or end of a passage. */
  maskPassage(text: string): string {
    return this.edgeMaskers.reduce((acc, m) => acc.replace(m.re, (hit) => (hit.startsWith(' ') ? ` ${m.token}` : hit.endsWith(' ') ? `${m.token} ` : m.token)), this.mask(text));
  }

  unmask(text: string): string {
    return this.unmaskers.reduce((acc, u) => acc.replace(u.re, () => u.name), text);
  }

  get size(): number {
    return this.maskers.length;
  }
}
