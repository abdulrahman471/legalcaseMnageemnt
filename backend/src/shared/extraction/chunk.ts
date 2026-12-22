import type { ExtractedPage } from './types';

export interface TextChunk {
  pageNumber: number;
  chunkIndex: number;
  text: string;
}

/** Chunks stay inside one page, so every search hit and every citation names exactly one page. */
const TARGET = 1000;
const MAX = 1400;

/** Cuts at the last sentence end, then line break, then space, before `max`; never mid-word if avoidable. */
function cutPoint(text: string, max: number): number {
  if (text.length <= max) return text.length;
  const window = text.slice(0, max);
  for (const re of [/[.!?।]\s(?=[^.!?।]*$)/, /\n(?=[^\n]*$)/, /\s(?=\S*$)/]) {
    const m = re.exec(window);
    if (m && m.index >= TARGET / 2) return m.index + 1;
  }
  return max;
}

export function chunkPages(pages: ExtractedPage[]): TextChunk[] {
  const chunks: TextChunk[] = [];
  for (const page of pages) {
    let rest = page.text.trim();
    let index = 0;
    while (rest.length) {
      const cut = rest.length <= MAX ? rest.length : cutPoint(rest, TARGET + (MAX - TARGET) / 2);
      const text = rest.slice(0, cut).trim();
      if (text) chunks.push({ pageNumber: page.number, chunkIndex: index++, text });
      rest = rest.slice(cut).trimStart();
    }
  }
  return chunks;
}
