import { describe, expect, it } from 'vitest';
import { chunkPages } from '../src/shared/extraction/chunk';
import { detectKind, isEncryptedOfficeFile } from '../src/shared/extraction/detect';
import { docxXmlToSections, runExtractor, splitIntoSections } from '../src/shared/extraction/extractors';
import { abortActiveExtractions, extractIsolated } from '../src/shared/extraction/runner';
import { DEFAULT_LIMITS, ExtractionError, type ExtractionErrorCode } from '../src/shared/extraction/types';
import { docXml, docx, makeZip, para } from './fixtures/docx';

const codeOf = (fn: () => unknown): ExtractionErrorCode | 'no error' => {
  try {
    fn();
    return 'no error';
  } catch (err) {
    if (err instanceof ExtractionError) return err.code;
    throw err;
  }
};

describe('file signature detection', () => {
  it('reads the kind from the bytes, not the name', () => {
    expect(detectKind(Buffer.from('%PDF-1.7\n'))).toBe('pdf');
    expect(detectKind(docx(para('x')))).toBe('docx');
    // A password-protected DOCX is an OLE2 container with an EncryptedPackage stream, not a legacy .doc.
    const ole = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, ...new Array(504).fill(0)]);
    const encrypted = Buffer.concat([ole, Buffer.from('EncryptedPackage', 'utf16le')]);
    expect(detectKind(encrypted)).toBe('doc');
    expect(isEncryptedOfficeFile(encrypted)).toBe(true);
    expect(isEncryptedOfficeFile(ole)).toBe(false);
    expect(isEncryptedOfficeFile(Buffer.from('EncryptedPackage', 'utf16le'))).toBe(false);
    expect(detectKind(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0]))).toBe('doc');
    expect(detectKind(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe('image');
    expect(detectKind(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image');
    expect(detectKind(Buffer.from([0x49, 0x49, 0x2a, 0x00, 8]))).toBe('image');
    expect(detectKind(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 ')]))).toBe('image');
    expect(detectKind(Buffer.from('Vakalatnama filed on 12.03.2024 — नमस्ते', 'utf8'))).toBe('text');
    expect(detectKind(Buffer.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x00]))).toBeNull(); // GIF with a NUL: not text, not allowed
    expect(detectKind(Buffer.from([0xc3, 0x28]))).toBeNull(); // invalid UTF-8
  });
});

describe('plain text and DOCX readers', () => {
  it('splits plain text into sections at paragraph breaks', () => {
    const text = Array.from({ length: 30 }, (_, i) => `Paragraph ${i + 1}. ${'Synthetic pleading text. '.repeat(12).trim()}`).join('\n\n');
    const out = runExtractor('text', Buffer.from(text), DEFAULT_LIMITS);
    expect(out.method).toBe('TEXT');
    expect(out.pagesAreSections).toBe(true);
    expect(out.pages.length).toBeGreaterThan(1);
    expect(out.pages.every((p) => p.text.length <= 4000)).toBe(true);
    expect(out.pages.map((p) => p.text).join('\n\n')).toBe(text);
    expect(splitIntoSections('')).toEqual([]);
  });

  it('reads DOCX paragraphs, tables, entities and page breaks, in order', () => {
    const body =
      para('Before the District Court at Saket') +
      para('Petitioner &amp; Respondent &#8212; &lt;synthetic&gt;') +
      '<w:tbl><w:tr><w:tc>' + para('Cell A') + '</w:tc><w:tc>' + para('Cell B') + '</w:tc></w:tr></w:tbl>' +
      '<w:p><w:r><w:br w:type="page"/></w:r></w:p>' +
      para('Second page: order dated 05.01.2025') +
      '<w:p><w:r><w:lastRenderedPageBreak/><w:t>Third page</w:t></w:r></w:p>';
    const out = runExtractor('docx', docx(body), DEFAULT_LIMITS);
    expect(out.method).toBe('DOCX');
    expect(out.pages.map((p) => p.number)).toEqual([1, 2, 3]);
    expect(out.pages[0]!.text).toContain('Petitioner & Respondent — <synthetic>');
    expect(out.pages[0]!.text).toMatch(/Cell A\s+Cell B/);
    expect(out.pages[1]!.text).toBe('Second page: order dated 05.01.2025');
    expect(out.pages[2]!.text).toBe('Third page');
  });

  it('ignores text outside w:t (instructions, attributes, comments)', () => {
    const sections = docxXmlToSections(docXml('<w:p><w:r><w:instrText>HYPERLINK "x"</w:instrText><w:t>Visible</w:t></w:r></w:p><!-- hidden -->'));
    expect(sections).toEqual(['Visible']);
  });

  it('refuses hostile or broken DOCX files with fixed codes', () => {
    const run = (buf: Buffer) => codeOf(() => runExtractor('docx', buf, DEFAULT_LIMITS));
    expect(run(makeZip([{ name: 'word/other.xml', data: Buffer.from('<x/>') }]))).toBe('MALFORMED'); // no document.xml
    expect(run(makeZip([{ name: 'word/document.xml', data: Buffer.from(docXml(para('x'))), encrypted: true }]))).toBe('ENCRYPTED');
    expect(run(makeZip([{ name: 'EncryptedPackage', data: Buffer.from('x') }]))).toBe('ENCRYPTED'); // password-protected Office file
    expect(run(docx(para('x'), [{ name: '../../etc/passwd', data: Buffer.from('x') }]))).toBe('MALFORMED');
    expect(run(docx(para('x'), [{ name: 'C:\\evil.txt', data: Buffer.from('x') }]))).toBe('MALFORMED');
    // Zip bomb: 60 MB of zeros compresses to ~60 KB (ratio ~1000:1).
    expect(run(docx(para('x'), [{ name: 'word/media/bomb.bin', data: Buffer.alloc(60 * 1024 * 1024) }]))).toBe('TOO_LARGE');
    // Declares 10 bytes but inflates to more: caught by the output cap.
    expect(run(makeZip([{ name: 'word/document.xml', data: Buffer.from(docXml(para('x'.repeat(5000)))), declaredSize: 10 }]))).toBe('TOO_LARGE');
    expect(run(makeZip([{ name: 'word/document.xml', data: Buffer.from(docXml(para('x'))), crc: 12345 }]))).toBe('MALFORMED');
    expect(run(docx('').subarray(0, 40))).toBe('MALFORMED'); // truncated file
    expect(run(makeZip([{ name: 'word/document.xml', data: Buffer.from(`<!DOCTYPE x [<!ENTITY a "aaaa">]>${docXml(para('&a;'))}`) }]))).toBe('MALFORMED');
    expect(codeOf(() => runExtractor('docx', docx(para('x')), { ...DEFAULT_LIMITS, maxZipEntries: 1 }))).toBe('TOO_LARGE');
  });

  it('reports formats it cannot read yet instead of guessing', () => {
    expect(codeOf(() => runExtractor('pdf', Buffer.from('%PDF-1.7'), DEFAULT_LIMITS))).toBe('EXTRACTOR_NOT_INSTALLED');
    expect(codeOf(() => runExtractor('image', Buffer.from([0xff, 0xd8, 0xff]), DEFAULT_LIMITS))).toBe('EXTRACTOR_NOT_INSTALLED');
    expect(codeOf(() => runExtractor('doc', Buffer.alloc(8), DEFAULT_LIMITS))).toBe('UNSUPPORTED_TYPE');
    expect(codeOf(() => runExtractor('text', Buffer.from('x'), { ...DEFAULT_LIMITS, maxBytes: 0 }))).toBe('TOO_LARGE');
  });
});

