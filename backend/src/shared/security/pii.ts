import crypto from 'node:crypto';
import { config } from '../../config/env';
import { parsePiiKey } from './pii-key';

export { parsePiiKey };

/**
 * Field-level encryption for personal identifiers (SEC-GAP-03): AES-256-GCM with a random 96-bit
 * IV per value, a full 128-bit authentication tag, and the owning record bound in as additional
 * authenticated data (AAD), so a ciphertext copied onto another client or into another firm fails
 * to decrypt.
 *
 * Stored format (unchanged since v1, so existing values keep decrypting):
 *   v1:<keyId>:<iv b64url, 12 bytes>:<tag b64url, 16 bytes>:<ciphertext b64url, ≥1 byte>
 * AAD: "<organizationId>:<recordId>", both UUIDs (validated, so the join cannot be ambiguous).
 *
 * Parsing is strict: exactly five segments, canonical unpadded base64url, exact IV and tag lengths.
 * Key rotation: set a new PII_ENCRYPTION_KEY / _KEY_ID and move the old pair into
 * PII_ENCRYPTION_PREVIOUS_KEYS ("id:base64,..."); old values still decrypt, new writes use the new
 * key, and `pii:backfill --apply` re-encrypts the backlog.
 *
 * Errors never contain plaintext or key material.
 */
const VERSION = 'v1';
const IV_BYTES = 12;
const TAG_BYTES = 16;
const MAX_PLAINTEXT_CHARS = 1024;
export const PII_KEY_ID_PATTERN = /^[A-Za-z0-9_-]{1,16}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const B64URL = /^[A-Za-z0-9_-]+$/;

export type PiiErrorReason = 'format' | 'unknown_key' | 'authentication' | 'binding' | 'plaintext';

/** A stored value or binding that cannot be used. The message is safe to log. */
export class PiiCryptoError extends Error {
  constructor(
    readonly reason: PiiErrorReason,
    message: string,
  ) {
    super(message);
    this.name = 'PiiCryptoError';
  }
}

export interface PiiBinding {
  organizationId: string;
  recordId: string;
}

export interface PiiKeyring {
  currentId: string;
  keys: ReadonlyMap<string, Buffer>;
}

/** Builds and validates a keyring. Previous keys are "id:base64" entries separated by commas. */
export function buildPiiKeyring(opts: { currentId: string; currentKey: string | undefined; previousKeys?: string }): PiiKeyring {
  if (!PII_KEY_ID_PATTERN.test(opts.currentId)) throw new Error('PII_ENCRYPTION_KEY_ID must be 1-16 of A-Z a-z 0-9 _ -');
  const keys = new Map<string, Buffer>();
  for (const entry of (opts.previousKeys ?? '').split(',').map((e) => e.trim()).filter(Boolean)) {
    const sep = entry.indexOf(':');
    const id = sep > 0 ? entry.slice(0, sep) : '';
    if (!PII_KEY_ID_PATTERN.test(id)) throw new Error('PII_ENCRYPTION_PREVIOUS_KEYS entries must be "id:<32-byte base64>" with a valid id');
    if (id === opts.currentId) throw new Error(`PII_ENCRYPTION_PREVIOUS_KEYS repeats the current key id "${id}"`);
    if (keys.has(id)) throw new Error(`PII_ENCRYPTION_PREVIOUS_KEYS lists key id "${id}" twice`);
    keys.set(id, parsePiiKey(entry.slice(sep + 1), `PII_ENCRYPTION_PREVIOUS_KEYS["${id}"]`));
  }
  keys.set(opts.currentId, parsePiiKey(opts.currentKey, 'PII_ENCRYPTION_KEY'));
  return { currentId: opts.currentId, keys };
}

function assertBinding(binding: PiiBinding): void {
  if (!binding || !UUID.test(binding.organizationId ?? '') || !UUID.test(binding.recordId ?? '')) {
    throw new PiiCryptoError('binding', 'PII binding needs a valid organization id and record id');
  }
}

const aadFor = (binding: PiiBinding) => Buffer.from(`${binding.organizationId}:${binding.recordId}`, 'utf8');

