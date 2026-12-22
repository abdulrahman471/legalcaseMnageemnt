/**
 * Validation of PII encryption keys, kept free of other imports so the environment loader can use
 * it without a circular dependency.
 */
const KEY_BYTES = 32;
const B64 = /^[A-Za-z0-9+/]+={0,2}$/;

/**
 * Decodes a key from standard base64 and refuses anything that is not exactly 32 canonical bytes
 * or is obviously not random (for example all zeros). Throws a message naming the setting only.
 */
export function parsePiiKey(value: string | undefined, label: string): Buffer {
  const v = (value ?? '').trim();
  if (!v) throw new Error(`${label} is missing`);
  if (!B64.test(v)) throw new Error(`${label} must be standard base64`);
  const key = Buffer.from(v, 'base64');
  if (key.length !== KEY_BYTES) throw new Error(`${label} must decode to exactly ${KEY_BYTES} bytes`);
  if (key.toString('base64').replace(/=+$/, '') !== v.replace(/=+$/, '')) throw new Error(`${label} is not canonical base64`);
  // 32 random bytes have fewer than 8 distinct values with negligible probability.
  if (new Set(key).size < 8) throw new Error(`${label} is not random (generate it with crypto.randomBytes(32))`);
  return key;
}

