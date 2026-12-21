import { UPLOAD_POLICY } from '@lexflow/shared';
import { AppError, badRequest, payloadTooLarge, unsupportedMediaType } from '../errors';
import { sha256 } from './crypto';

type AllowedExt = (typeof UPLOAD_POLICY.extensions)[number];

/** The MIME type stored and served is derived from the verified extension, never from the client. */
const CANONICAL_MIME: Record<AllowedExt, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  doc: 'application/msword',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  txt: 'text/plain',
};

const startsWith = (buf: Buffer, bytes: number[]) => buf.length >= bytes.length && bytes.every((b, i) => buf[i] === b);

/** Content-signature ("magic byte") checks: the bytes must actually be the type the name claims. */
const SIGNATURE: Record<AllowedExt, (buf: Buffer) => boolean> = {
  pdf: (b) => startsWith(b, [0x25, 0x50, 0x44, 0x46, 0x2d]), // %PDF-
  png: (b) => startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  jpg: (b) => startsWith(b, [0xff, 0xd8, 0xff]),
  jpeg: (b) => startsWith(b, [0xff, 0xd8, 0xff]),
  doc: (b) => startsWith(b, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), // OLE2 compound file
  // OOXML is a ZIP whose (uncompressed) local-header names include the word/ part.
  docx: (b) => startsWith(b, [0x50, 0x4b, 0x03, 0x04]) && b.includes('word/', 0, 'latin1'),
  txt: (b) => {
    if (b.subarray(0, 8192).includes(0)) return false;
    try {
      new TextDecoder('utf-8', { fatal: true }).decode(b);
      return true;
    } catch {
      return false;
    }
  },
};

/** Browsers frequently send octet-stream for Office files; anything else must match the extension. */
const GENERIC_MIME = new Set(['application/octet-stream', '']);

export function sanitizeFilename(raw: string, ext: string): string {
  const base = raw.split(/[\\/]/).pop() ?? '';
  // eslint-disable-next-line no-control-regex
  let clean = base.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '').replace(/\s+/g, ' ').trim();
  if (clean.startsWith('.')) clean = clean.replace(/^\.+/, '');
  if (!clean) clean = `document.${ext}`;
  if (clean.length > 200) clean = `${clean.slice(0, 190 - ext.length)}.${ext}`;
  return clean;
}

export interface VerifiedFile {
  buffer: Buffer;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  extension: AllowedExt;
}

/**
 * Validates an uploaded file against the R1 upload policy:
 * size (413), extension allow-list (415), declared MIME (415) and content signature (415).
 */
export function verifyUpload(file: Express.Multer.File | undefined, maxBytes: number): VerifiedFile {
  if (!file) throw badRequest('Attach a file in the "file" field');
  if (file.size === 0 || file.buffer.length === 0) throw new AppError(400, 'EMPTY_FILE', 'The uploaded file is empty');
  if (file.size > maxBytes) throw payloadTooLarge(`Files must be ${Math.floor(maxBytes / (1024 * 1024))} MB or smaller`);

  // multer decodes the filename as latin1; recover UTF-8 names (e.g. Devanagari) correctly.
  const name = Buffer.from(file.originalname, 'latin1').toString('utf8');
  const ext = (name.includes('.') ? name.split('.').pop() ?? '' : '').toLowerCase();
  if (!(UPLOAD_POLICY.extensions as readonly string[]).includes(ext)) {
    throw unsupportedMediaType(`Allowed file types: ${UPLOAD_POLICY.extensions.join(', ')}`);
  }
  const allowedExt = ext as AllowedExt;
  const declared = (file.mimetype ?? '').toLowerCase();
  if (!GENERIC_MIME.has(declared) && declared !== CANONICAL_MIME[allowedExt]) {
    throw unsupportedMediaType('The file type does not match its extension');
  }
  if (!SIGNATURE[allowedExt](file.buffer)) {
    throw unsupportedMediaType('The file content does not match its extension');
  }

  return {
    buffer: file.buffer,
    originalFilename: sanitizeFilename(name, allowedExt),
    mimeType: CANONICAL_MIME[allowedExt],
    sizeBytes: file.buffer.length,
    sha256: sha256(file.buffer),
    extension: allowedExt,
  };
}

/** RFC 6266 / RFC 5987 Content-Disposition with an ASCII fallback and a UTF-8 filename*. */
export function attachmentDisposition(filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\;]/g, '_');
  const encoded = encodeURIComponent(filename).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
