import crypto from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runPiiBackfill } from '../src/shared/security/pii-backfill';
import {
  buildPiiKeyring,
  decryptPii,
  decryptWith,
  encryptPii,
  encryptWith,
  needsReencryption,
  needsReencryptionWith,
  parsePiiKey,
  PiiCryptoError,
  type PiiKeyring,
} from '../src/shared/security/pii';
import { addMember, as, registerFirm, type Session } from './helpers';

/**
 * SEC-GAP-03 regression suite: client PAN encryption, from the cipher up to the API and the
 * legacy backfill. Synthetic PANs and keys only.
 */

const key = () => crypto.randomBytes(32).toString('base64');
const ORG = '11111111-1111-4111-8111-111111111111';
const REC = '22222222-2222-4222-8222-222222222222';
const binding = { organizationId: ORG, recordId: REC };
const PAN = 'ABCPE1234F';

const reason = (fn: () => unknown): string => {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(PiiCryptoError);
    expect((err as Error).message).not.toContain(PAN);
    return (err as PiiCryptoError).reason;
  }
  throw new Error('expected a PiiCryptoError');
};

describe('PII cipher (AES-256-GCM, AAD = organization + record)', () => {
  const ring: PiiKeyring = buildPiiKeyring({ currentId: 'k1', currentKey: key() });
  const seg = (v: string) => v.split(':');

  it('round-trips, uses the v1 format with a 12-byte IV and 16-byte tag, and never repeats an IV', () => {
    const a = encryptWith(ring, PAN, binding);
    const b = encryptWith(ring, PAN, binding);
    expect(decryptWith(ring, a, binding)).toBe(PAN);
    expect(a).toMatch(/^v1:k1:[\w-]{16}:[\w-]{22}:[\w-]+$/);
    expect(Buffer.from(seg(a)[2]!, 'base64url')).toHaveLength(12);
    expect(Buffer.from(seg(a)[3]!, 'base64url')).toHaveLength(16);
    expect(a).not.toBe(b);
    expect(a).not.toContain(PAN);
  });

  it('fails for another organization or another client record', () => {
    const ct = encryptWith(ring, PAN, binding);
    expect(reason(() => decryptWith(ring, ct, { ...binding, organizationId: '33333333-3333-4333-8333-333333333333' }))).toBe('authentication');
    expect(reason(() => decryptWith(ring, ct, { ...binding, recordId: '44444444-4444-4444-8444-444444444444' }))).toBe('authentication');
  });

  it('detects tampering with the ciphertext, IV or tag', () => {
    const p = seg(encryptWith(ring, PAN, binding));
    const flip = (s: string) => {
      const b = Buffer.from(s, 'base64url');
      b[0] = b[0]! ^ 1;
      return b.toString('base64url');
    };
    for (const i of [2, 3, 4]) {
      const t = [...p];
      t[i] = flip(t[i]!);
      expect(reason(() => decryptWith(ring, t.join(':'), binding))).toBe('authentication');
    }
  });

  it('rejects an IV that is not 12 bytes, even when the value would otherwise authenticate', () => {
    const k = ring.keys.get('k1')!;
    const iv = crypto.randomBytes(16);
    const c = crypto.createCipheriv('aes-256-gcm', k, iv);
    c.setAAD(Buffer.from(`${ORG}:${REC}`));
    const body = Buffer.concat([c.update(PAN), c.final()]);
    const forged = ['v1', 'k1', iv.toString('base64url'), c.getAuthTag().toString('base64url'), body.toString('base64url')].join(':');
    expect(reason(() => decryptWith(ring, forged, binding))).toBe('format');
  });

  it('rejects truncated or malformed authentication tags', () => {
    const p = seg(encryptWith(ring, PAN, binding));
    const short = [...p];
    short[3] = Buffer.from(p[3]!, 'base64url').subarray(0, 12).toString('base64url');
    expect(() => decryptWith(ring, short.join(':'), binding)).toThrow(/authentication tag/);
    const junk = [...p];
    junk[3] = `${p[3]}!`;
    expect(reason(() => decryptWith(ring, junk.join(':'), binding))).toBe('format');
  });

  it('rejects malformed values', () => {
    const ct = encryptWith(ring, PAN, binding);
    const p = seg(ct);
    const cases = [
      '',
      'not-a-ciphertext',
      `${ct}:extra`,
      p.slice(0, 4).join(':'),
      ['v2', ...p.slice(1)].join(':'),
      ['v1', 'bad id!', ...p.slice(2)].join(':'),
      [...p.slice(0, 4), ''].join(':'),
      [...p.slice(0, 2), `${p[2]}=`, ...p.slice(3)].join(':'), // padded / non-canonical
      [...p.slice(0, 2), `${p[2]}+/`, ...p.slice(3)].join(':'), // standard base64 alphabet
    ];
    for (const v of cases) expect(reason(() => decryptWith(ring, v, binding)), v).toBe('format');
    expect(reason(() => decryptWith(ring, undefined as unknown as string, binding))).toBe('format');
  });

  it('refuses to encrypt or decrypt without a valid organization and record binding', () => {
    const ct = encryptWith(ring, PAN, binding);
    for (const b of [
      { organizationId: '', recordId: REC },
      { organizationId: ORG, recordId: '' },
      { organizationId: 'a:b', recordId: REC },
      { organizationId: undefined as unknown as string, recordId: REC },
    ]) {
      expect(reason(() => encryptWith(ring, PAN, b))).toBe('binding');
      expect(reason(() => decryptWith(ring, ct, b))).toBe('binding');
    }
    expect(reason(() => encryptWith(ring, '', binding))).toBe('plaintext');
  });

  it('reports a value written with a key that is not configured', () => {
    const other = buildPiiKeyring({ currentId: 'k9', currentKey: key() });
    expect(reason(() => decryptWith(ring, encryptWith(other, PAN, binding), binding))).toBe('unknown_key');
  });

  it('rotates keys: old values decrypt with a previous key, new writes use the current one', () => {
    const oldKey = key();
    const before = buildPiiKeyring({ currentId: 'k1', currentKey: oldKey });
    const legacy = encryptWith(before, PAN, binding);

    const after = buildPiiKeyring({ currentId: 'k2', currentKey: key(), previousKeys: `k1:${oldKey}` });
    expect(decryptWith(after, legacy, binding)).toBe(PAN);
    expect(needsReencryptionWith(after, legacy)).toBe(true);
    const fresh = encryptWith(after, PAN, binding);
    expect(fresh.startsWith('v1:k2:')).toBe(true);
    expect(needsReencryptionWith(after, fresh)).toBe(false);

    // Retiring the old key before re-encryption makes old values unreadable, never silently wrong.
    const retired = buildPiiKeyring({ currentId: 'k2', currentKey: key() });
    expect(reason(() => decryptWith(retired, legacy, binding))).toBe('unknown_key');
  });
});

