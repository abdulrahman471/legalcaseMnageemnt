import type { ExtractableKind } from './types';

const startsWith = (buf: Uint8Array, bytes: number[], offset = 0) =>
  buf.length >= offset + bytes.length && bytes.every((b, i) => buf[offset + i] === b);

/** Strict UTF-8 with no NUL bytes in the first 8 KB: what LEXFLOW accepts as plain text. */
export function isPlainText(buf: Uint8Array): boolean {
  if (buf.subarray(0, 8192).includes(0)) return false;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(buf);
    return true;
  } catch {
    return false;
  }
}

/**
 * Decides how to read a file from its bytes alone. The stored file name and MIME type are not
 * trusted here: a renamed file is read as what it really is, or not at all.
 */
export function detectKind(buf: Uint8Array): ExtractableKind | null {
  if (startsWith(buf, [0x25, 0x50, 0x44, 0x46, 0x2d])) return 'pdf'; // %PDF-
  if (startsWith(buf, [0x50, 0x4b, 0x03, 0x04])) return 'docx'; // ZIP; the DOCX reader checks for word/document.xml
  if (startsWith(buf, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return 'doc'; // OLE2 (legacy Word)
  if (
    startsWith(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) || // PNG
    startsWith(buf, [0xff, 0xd8, 0xff]) || // JPEG
    startsWith(buf, [0x49, 0x49, 0x2a, 0x00]) || // TIFF (little-endian)
    startsWith(buf, [0x4d, 0x4d, 0x00, 0x2a]) || // TIFF (big-endian)
    (startsWith(buf, [0x52, 0x49, 0x46, 0x46]) && startsWith(buf, [0x57, 0x45, 0x42, 0x50], 8)) // RIFF....WEBP
  ) {
    return 'image';
  }
  if (isPlainText(buf)) return 'text';
  return null;
}

const ENCRYPTED_PACKAGE = Buffer.from('EncryptedPackage', 'utf16le');

/**
 * A password-protected DOCX/XLSX saved by Microsoft Office is not a ZIP: it is an OLE2 container
 * holding an "EncryptedPackage" stream. Without this check it would be reported as a legacy .doc.
 */
export function isEncryptedOfficeFile(buf: Uint8Array): boolean {
  return startsWith(buf, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]) && Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength).includes(ENCRYPTED_PACKAGE);
}
