import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import {
  CreateBucketCommand,
  DeleteObjectsCommand,
  HeadBucketCommand,
  ListObjectsV2Command,
  S3Client,
} from '@aws-sdk/client-s3';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildStorageKey, S3StorageAdapter } from '../src/shared/storage/storage';
import type * as HelpersModule from './helpers';

/**
 * S3-compatible storage adapter against a REAL S3 API (e.g. a local MinIO container).
 * SKIPPED unless TEST_S3_ENDPOINT is set, so CI and other developers are unaffected. Example:
 *
 *   TEST_S3_ENDPOINT=http://127.0.0.1:9000 TEST_S3_ACCESS_KEY_ID=<minio user> \
 *   TEST_S3_SECRET_ACCESS_KEY=<minio password> npx vitest run test/storage-s3.test.ts
 *
 * Optional: TEST_S3_BUCKET (default lexflow-test-documents, created if missing), TEST_S3_REGION
 * (default us-east-1), TEST_S3_FORCE_PATH_STYLE (default true, as MinIO needs).
 */
const ENDPOINT = process.env.TEST_S3_ENDPOINT;
const S3 = {
  endpoint: ENDPOINT ?? '',
  region: process.env.TEST_S3_REGION ?? 'us-east-1',
  bucket: process.env.TEST_S3_BUCKET ?? 'lexflow-test-documents',
  accessKeyId: process.env.TEST_S3_ACCESS_KEY_ID ?? '',
  secretAccessKey: process.env.TEST_S3_SECRET_ACCESS_KEY ?? '',
  forcePathStyle: (process.env.TEST_S3_FORCE_PATH_STYLE ?? 'true') === 'true',
};

const readAll = async (stream: Readable): Promise<Buffer> => {
  const chunks: Buffer[] = [];
  for await (const c of stream) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c as Uint8Array));
  return Buffer.concat(chunks);
};