describe('PII key configuration', () => {
  it('requires a canonical, random 32-byte base64 key', () => {
    const good = key();
    expect(parsePiiKey(good, 'K')).toHaveLength(32);
    expect(() => parsePiiKey(undefined, 'K')).toThrow(/missing/);
    expect(() => parsePiiKey('', 'K')).toThrow(/missing/);
    expect(() => parsePiiKey('replace_with_32_random_bytes_base64', 'K')).toThrow();
    expect(() => parsePiiKey(crypto.randomBytes(16).toString('base64'), 'K')).toThrow(/32 bytes/);
    expect(() => parsePiiKey(`${good.slice(0, 10)}!!${good.slice(10)}`, 'K')).toThrow(/base64/);
    expect(() => parsePiiKey(Buffer.alloc(32).toString('base64'), 'K')).toThrow(/not random/);
    expect(() => parsePiiKey(Buffer.alloc(32, 7).toString('base64'), 'K')).toThrow(/not random/);
  });

  it('never echoes key material in its errors', () => {
    const weak = Buffer.alloc(32).toString('base64');
    expect(() => parsePiiKey(weak, 'PII_ENCRYPTION_KEY')).toThrow(/^PII_ENCRYPTION_KEY is not random/);
    try {
      parsePiiKey(weak, 'PII_ENCRYPTION_KEY');
    } catch (err) {
      expect((err as Error).message).not.toContain(weak);
    }
  });

  it('rejects ambiguous key rings', () => {
    const k = key();
    expect(() => buildPiiKeyring({ currentId: 'k1', currentKey: undefined })).toThrow(/missing/);
    expect(() => buildPiiKeyring({ currentId: 'bad id', currentKey: k })).toThrow(/KEY_ID/);
    expect(() => buildPiiKeyring({ currentId: 'k2', currentKey: k, previousKeys: `k2:${key()}` })).toThrow(/repeats the current key id/);
    expect(() => buildPiiKeyring({ currentId: 'k3', currentKey: k, previousKeys: `k1:${key()},k1:${key()}` })).toThrow(/twice/);
    expect(() => buildPiiKeyring({ currentId: 'k3', currentKey: k, previousKeys: `${key()}` })).toThrow(/entries/);
    expect(() => buildPiiKeyring({ currentId: 'k3', currentKey: k, previousKeys: `k1:${Buffer.alloc(32).toString('base64')}` })).toThrow(/not random/);
  });
});

