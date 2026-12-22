import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  type ServerSideEncryption,
} from '@aws-sdk/client-s3';
import { config } from '../../config/env';
import { assertNoOpenTransaction } from '../db/prisma';

/**
 * Private document vault (ADR-009). Files are addressed by opaque keys of the form
 *   {organizationId}/{documentId}/v{n}-{uuid}.bin
 * and stored OUTSIDE any web root. There is no static route to this directory: the only way to
 * read a file is the authorized, audited download endpoint, which streams it.
 *
 * Providers: `local` (directory on the API host) and `s3` (any S3-compatible bucket: Cloudflare R2,
 * AWS S3, MinIO). The bucket stays private: no public ACLs and no presigned URLs are ever issued;
 * downloads keep streaming through the API after the access checks.
 */
export interface StorageAdapter {
  readonly provider: string;
  put(key: string, data: Buffer): Promise<void>;
  /** `signal` aborts the request, including before the first byte arrives (a stalled service). */
  createReadStream(key: string, opts?: { signal?: AbortSignal }): Promise<Readable>;
  exists(key: string): Promise<boolean>;
  remove(key: string): Promise<void>;
  /** Cheap reachability check for health reporting (no object is read or written). */
  check(): Promise<boolean>;
}

const KEY_RE = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/v\d+-[0-9a-f-]{36}\.bin$/;

function assertKey(key: string): string {
  if (!KEY_RE.test(key)) throw new Error('Invalid storage key');
  return key;
}

class LocalStorageAdapter implements StorageAdapter {
  readonly provider = 'local';

  constructor(private readonly root: string) {}

  private resolve(key: string): string {
    const full = path.resolve(this.root, assertKey(key));
    if (!full.startsWith(path.resolve(this.root) + path.sep)) throw new Error('Storage key escapes vault');
    return full;
  }

  async put(key: string, data: Buffer): Promise<void> {
    const full = this.resolve(key);
    await fsp.mkdir(path.dirname(full), { recursive: true });
    // 'wx' = fail if it exists: stored objects are immutable.
    await fsp.writeFile(full, data, { flag: 'wx', mode: 0o600 });
  }

  async createReadStream(key: string, opts: { signal?: AbortSignal } = {}): Promise<Readable> {
    const full = this.resolve(key);
    await fsp.access(full, fs.constants.R_OK);
    opts.signal?.throwIfAborted();
    return fs.createReadStream(full, { signal: opts.signal });
  }

  async exists(key: string): Promise<boolean> {
    try {
      await fsp.access(this.resolve(key));
      return true;
    } catch {
      return false;
    }
  }

  async remove(key: string): Promise<void> {
    await fsp.rm(this.resolve(key), { force: true });
  }

  async check(): Promise<boolean> {
    try {
      await fsp.mkdir(this.root, { recursive: true });
      await fsp.access(this.root, fs.constants.R_OK | fs.constants.W_OK);
      return true;
    } catch {
      return false;
    }
  }
}

export interface S3StorageOptions {
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** Required for R2 (`https://<ACCOUNT_ID>.r2.cloudflarestorage.com`) and MinIO; omit for AWS. */
  endpoint?: string;
  forcePathStyle?: boolean;
  /** Optional SSE header. Leave unset for R2, which always encrypts at rest. */
  serverSideEncryption?: ServerSideEncryption;
}

const isNotFound = (err: unknown): boolean => {
  const e = err as { name?: string; $metadata?: { httpStatusCode?: number } };
  return e?.name === 'NotFound' || e?.name === 'NoSuchKey' || e?.$metadata?.httpStatusCode === 404;
};

/** S3-compatible object storage. Keys are the same opaque keys as the local vault. */
export class S3StorageAdapter implements StorageAdapter {
  readonly provider = 's3';
  private readonly client: S3Client;

