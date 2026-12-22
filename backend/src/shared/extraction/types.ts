/**
 * Document text extraction: shared types. Nothing in src/shared/extraction may import the app
 * configuration, the database or the logger: the extractors run in a separate child process that
 * is given only the file bytes and these limits, never secrets or connections.
 */

export type ExtractableKind = 'pdf' | 'docx' | 'text' | 'image' | 'doc';

export type ExtractionMethodName = 'TEXT' | 'DOCX' | 'PDF_TEXT' | 'PDF_OCR' | 'IMAGE_OCR';

/** One page (PDF, image) or one section (DOCX, TXT: no fixed pagination) of extracted text. */
export interface ExtractedPage {
  /** 1-based page or section number. */
  number: number;
  text: string;
  /** Text came from OCR, so spelling may be wrong. */
  ocr: boolean;
}

export interface ExtractionOutput {
  method: ExtractionMethodName;
  /** True when `number` is a section, not a printed page (DOCX and plain text). */
  pagesAreSections: boolean;
  pages: ExtractedPage[];
}

/**
 * Fixed codes stored on the extraction row. Parser messages are never stored or logged: they can
 * quote the document itself.
 */
export const EXTRACTION_ERROR_CODES = [
  'UNSUPPORTED_TYPE',
  'EXTRACTOR_NOT_INSTALLED',
  'ENCRYPTED',
  'MALFORMED',
  'TOO_LARGE',
  'TOO_MANY_PAGES',
  'TIMEOUT',
  'OUT_OF_MEMORY',
  'NO_TEXT',
  'FILE_MISSING',
  'WORKER_CRASHED',
  'INTERNAL',
  /** The worker was stopped (deploy, restart) while reading. Re-queued without counting the attempt. */
  'ABORTED',
] as const;
export type ExtractionErrorCode = (typeof EXTRACTION_ERROR_CODES)[number];

/** Codes that mean "this file cannot be read by this server", not "something went wrong". */
export const UNSUPPORTED_CODES: ReadonlySet<ExtractionErrorCode> = new Set(['UNSUPPORTED_TYPE', 'EXTRACTOR_NOT_INSTALLED', 'ENCRYPTED']);

/** Codes worth another attempt (the next attempt may get more time or a healthy worker). */
export const RETRYABLE_CODES: ReadonlySet<ExtractionErrorCode> = new Set(['TIMEOUT', 'WORKER_CRASHED', 'INTERNAL', 'FILE_MISSING']);

export class ExtractionError extends Error {
  constructor(readonly code: ExtractionErrorCode) {
    super(code);
    this.name = 'ExtractionError';
  }
}

export interface ExtractionLimits {
  /** Largest file the extractor will read. */
  maxBytes: number;
  /** Most pages or sections kept from one document. */
  maxPages: number;
  /** Most characters kept from one document (the rest is dropped and the result is marked truncated). */
  maxChars: number;
  /** DOCX: most entries in the ZIP container. */
  maxZipEntries: number;
  /** DOCX: largest total declared uncompressed size, and largest single inflated part. */
  maxUncompressedBytes: number;
  /** DOCX: largest compression ratio of any entry (zip-bomb guard). */
  maxCompressionRatio: number;
}

export const DEFAULT_LIMITS: ExtractionLimits = {
  maxBytes: 25 * 1024 * 1024,
  maxPages: 1000,
  maxChars: 2_000_000,
  maxZipEntries: 2000,
  maxUncompressedBytes: 64 * 1024 * 1024,
  maxCompressionRatio: 200,
};

/** Messages between the API (or worker) process and the isolated extraction child. */
export interface ExtractRequest {
  kind: ExtractableKind;
  bytes: Uint8Array;
  limits: ExtractionLimits;
}

export type ExtractResponse = { ok: true; output: ExtractionOutput; truncated: boolean } | { ok: false; code: ExtractionErrorCode };
