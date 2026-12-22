import zlib from 'node:zlib';
import { ExtractionError, type ExtractionLimits } from './types';

/**
 * A deliberately small, read-only ZIP reader for DOCX files. It reads the central directory,
 * refuses anything unusual (encryption, ZIP64, multi-disk, odd compression, traversal names), checks
 * declared sizes and compression ratios before inflating, inflates with a hard output cap, and
 * verifies the length and CRC of what it inflated. It never writes to disk.
 */

const EOCD_SIG = 0x06054b50;
const CEN_SIG = 0x02014b50;
const LOC_SIG = 0x04034b50;

interface ZipEntry {
  name: string;
  method: number;
  flags: number;
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

export class ZipReader {
  private readonly entries = new Map<string, ZipEntry>();

  constructor(
    private readonly buf: Buffer,
    private readonly limits: ExtractionLimits,
  ) {
    this.readCentralDirectory();
  }

  has(name: string): boolean {
    return this.entries.has(name);
  }

  private readCentralDirectory(): void {
    const { buf } = this;
    // The end-of-central-directory record is in the last 22 + 65535 (comment) bytes.
    const floor = Math.max(0, buf.length - 22 - 0xffff);
    let eocd = -1;
    for (let i = buf.length - 22; i >= floor; i--) {
      if (buf.readUInt32LE(i) === EOCD_SIG) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) throw new ExtractionError('MALFORMED');
    const disk = buf.readUInt16LE(eocd + 4);
    const cdDisk = buf.readUInt16LE(eocd + 6);
    const count = buf.readUInt16LE(eocd + 10);
    const cdSize = buf.readUInt32LE(eocd + 12);
    const cdOffset = buf.readUInt32LE(eocd + 16);
    if (disk !== 0 || cdDisk !== 0) throw new ExtractionError('MALFORMED');
    if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) throw new ExtractionError('TOO_LARGE'); // ZIP64
    if (count > this.limits.maxZipEntries) throw new ExtractionError('TOO_LARGE');
    if (cdOffset + cdSize > eocd) throw new ExtractionError('MALFORMED');

    let p = cdOffset;
    let declaredTotal = 0;
    for (let n = 0; n < count; n++) {
      if (p + 46 > buf.length || buf.readUInt32LE(p) !== CEN_SIG) throw new ExtractionError('MALFORMED');
      const flags = buf.readUInt16LE(p + 8);
      const method = buf.readUInt16LE(p + 10);
      const crc32 = buf.readUInt32LE(p + 16);
      const compressedSize = buf.readUInt32LE(p + 20);
      const uncompressedSize = buf.readUInt32LE(p + 24);
      const nameLen = buf.readUInt16LE(p + 28);
      const extraLen = buf.readUInt16LE(p + 30);
      const commentLen = buf.readUInt16LE(p + 32);
      const localHeaderOffset = buf.readUInt32LE(p + 42);
      if (p + 46 + nameLen > buf.length) throw new ExtractionError('MALFORMED');
      const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
      p += 46 + nameLen + extraLen + commentLen;

      if (flags & 0x1) throw new ExtractionError('ENCRYPTED');
      if (name.includes('\0') || name.startsWith('/') || name.includes('\\') || name.split('/').includes('..')) {
        throw new ExtractionError('MALFORMED');
      }
      if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff) throw new ExtractionError('TOO_LARGE');
      declaredTotal += uncompressedSize;
      if (declaredTotal > this.limits.maxUncompressedBytes) throw new ExtractionError('TOO_LARGE');
      if (uncompressedSize > 1024 * 1024 && uncompressedSize / Math.max(compressedSize, 1) > this.limits.maxCompressionRatio) {
        throw new ExtractionError('TOO_LARGE');
      }
      this.entries.set(name, { name, method, flags, crc32, compressedSize, uncompressedSize, localHeaderOffset });
    }
  }

  /** Inflates one entry. Throws MALFORMED if it does not exist or does not match its declared size and CRC. */
  read(name: string): Buffer {
    const e = this.entries.get(name);
    if (!e) throw new ExtractionError('MALFORMED');
    const { buf } = this;
    const at = e.localHeaderOffset;
    if (at + 30 > buf.length || buf.readUInt32LE(at) !== LOC_SIG) throw new ExtractionError('MALFORMED');
    const start = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28);
    const end = start + e.compressedSize;
    if (end > buf.length) throw new ExtractionError('MALFORMED');
    const data = buf.subarray(start, end);

    let out: Buffer;
    if (e.method === 0) {
      out = Buffer.from(data);
    } else if (e.method === 8) {
      try {
        // The cap is the declared size (already checked against the limits) plus one byte, so a
        // stream that inflates to more than it declared is caught instead of filling memory.
        out = zlib.inflateRawSync(data, { maxOutputLength: Math.min(e.uncompressedSize, this.limits.maxUncompressedBytes) + 1 });
      } catch (err) {
        throw new ExtractionError(err instanceof RangeError ? 'TOO_LARGE' : 'MALFORMED');
      }
    } else {
      throw new ExtractionError('MALFORMED');
    }
    if (out.length !== e.uncompressedSize) throw new ExtractionError('MALFORMED');
    if ((zlib.crc32(out) >>> 0) !== e.crc32) throw new ExtractionError('MALFORMED');
    return out;
  }
}