/** Strict, canonical, unpadded base64url (what this module writes). */
function decodeSegment(segment: string, name: string): Buffer {
  if (!B64URL.test(segment)) throw new PiiCryptoError('format', `PII ciphertext ${name} is not base64url`);
  const bytes = Buffer.from(segment, 'base64url');
  if (bytes.toString('base64url') !== segment) throw new PiiCryptoError('format', `PII ciphertext ${name} is not canonical base64url`);
  return bytes;
}

interface ParsedValue {
  keyId: string;
  iv: Buffer;
  tag: Buffer;
  ciphertext: Buffer;
}

function parseStored(stored: string): ParsedValue {
  if (typeof stored !== 'string') throw new PiiCryptoError('format', 'Unrecognised PII ciphertext format');
  const parts = stored.split(':');
  if (parts.length !== 5) throw new PiiCryptoError('format', 'Unrecognised PII ciphertext format');
  const [version, keyId, iv, tag, ct] = parts as [string, string, string, string, string];
  if (version !== VERSION) throw new PiiCryptoError('format', 'Unsupported PII ciphertext version');
  if (!PII_KEY_ID_PATTERN.test(keyId)) throw new PiiCryptoError('format', 'Invalid PII key id');
  const parsed = {
    keyId,
    iv: decodeSegment(iv, 'IV'),
    tag: decodeSegment(tag, 'authentication tag'),
    ciphertext: decodeSegment(ct, 'body'),
  };
  if (parsed.iv.length !== IV_BYTES) throw new PiiCryptoError('format', `Invalid PII IV (must be ${IV_BYTES} bytes)`);
  // Only full 16-byte tags are accepted: a truncated tag would weaken GCM authentication.
  if (parsed.tag.length !== TAG_BYTES) throw new PiiCryptoError('format', 'Invalid PII authentication tag');
  if (parsed.ciphertext.length === 0) throw new PiiCryptoError('format', 'Empty PII ciphertext');
  return parsed;
}

export function encryptWith(keyring: PiiKeyring, plaintext: string, binding: PiiBinding): string {
  assertBinding(binding);
  if (typeof plaintext !== 'string' || plaintext.length === 0 || plaintext.length > MAX_PLAINTEXT_CHARS) {
    throw new PiiCryptoError('plaintext', 'PII value to encrypt must be a non-empty string');
  }
  const key = keyring.keys.get(keyring.currentId);
  if (!key) throw new PiiCryptoError('unknown_key', 'The current PII key is not configured');
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(aadFor(binding));
  const ct = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, keyring.currentId, iv.toString('base64url'), tag.toString('base64url'), ct.toString('base64url')].join(':');
}

/** Throws PiiCryptoError if the value is malformed, tampered with, bound to another record, or its key is unknown. */
export function decryptWith(keyring: PiiKeyring, stored: string, binding: PiiBinding): string {
  assertBinding(binding);
  const v = parseStored(stored);
  const key = keyring.keys.get(v.keyId);
  if (!key) throw new PiiCryptoError('unknown_key', `PII key "${v.keyId}" is not configured`);
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, v.iv, { authTagLength: TAG_BYTES });
    decipher.setAAD(aadFor(binding));
    decipher.setAuthTag(v.tag);
    return Buffer.concat([decipher.update(v.ciphertext), decipher.final()]).toString('utf8');
  } catch {
    throw new PiiCryptoError('authentication', 'PII value failed authentication (tampered, wrong key, or bound to another record)');
  }
}

/** True when the value was not written with the current key (rotation backlog, or unreadable). */
export function needsReencryptionWith(keyring: PiiKeyring, stored: string): boolean {
  const parts = typeof stored === 'string' ? stored.split(':') : [];
  return parts.length !== 5 || parts[0] !== VERSION || parts[1] !== keyring.currentId;
}

// The application keyring, validated once at startup so a bad key fails fast.
const keyring = buildPiiKeyring({
  currentId: config.PII_ENCRYPTION_KEY_ID,
  currentKey: config.PII_ENCRYPTION_KEY,
  previousKeys: config.PII_ENCRYPTION_PREVIOUS_KEYS,
});

export const encryptPii = (plaintext: string, binding: PiiBinding): string => encryptWith(keyring, plaintext, binding);
export const decryptPii = (stored: string, binding: PiiBinding): string => decryptWith(keyring, stored, binding);
export const needsReencryption = (stored: string): boolean => needsReencryptionWith(keyring, stored);
