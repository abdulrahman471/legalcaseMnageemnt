import { isPlainText } from './detect';
import { ExtractionError, type ExtractableKind, type ExtractedPage, type ExtractionLimits, type ExtractionOutput } from './types';
import { ZipReader } from './zip';

/** Sections for formats with no fixed pagination are cut at paragraph breaks near this size. */
const SECTION_TARGET_CHARS = 4000;

/** Splits text into sections at blank lines (then single line breaks) near the target size. */
export function splitIntoSections(text: string, target = SECTION_TARGET_CHARS): string[] {
  const paragraphs = text.split(/\n{2,}/);
  const sections: string[] = [];
  let current = '';
  const flush = () => {
    if (current.trim()) sections.push(current.trim());
    current = '';
  };
  for (const para of paragraphs) {
    if (para.length > target) {
      flush();
      // A very long paragraph is cut at line breaks, then hard-cut if it has none.
      let rest = para;
      while (rest.length > target) {
        let cut = rest.lastIndexOf('\n', target);
        if (cut < target / 2) cut = rest.lastIndexOf(' ', target);
        if (cut < target / 2) cut = target;
        sections.push(rest.slice(0, cut).trim());
        rest = rest.slice(cut);
      }
      current = rest;
      continue;
    }
    if (current && current.length + para.length + 2 > target) flush();
    current = current ? `${current}\n\n${para}` : para;
  }
  flush();
  return sections;
}

const normaliseText = (s: string) =>
  s
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

const sectionsToPages = (sections: string[]): ExtractedPage[] =>
  sections.map((text, i) => ({ number: i + 1, text, ocr: false }));

export function extractPlainText(bytes: Uint8Array): ExtractionOutput {
  if (!isPlainText(bytes)) throw new ExtractionError('MALFORMED');
  const text = normaliseText(new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, ''));
  return { method: 'TEXT', pagesAreSections: true, pages: sectionsToPages(splitIntoSections(text)) };
}

const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decodeEntities = (s: string) =>
  s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-z]+);/g, (whole, body: string) => {
    if (body.startsWith('#x')) return safeCodePoint(parseInt(body.slice(2), 16), whole);
    if (body.startsWith('#')) return safeCodePoint(parseInt(body.slice(1), 10), whole);
    return ENTITY[body] ?? whole;
  });
const safeCodePoint = (n: number, fallback: string) => (Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : fallback);

/**
 * Reads the text of word/document.xml. Not a general XML parser: it walks the tags it needs
 * (paragraphs, runs of text, tabs, line and page breaks, table cells) and ignores the rest.
 * Documents with a DTD are refused, so no entity expansion can be triggered.
 */
export function docxXmlToSections(xml: string): string[] {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new ExtractionError('MALFORMED');
  const pages: string[] = [];
  let page = '';
  let inText = false;
  const token = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<[^>]*>|[^<]+/g;
  for (const match of xml.matchAll(token)) {
    const t = match[0];
    if (t[0] !== '<') {
      if (inText) page += decodeEntities(t);
      continue;
    }
    const tag = /^<(\/?)([\w.-]+:)?([\w.-]+)([^>]*?)(\/?)>$/.exec(t);
    if (!tag) continue;
    const [, closing, , name, attrs = '', selfClosing] = tag;
    if (name === 't') {
      inText = !closing && !selfClosing;
    } else if (closing) {
      if (name === 'p') page += '\n\n';
      else if (name === 'tc') page += '\t';
      else if (name === 'tr') page += '\n';
    } else if (name === 'tab') {
      page += '\t';
    } else if (name === 'br' || name === 'cr') {
      if (/type="page"/.test(attrs)) {
        pages.push(page);
        page = '';
      } else {
        page += '\n';
      }
    } else if (name === 'lastRenderedPageBreak') {
      // Where Word last broke the page when the file was saved: a good split point, not a guarantee.
      pages.push(page);
      page = '';
    }
  }
  pages.push(page);
  // Very long "pages" (documents saved without rendered breaks) are split further.
  return pages.map(normaliseText).filter(Boolean).flatMap((p) => (p.length > SECTION_TARGET_CHARS * 2 ? splitIntoSections(p) : [p]));
}

export function extractDocx(bytes: Uint8Array, limits: ExtractionLimits): ExtractionOutput {
  const zip = new ZipReader(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength), limits);
  if (!zip.has('word/document.xml')) throw new ExtractionError(zip.has('EncryptedPackage') ? 'ENCRYPTED' : 'MALFORMED');
  let xml: string;
  try {
    xml = new TextDecoder('utf-8', { fatal: true }).decode(zip.read('word/document.xml'));
  } catch (err) {
    if (err instanceof ExtractionError) throw err;
    throw new ExtractionError('MALFORMED');
  }
  return { method: 'DOCX', pagesAreSections: true, pages: sectionsToPages(docxXmlToSections(xml)) };
}

/**
 * Formats whose reader needs a library that is not installed yet (see docs/roadmap and
 * docs/architecture/DOCUMENT_INTELLIGENCE.md). They are reported as "not supported on this server",
 * never guessed at: a wrong reading of a court record is worse than none.
 */
const NEEDS_LIBRARY: ReadonlySet<ExtractableKind> = new Set(['pdf', 'image']);

/** Whether this server can read the kind at all (decided before starting a child process). */
export function readerFor(kind: ExtractableKind): 'available' | 'EXTRACTOR_NOT_INSTALLED' | 'UNSUPPORTED_TYPE' {
  if (kind === 'text' || kind === 'docx') return 'available';
  return NEEDS_LIBRARY.has(kind) ? 'EXTRACTOR_NOT_INSTALLED' : 'UNSUPPORTED_TYPE';
}

export function runExtractor(kind: ExtractableKind, bytes: Uint8Array, limits: ExtractionLimits): ExtractionOutput {
  if (bytes.byteLength > limits.maxBytes) throw new ExtractionError('TOO_LARGE');
  if (kind === 'text') return extractPlainText(bytes);
  if (kind === 'docx') return extractDocx(bytes, limits);
  if (NEEDS_LIBRARY.has(kind)) throw new ExtractionError('EXTRACTOR_NOT_INSTALLED');
  throw new ExtractionError('UNSUPPORTED_TYPE'); // legacy .doc and anything else
}

/** Applies the page and character caps. Returns whether anything was dropped. */
export function applyOutputLimits(output: ExtractionOutput, limits: ExtractionLimits): boolean {
  let truncated = false;
  if (output.pages.length > limits.maxPages) {
    output.pages = output.pages.slice(0, limits.maxPages);
    truncated = true;
  }
  let budget = limits.maxChars;
  const kept: ExtractedPage[] = [];
  for (const page of output.pages) {
    if (budget <= 0) {
      truncated = true;
      break;
    }
    if (page.text.length > budget) {
      kept.push({ ...page, text: page.text.slice(0, budget) });
      truncated = true;
      budget = 0;
    } else {
      kept.push(page);
      budget -= page.text.length;
    }
  }
  output.pages = kept.filter((p) => p.text.trim().length > 0);
  return truncated;
}