describe.skipIf(!ENDPOINT)('S3-compatible storage (live S3 API)', () => {
  let raw: S3Client;
  const prefixes: string[] = [];

  beforeAll(async () => {
    raw = new S3Client({
      endpoint: S3.endpoint,
      region: S3.region,
      forcePathStyle: S3.forcePathStyle,
      credentials: { accessKeyId: S3.accessKeyId, secretAccessKey: S3.secretAccessKey },
    });
    try {
      await raw.send(new HeadBucketCommand({ Bucket: S3.bucket }));
    } catch {
      await raw.send(new CreateBucketCommand({ Bucket: S3.bucket }));
    }
  });

  afterAll(async () => {
    // Remove every object this file created.
    for (const prefix of prefixes) {
      const listed = await raw.send(new ListObjectsV2Command({ Bucket: S3.bucket, Prefix: prefix }));
      const keys = (listed.Contents ?? []).map((o) => ({ Key: o.Key! }));
      if (keys.length)
        await raw.send(new DeleteObjectsCommand({ Bucket: S3.bucket, Delete: { Objects: keys } }));
    }
    raw.destroy();
  });

  const listKeys = async (prefix: string) =>
    ((await raw.send(new ListObjectsV2Command({ Bucket: S3.bucket, Prefix: prefix }))).Contents ?? []).map(
      (o) => o.Key!,
    );

  describe('adapter', () => {
    const adapter = () => new S3StorageAdapter({ ...S3, serverSideEncryption: undefined });

    it('put → exists → stream back byte-for-byte → remove', async () => {
      const s = adapter();
      const orgId = randomUUID();
      prefixes.push(`${orgId}/`);
      const key = buildStorageKey(orgId, randomUUID(), 1, randomUUID());
      const data = Buffer.concat([Buffer.from('%PDF-1.4 synthetic\n'), Buffer.alloc(300_000, 7)]);

      expect(await s.exists(key)).toBe(false);
      await s.put(key, data);
      expect(await s.exists(key)).toBe(true);
      expect((await readAll(await s.createReadStream(key))).equals(data)).toBe(true);
      await s.remove(key);
      expect(await s.exists(key)).toBe(false);
      s.destroy();
    });

    it('rejects keys that are not vault keys (no path tricks reach the bucket)', async () => {
      const s = adapter();
      await expect(s.put('../escape.bin', Buffer.from('x'))).rejects.toThrow(/Invalid storage key/);
      await expect(s.exists('a/b/c')).rejects.toThrow(/Invalid storage key/);
      s.destroy();
    });

    it('check(): true for the bucket, false for a bucket that does not exist (never throws)', async () => {
      const s = adapter();
      expect(await s.check()).toBe(true);
      const missing = new S3StorageAdapter({ ...S3, bucket: `lexflow-missing-${randomUUID().slice(0, 8)}` });
      expect(await missing.check()).toBe(false);
      s.destroy();
      missing.destroy();
    });

    it('wrong credentials fail loudly (not reported as "file missing")', async () => {
      const s = new S3StorageAdapter({ ...S3, secretAccessKey: 'wrong-placeholder-secret' });
      const key = buildStorageKey(randomUUID(), randomUUID(), 1, randomUUID());
      await expect(s.exists(key)).rejects.toThrow();
      s.destroy();
    });
  });

  describe('documents API end-to-end with STORAGE_PROVIDER=s3', () => {
    type Helpers = typeof HelpersModule;
    let h: Helpers;
    let disconnect: () => Promise<unknown>;

    beforeAll(async () => {
      vi.resetModules();
      Object.assign(process.env, {
        STORAGE_PROVIDER: 's3',
        S3_ENDPOINT: S3.endpoint,
        S3_REGION: S3.region,
        S3_BUCKET: S3.bucket,
        S3_ACCESS_KEY_ID: S3.accessKeyId,
        S3_SECRET_ACCESS_KEY: S3.secretAccessKey,
        S3_FORCE_PATH_STYLE: String(S3.forcePathStyle),
      });
      h = await import('./helpers.js');
      disconnect = (await import('../src/shared/db/prisma.js')).disconnectDatabases;
    });
    afterAll(async () => {
      await disconnect();
    });

    const binary = (t: ReturnType<ReturnType<Helpers['as']>['get']>) =>
      t.buffer(true).parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });

    it('upload, download, new version and version download all go through the bucket', async () => {
      const firm = await h.ownerAsLawyer(await h.registerFirm('S3Vault'));
      prefixes.push(`${firm.organizationId}/`);
      const caseId = (await h.createCase(firm, await h.createClient(firm))).id;

      const v1 = h.tinyPdf();
      const up = await h
        .as(firm)
        .upload(
          '/documents',
          { caseId, category: 'PLEADING' },
          { name: 'Plaint.pdf', content: v1, type: 'application/pdf' },
        );
      expect(up.status).toBe(201);
      const id = up.body.data.id as string;
      expect(await listKeys(`${firm.organizationId}/${id}/`)).toHaveLength(1);

      const d1 = await binary(h.as(firm).get(`/documents/${id}/download`));
      expect(d1.status).toBe(200);
      expect((d1.body as Buffer).equals(v1)).toBe(true);

      const v2 = Buffer.concat([v1, Buffer.from('% amended (synthetic)\n', 'latin1')]);
      const up2 = await h
        .as(firm)
        .upload(
          `/documents/${id}/versions`,
          {},
          { name: 'Plaint v2.pdf', content: v2, type: 'application/pdf' },
        );
      expect(up2.status).toBe(201);
      expect(up2.body.data.currentVersion).toBe(2);
      const keys = await listKeys(`${firm.organizationId}/${id}/`);
      expect(keys).toHaveLength(2);
      expect(keys.every((k) => /\/v[12]-[0-9a-f-]{36}\.bin$/.test(k))).toBe(true);

      const latest = await binary(h.as(firm).get(`/documents/${id}/download`));
      expect((latest.body as Buffer).equals(v2)).toBe(true);

      const versions = await h.as(firm).get(`/documents/${id}/versions`);
      const first = (versions.body.data as { id: string; versionNumber: number }[]).find(
        (v) => v.versionNumber === 1,
      )!;
      const old = await binary(h.as(firm).get(`/documents/${id}/versions/${first.id}/download`));
      expect(old.status).toBe(200);
      expect((old.body as Buffer).equals(v1)).toBe(true);
    });

    it('integration status: storage provider s3, healthy, without bucket name or endpoint', async () => {
      const owner = await h.registerFirm('S3Health');
      const res = await h.as(owner).get('/organizations/current/integrations');
      expect(res.status).toBe(200);
      expect(res.body.data.storage).toMatchObject({ enabled: true, provider: 's3', healthy: true });
      const json = JSON.stringify(res.body);
      expect(json).not.toContain(S3.bucket);
      expect(json).not.toContain(new URL(S3.endpoint).host);
    });
  });
});