describe('chunking', () => {
  it('keeps every chunk inside one page, under the size cap, and loses no text', () => {
    const long = 'The respondent filed a written statement on 12.03.2024. '.repeat(80);
    const chunks = chunkPages([
      { number: 1, text: long, ocr: false },
      { number: 2, text: 'Short page.', ocr: false },
    ]);
    expect(chunks.every((c) => c.text.length <= 1400)).toBe(true);
    expect(chunks.filter((c) => c.pageNumber === 1).map((c) => c.chunkIndex)).toEqual(chunks.filter((c) => c.pageNumber === 1).map((_, i) => i));
    expect(chunks.at(-1)).toEqual({ pageNumber: 2, chunkIndex: 0, text: 'Short page.' });
    const rejoined = chunks.filter((c) => c.pageNumber === 1).map((c) => c.text).join(' ').replace(/\s+/g, ' ');
    expect(rejoined).toBe(long.trim().replace(/\s+/g, ' '));
  });
});

describe('isolated extraction process', () => {
  const options = { timeoutMs: 30_000, memoryMb: 128, limits: DEFAULT_LIMITS };

  it('returns text from a child process, and fixed codes for files it cannot read', async () => {
    const ok = await extractIsolated('docx', docx(para('Synthetic affidavit text')), options);
    expect(ok).toMatchObject({ ok: true, truncated: false, output: { method: 'DOCX', pages: [{ number: 1, text: 'Synthetic affidavit text' }] } });
    expect(await extractIsolated('pdf', Buffer.from('%PDF-1.7'), options)).toEqual({ ok: false, code: 'EXTRACTOR_NOT_INSTALLED' });
    expect(await extractIsolated('text', Buffer.from('   \n\n  '), options)).toEqual({ ok: false, code: 'NO_TEXT' });
  }, 60_000);

  it('applies the page and character caps inside the child', async () => {
    const res = await extractIsolated('text', Buffer.from('A'.repeat(9000)), { ...options, limits: { ...DEFAULT_LIMITS, maxChars: 5000 } });
    expect(res.ok && res.truncated).toBe(true);
    expect(res.ok && res.output.pages.reduce((n, p) => n + p.text.length, 0)).toBe(5000);
  }, 60_000);

  it('kills a child that runs past its time limit', async () => {
    const started = Date.now();
    expect(await extractIsolated('text', Buffer.from('x'), { ...options, timeoutMs: 1 })).toEqual({ ok: false, code: 'TIMEOUT' });
    expect(Date.now() - started).toBeLessThan(5_000);
  });

  it('a shutdown kills running children at once instead of waiting for the time limit', async () => {
    const started = Date.now();
    const running = extractIsolated('text', Buffer.from('Synthetic text'), { ...options, timeoutMs: 60_000 });
    expect(abortActiveExtractions()).toBe(1);
    expect(await running).toEqual({ ok: false, code: 'ABORTED' });
    expect(Date.now() - started).toBeLessThan(5_000);
    expect(abortActiveExtractions()).toBe(0);
  });
});