// ---------------------------------------------------------------- API and database

const owner = new PrismaClient({ datasourceUrl: process.env.DIRECT_DATABASE_URL }); // lexflow_migrator
afterAll(async () => owner.$disconnect());

/** Reads or writes rows as the schema owner with the bypass (test setup and inspection only). */
const asOwner = <T>(fn: (tx: Parameters<Parameters<typeof owner.$transaction>[0]>[0]) => Promise<T>) =>
  owner.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.rls_bypass', 'on', true)`;
    return fn(tx);
  });

const storedPan = (id: string) =>
  asOwner((tx) => tx.client.findUniqueOrThrow({ where: { id }, select: { pan: true, panCiphertext: true, panLast4: true } }));

const newClient = async (s: Session, pan: string | null = PAN, name = 'Synthetic PAN Client') => {
  const res = await as(s).post('/clients', { clientType: 'INDIVIDUAL', name, ...(pan ? { pan } : {}) });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.data.id as string;
};

/** No plaintext and no storage representation of the PAN anywhere in a response body. */
const expectNoPanLeak = (body: unknown, pan = PAN) => {
  const text = JSON.stringify(body);
  expect(text).not.toContain(pan);
  expect(text).not.toMatch(/"pan"|"panCiphertext"|"panLast4"|"v1:/);
};

describe('PAN through the API', () => {
  let A: Session;
  let B: Session;
  beforeAll(async () => {
    A = await registerFirm('PanApiA');
    B = await registerFirm('PanApiB');
  });

  it('create and update persist ciphertext + last four only, and every ordinary response is masked', async () => {
    const created = await as(A).post('/clients', { clientType: 'INDIVIDUAL', name: 'Masked Holder', pan: 'abcpe1234f' });
    expect(created.status).toBe(201);
    expect(created.body.data.panMasked).toBe('XXXXXX234F');
    expectNoPanLeak(created.body);
    const id = created.body.data.id as string;

    const row = await storedPan(id);
    expect(row.pan).toBeNull();
    expect(row.panLast4).toBe('234F');
    expect(decryptPii(row.panCiphertext!, { organizationId: A.organizationId, recordId: id })).toBe(PAN);

    const detail = await as(A).get(`/clients/${id}`);
    expect(detail.body.data.panMasked).toBe('XXXXXX234F');
    expectNoPanLeak(detail.body);
    const list = await as(A).get('/clients?search=Masked');
    expect(list.body.data.some((c: { id: string }) => c.id === id)).toBe(true);
    expectNoPanLeak(list.body);

    const updated = await as(A).patch(`/clients/${id}`, { pan: 'ZZZPE9876Q' });
    expect(updated.body.data.panMasked).toBe('XXXXXX876Q');
    expectNoPanLeak(updated.body, 'ZZZPE9876Q');
    const after = await storedPan(id);
    expect(after.pan).toBeNull();
    expect(after.panCiphertext).not.toBe(row.panCiphertext);
    expect(decryptPii(after.panCiphertext!, { organizationId: A.organizationId, recordId: id })).toBe('ZZZPE9876Q');

    // Editing another field keeps the PAN as it was.
    await as(A).patch(`/clients/${id}`, { occupation: 'Trader' });
    expect((await storedPan(id)).panCiphertext).toBe(after.panCiphertext);
  });

  it('only members with clients:pii_reveal can reveal; the reveal is audited and not cacheable', async () => {
    const id = await newClient(A);
    const lawyer = await addMember(A, 'LAWYER');
    const denied = await as(lawyer).post(`/clients/${id}/pii-reveal`);
    expect(denied.status).toBe(403);
    expectNoPanLeak(denied.body);
    // The lawyer can still read the client, masked.
    const seen = await as(lawyer).get(`/clients/${id}`);
    expect(seen.status).toBe(200);
    expectNoPanLeak(seen.body);

    const other = await as(B).post(`/clients/${id}/pii-reveal`);
    expect(other.status).toBe(404);
    expectNoPanLeak(other.body);

    const ok = await as(A).post(`/clients/${id}/pii-reveal`);
    expect(ok.status).toBe(200);
    expect(ok.body.data).toEqual({ id, pan: PAN });
    expect(ok.headers['cache-control']).toMatch(/no-store/);

    const audits = await asOwner((tx) =>
      tx.auditLog.findMany({ where: { organizationId: A.organizationId, resourceId: id }, select: { action: true, actorUserId: true, metadataJson: true } }),
    );
    const reveals = audits.filter((a) => a.action === 'client.pii_reveal');
    expect(reveals).toHaveLength(1);
    expect(reveals[0]!.actorUserId).toBe(A.userId);
    expect(JSON.stringify(audits)).not.toContain(PAN);
  });

  it('a ciphertext copied to another client or into another firm does not reveal; the failure is audited', async () => {
    const source = await newClient(A, 'SRCPE1111S');
    const sameFirm = await newClient(A, 'DSTPE2222D');
    const otherFirm = await newClient(B, 'OTHPE3333O');
    const stolen = (await storedPan(source)).panCiphertext!;

    await asOwner((tx) => tx.client.update({ where: { id: sameFirm }, data: { panCiphertext: stolen } }));
    await asOwner((tx) => tx.client.update({ where: { id: otherFirm }, data: { panCiphertext: stolen } }));

    for (const [s, id] of [
      [A, sameFirm],
      [B, otherFirm],
    ] as const) {
      const res = await as(s).post(`/clients/${id}/pii-reveal`);
      expect(res.status).toBe(500);
      expect(res.body.error.code).toBe('PII_UNREADABLE');
      expect(JSON.stringify(res.body)).not.toMatch(/SRCPE1111S|DSTPE2222D|OTHPE3333O|v1:/);
      const failed = await asOwner((tx) =>
        tx.auditLog.findMany({ where: { organizationId: s.organizationId, resourceId: id, action: { startsWith: 'client.pii_reveal' } } }),
      );
      expect(failed.map((f) => f.action)).toEqual(['client.pii_reveal_failed']);
      expect(failed[0]!.metadataJson).toMatchObject({ reason: 'authentication' });
    }

    // The duplicate check treats an unreadable value as "no match" instead of failing.
    const dup = await as(A).post('/clients/duplicate-check', { pan: 'SRCPE1111S' });
    expect(dup.status).toBe(200);
    expect(dup.body.data.map((d: { id: string }) => d.id)).toEqual([source]);
  });

  it('a legacy plaintext row is shown masked, revealed, and encrypted on its next save', async () => {
    const id = await newClient(A, null, 'Legacy Holder');
    await asOwner((tx) => tx.client.update({ where: { id }, data: { pan: 'LEGPN1234X', panCiphertext: null, panLast4: null } }));

    const detail = await as(A).get(`/clients/${id}`);
    expect(detail.body.data.panMasked).toBe('XXXXXX234X');
    expectNoPanLeak(detail.body, 'LEGPN1234X');
    expect((await as(A).post(`/clients/${id}/pii-reveal`)).body.data.pan).toBe('LEGPN1234X');

    await as(A).patch(`/clients/${id}`, { occupation: 'Farmer' });
    const row = await storedPan(id);
    expect(row.pan).toBeNull();
    expect(row.panLast4).toBe('234X');
    expect(decryptPii(row.panCiphertext!, { organizationId: A.organizationId, recordId: id })).toBe('LEGPN1234X');
  });
});

describe('PII backfill (scoped to one test firm)', () => {
  let F: Session;
  const legacyKeyring = () =>
    // Same bytes as the retired test key configured in test/test-env.ts (PII_ENCRYPTION_PREVIOUS_KEYS).
    buildPiiKeyring({ currentId: 'test0', currentKey: Buffer.from('lexflow-retired-test-pii-key-042').toString('base64') });

  beforeAll(async () => {
    F = await registerFirm('PanBackfill');
  });

  it('dry run changes nothing; apply encrypts, re-keys, skips unreadable values; a re-run is a no-op', async () => {
    const plain = await newClient(F, null, 'Plain Legacy');
    const oldKeyed = await newClient(F, null, 'Old Key');
    const unreadable = await newClient(F, null, 'Unknown Key');
    const current = await newClient(F, 'CURPE5555C', 'Current Key');
    const short = await newClient(F, null, 'Short Legacy');
    const bindingOf = (id: string) => ({ organizationId: F.organizationId, recordId: id });

    const oldCt = encryptWith(legacyKeyring(), 'OLDPE4444K', bindingOf(oldKeyed));
    const foreign = encryptWith(buildPiiKeyring({ currentId: 'gone1', currentKey: key() }), 'GONPE6666G', bindingOf(unreadable));
    await asOwner(async (tx) => {
      await tx.client.update({ where: { id: plain }, data: { pan: 'PLNPE7777P', panCiphertext: null, panLast4: null } });
      await tx.client.update({ where: { id: oldKeyed }, data: { pan: null, panCiphertext: oldCt, panLast4: '444K' } });
      await tx.client.update({ where: { id: unreadable }, data: { pan: null, panCiphertext: foreign, panLast4: '666G' } });
      await tx.client.update({ where: { id: short }, data: { pan: 'AB1', panCiphertext: null, panLast4: null } });
    });
    const currentCt = (await storedPan(current)).panCiphertext;

    const dry = await runPiiBackfill(owner, { apply: false, organizationId: F.organizationId, batchSize: 2 });
    expect(dry).toEqual({ scanned: 5, encrypted: 2, rotated: 1, skippedChanged: 0, unreadable: 1 });
    expect((await storedPan(plain)).pan).toBe('PLNPE7777P');
    expect((await storedPan(oldKeyed)).panCiphertext).toBe(oldCt);

    const applied = await runPiiBackfill(owner, { apply: true, organizationId: F.organizationId, batchSize: 2 });
    expect(applied).toEqual({ scanned: 5, encrypted: 2, rotated: 1, skippedChanged: 0, unreadable: 1 });

    const p = await storedPan(plain);
    expect(p.pan).toBeNull();
    expect(p.panLast4).toBe('777P');
    expect(decryptPii(p.panCiphertext!, bindingOf(plain))).toBe('PLNPE7777P');

    const r = await storedPan(oldKeyed);
    expect(r.panCiphertext!.startsWith('v1:test1:')).toBe(true);
    expect(needsReencryption(r.panCiphertext!)).toBe(false);
    expect(decryptPii(r.panCiphertext!, bindingOf(oldKeyed))).toBe('OLDPE4444K');

    expect((await storedPan(unreadable)).panCiphertext).toBe(foreign); // left untouched
    expect((await storedPan(current)).panCiphertext).toBe(currentCt); // already current
    const s = await storedPan(short);
    expect(s.pan).toBeNull();
    expect(s.panLast4).toBeNull(); // fewer than four characters: no masked tail, value preserved
    expect(decryptPii(s.panCiphertext!, bindingOf(short))).toBe('AB1');

    // Through the API, the re-keyed and backfilled values reveal correctly.
    expect((await as(F).post(`/clients/${oldKeyed}/pii-reveal`)).body.data.pan).toBe('OLDPE4444K');
    expect((await as(F).post(`/clients/${plain}/pii-reveal`)).body.data.pan).toBe('PLNPE7777P');

    const again = await runPiiBackfill(owner, { apply: true, organizationId: F.organizationId });
    expect(again).toEqual({ scanned: 5, encrypted: 0, rotated: 0, skippedChanged: 0, unreadable: 1 });
  });

  it('never overwrites a PAN that was changed while the backfill was running', async () => {
    const id = await newClient(F, null, 'Concurrent Edit');
    await asOwner((tx) => tx.client.update({ where: { id }, data: { pan: 'STLPE8888S', panCiphertext: null, panLast4: null } }));

    const result = await runPiiBackfill(owner, {
      apply: true,
      organizationId: F.organizationId,
      // A user edits the PAN after the batch was read and before it is written.
      beforeWrite: async () => {
        const res = await as(F).patch(`/clients/${id}`, { pan: 'NEWPE9999N' });
        expect(res.status).toBe(200);
      },
    });
    expect(result.skippedChanged).toBeGreaterThanOrEqual(1);
    const row = await storedPan(id);
    expect(row.pan).toBeNull();
    expect(decryptPii(row.panCiphertext!, { organizationId: F.organizationId, recordId: id })).toBe('NEWPE9999N');
  });
});

describe('PII backfill role guard', () => {
  it('refuses to run as a role that cannot bypass RLS instead of reporting "scanned 0"', async () => {
    const appRole = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL }); // lexflow_app
    try {
      await expect(runPiiBackfill(appRole, { apply: false })).rejects.toThrow(/cannot bypass row-level security/);
    } finally {
      await appRole.$disconnect();
    }
  });
});

describe('application key ring', () => {
  it('encrypts with the configured current key and still reads the retired test key', () => {
    const ct = encryptPii(PAN, binding);
    expect(ct.startsWith('v1:test1:')).toBe(true);
    const old = encryptWith(
      buildPiiKeyring({ currentId: 'test0', currentKey: Buffer.from('lexflow-retired-test-pii-key-042').toString('base64') }),
      PAN,
      binding,
    );
    expect(decryptPii(old, binding)).toBe(PAN);
    expect(needsReencryption(old)).toBe(true);
  });
});