  constructor(private readonly opts: S3StorageOptions) {
    this.client = new S3Client({
      region: opts.region,
      endpoint: opts.endpoint,
      forcePathStyle: opts.forcePathStyle ?? false,
      credentials: { accessKeyId: opts.accessKeyId, secretAccessKey: opts.secretAccessKey },
      // Only send/validate the newer flexible checksums when an operation requires them: not every
      // S3-compatible service accepts them. Integrity is covered by the SHA-256 stored per version.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
      maxAttempts: 3,
      // A silent or stalled storage service must not hold a request or the extraction worker forever.
      requestHandler: { connectionTimeout: 10_000, requestTimeout: 60_000 },
    });
  }

  async put(key: string, data: Buffer): Promise<void> {
    // Keys embed a fresh UUID, so an object is written once and never overwritten.
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.opts.bucket,
        Key: assertKey(key),
        Body: data,
        ContentLength: data.length,
        ContentType: 'application/octet-stream',
        ...(this.opts.serverSideEncryption ? { ServerSideEncryption: this.opts.serverSideEncryption } : {}),
      }),
    );
  }

  async createReadStream(key: string, opts: { signal?: AbortSignal } = {}): Promise<Readable> {
    const res = await this.client.send(new GetObjectCommand({ Bucket: this.opts.bucket, Key: assertKey(key) }), { abortSignal: opts.signal });
    const body = res.Body;
    if (body instanceof Readable) return body;
    if (body && 'transformToWebStream' in body) {
      return Readable.fromWeb(body.transformToWebStream() as Parameters<typeof Readable.fromWeb>[0]);
    }
    throw new Error('Storage returned an empty object body');
  }

  async exists(key: string): Promise<boolean> {
    try {
      await this.client.send(new HeadObjectCommand({ Bucket: this.opts.bucket, Key: assertKey(key) }));
      return true;
    } catch (err) {
      if (isNotFound(err)) return false;
      throw err;
    }
  }

  async remove(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.opts.bucket, Key: assertKey(key) }));
  }

  async check(): Promise<boolean> {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.opts.bucket }));
      return true;
    } catch {
      return false;
    }
  }

  destroy(): void {
    this.client.destroy();
  }
}

function createStorage(): StorageAdapter {
  if (config.STORAGE_PROVIDER === 's3') {
    // Presence is enforced at startup by config/env.ts; the checks below only narrow the types.
    const { S3_BUCKET, S3_REGION, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY } = config;
    if (!S3_BUCKET || !S3_REGION || !S3_ACCESS_KEY_ID || !S3_SECRET_ACCESS_KEY) {
      throw new Error('STORAGE_PROVIDER=s3 requires S3_BUCKET, S3_REGION, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY');
    }
    return new S3StorageAdapter({
      bucket: S3_BUCKET,
      region: S3_REGION,
      accessKeyId: S3_ACCESS_KEY_ID,
      secretAccessKey: S3_SECRET_ACCESS_KEY,
      endpoint: config.S3_ENDPOINT,
      forcePathStyle: config.S3_FORCE_PATH_STYLE,
      serverSideEncryption: config.S3_SERVER_SIDE_ENCRYPTION,
    });
  }
  return new LocalStorageAdapter(config.storageDir);
}

/** Every call is a potential network round trip (S3), so none may run inside a DB transaction. */
function guarded(adapter: StorageAdapter): StorageAdapter {
  return {
    provider: adapter.provider,
    put: async (key, data) => {
      assertNoOpenTransaction('storage.put');
      return adapter.put(key, data);
    },
    createReadStream: async (key, opts) => {
      assertNoOpenTransaction('storage.createReadStream');
      return adapter.createReadStream(key, opts);
    },
    exists: async (key) => {
      assertNoOpenTransaction('storage.exists');
      return adapter.exists(key);
    },
    remove: async (key) => {
      assertNoOpenTransaction('storage.remove');
      return adapter.remove(key);
    },
    check: () => adapter.check(),
  };
}

export const storage: StorageAdapter = guarded(createStorage());

export const buildStorageKey = (organizationId: string, documentId: string, version: number, uniqueId: string) =>
  `${organizationId}/${documentId}/v${version}-${uniqueId}.bin`;
