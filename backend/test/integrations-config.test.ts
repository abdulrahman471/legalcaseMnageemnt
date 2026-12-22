import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveIntegrations } from '../src/config/integrations';
import { RESEND_SMTP, smtpTransportOptions } from '../src/shared/email/email';
import { addMember, as, registerFirm } from './helpers';

/**
 * Priority-1 integration foundation: startup validation (fail fast, names only), the central
 * integration config, the Resend transport derivation and the admin integration-status endpoint.
 * No real credential is used anywhere: obviously fake placeholder strings only.
 */

/** Re-imports config/env with extra environment variables; returns the module or the startup error. */
async function loadEnv(extra: Record<string, string>) {
  vi.resetModules();
  for (const [k, v] of Object.entries(extra)) vi.stubEnv(k, v);
  return import('../src/config/env.js');
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('startup validation of integration settings', () => {
  it('development and tests need no integration credential at all', async () => {
    const { config } = await loadEnv({});
    const i = resolveIntegrations(config);
    expect(i.storage).toMatchObject({ enabled: true, provider: 'local', missing: [] });
    expect(i.email).toMatchObject({ enabled: false, provider: 'memory' });
    expect(i.malwareScan).toMatchObject({
      enabled: false,
      provider: 'none',
      missing: ['MALWARE_SCAN', 'CLAMAV_HOST'],
    });
    expect(i.monitoring).toMatchObject({ enabled: false, provider: 'none', missing: ['SENTRY_DSN'] });
  });

  it('empty values (KEY= in .env) count as not set', async () => {
    const { config } = await loadEnv({
      SENTRY_DSN: '',
      S3_ENDPOINT: '',
      CLAMAV_HOST: '',
      RESEND_API_KEY: '',
    });
    expect(config.SENTRY_DSN).toBeUndefined();
    expect(resolveIntegrations(config).monitoring.enabled).toBe(false);
  });

  it('EMAIL_PROVIDER=resend without key or a verifiable sender fails fast, naming the variables only', async () => {
    await expect(loadEnv({ EMAIL_PROVIDER: 'resend' })).rejects.toThrow(/RESEND_API_KEY, EMAIL_FROM/);
  });

  it('STORAGE_PROVIDER=s3 with missing settings fails fast and never echoes a value', async () => {
    const fakeSecret = 'not-a-real-secret-placeholder-value';
    const err = await loadEnv({ STORAGE_PROVIDER: 's3', S3_SECRET_ACCESS_KEY: fakeSecret }).catch(
      (e: unknown) => e as Error,
    );
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toMatch(/S3_BUCKET, S3_REGION, S3_ACCESS_KEY_ID/);
    expect((err as Error).message).not.toContain('S3_SECRET_ACCESS_KEY'); // it IS set
    expect((err as Error).message).not.toContain(fakeSecret);
  });

  it('MALWARE_SCAN=clamav without CLAMAV_HOST fails fast', async () => {
    await expect(loadEnv({ MALWARE_SCAN: 'clamav' })).rejects.toThrow(/CLAMAV_HOST/);
  });

  it('rejects a malformed SENTRY_DSN without echoing it', async () => {
    const err = await loadEnv({ SENTRY_DSN: 'not a url but secret-ish' }).catch((e: unknown) => e as Error);
    expect((err as Error).message).toMatch(/SENTRY_DSN/);
    expect((err as Error).message).not.toContain('secret-ish');
  });

  it('production refuses console/memory email, and warns (does not refuse) on local storage, no scanner, no Sentry', async () => {
    await expect(loadEnv({ NODE_ENV: 'production', EMAIL_PROVIDER: 'memory' })).rejects.toThrow(
      /EMAIL_PROVIDER=memory is not allowed in production/,
    );

    const { config } = await loadEnv({
      NODE_ENV: 'production',
      EMAIL_PROVIDER: 'resend',
      RESEND_API_KEY: 'placeholder-not-a-key',
      EMAIL_FROM: 'LEXFLOW <noreply@firm.example>',
    });
    expect(config.configWarnings.join('\n')).toMatch(/STORAGE_PROVIDER=local/);
    expect(config.configWarnings.join('\n')).toMatch(/MALWARE_SCAN=off/);
    expect(config.configWarnings.join('\n')).toMatch(/SENTRY_DSN is not set/);
    expect(config.configWarnings.join('\n')).not.toContain('placeholder-not-a-key');
  });

  it('integration config objects carry variable names, never values', async () => {
    const { config } = await loadEnv({
      STORAGE_PROVIDER: 's3',
      S3_BUCKET: 'bucket-name-placeholder',
      S3_REGION: 'auto',
      S3_ACCESS_KEY_ID: 'access-key-placeholder',
      S3_SECRET_ACCESS_KEY: 'secret-key-placeholder',
      S3_ENDPOINT: 'https://account-id-placeholder.r2.cloudflarestorage.com',
      MALWARE_SCAN: 'clamav',
      CLAMAV_HOST: 'clamd.internal.placeholder',
      SENTRY_DSN: 'https://public-key-placeholder@o0.ingest.sentry.io/0',
    });
    const i = resolveIntegrations(config);
    expect(i.storage).toMatchObject({ enabled: true, provider: 's3', missing: [] });
    expect(i.malwareScan).toMatchObject({ enabled: true, provider: 'clamav', missing: [] });
    expect(i.monitoring).toMatchObject({ enabled: true, provider: 'sentry', missing: [] });
    const json = JSON.stringify(i);
    for (const v of [
      'bucket-name',
      'access-key',
      'secret-key',
      'account-id',
      'clamd.internal',
      'public-key',
      'sentry.io',
    ]) {
      expect(json).not.toContain(v);
    }
  });
});

describe('Resend email transport (no mail is sent)', () => {
  const base = {
    EMAIL_PROVIDER: 'resend',
    EMAIL_HOST: undefined,
    EMAIL_PORT: undefined,
    EMAIL_USER: undefined,
    EMAIL_PASSWORD: undefined,
    RESEND_API_KEY: 'placeholder-not-a-key',
    NODE_ENV: 'development',
  } as const;

  it('uses smtp.resend.com:465 with implicit TLS, user "resend" and the API key as password', () => {
    const o = smtpTransportOptions(base);
    expect(RESEND_SMTP).toEqual({ host: 'smtp.resend.com', port: 465, user: 'resend' });
    expect(o).toMatchObject({ host: 'smtp.resend.com', port: 465, secure: true, requireTLS: true });
    expect(o.auth).toEqual({ user: 'resend', pass: 'placeholder-not-a-key' });
  });

  it('ignores generic EMAIL_HOST/PORT/USER when the provider is resend', () => {
    const o = smtpTransportOptions({
      ...base,
      EMAIL_HOST: 'mail.example.test',
      EMAIL_PORT: 25,
      EMAIL_USER: 'someone',
    });
    expect(o).toMatchObject({ host: 'smtp.resend.com', port: 465, secure: true });
    expect(o.auth).toEqual({ user: 'resend', pass: 'placeholder-not-a-key' });
  });

  it('refuses resend without an API key', () => {
    expect(() => smtpTransportOptions({ ...base, RESEND_API_KEY: undefined })).toThrow(/RESEND_API_KEY/);
  });

  it('plain SMTP keeps its behaviour: STARTTLS on 587, implicit TLS on 465/2465, TLS required in production', () => {
    const smtp = {
      ...base,
      EMAIL_PROVIDER: 'smtp',
      EMAIL_HOST: 'localhost',
      RESEND_API_KEY: undefined,
    } as const;
    expect(smtpTransportOptions({ ...smtp, EMAIL_PORT: 587 })).toMatchObject({
      port: 587,
      secure: false,
      requireTLS: false,
    });
    expect(smtpTransportOptions({ ...smtp, EMAIL_PORT: 2465 })).toMatchObject({ secure: true });
    expect(smtpTransportOptions({ ...smtp, NODE_ENV: 'production' })).toMatchObject({ requireTLS: true });
  });
});

describe('GET /organizations/current/integrations', () => {
  it('owner (org:manage) sees status per integration — and nothing that identifies hosts, paths or keys', async () => {
    const owner = await registerFirm('Integrations');
    const res = await as(owner).get('/organizations/current/integrations');
    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(Object.keys(d).sort()).toEqual(['ai', 'email', 'malwareScan', 'monitoring', 'storage']);
    for (const v of Object.values(d) as Record<string, unknown>[]) {
      expect(Object.keys(v).sort()).toEqual(['detail', 'enabled', 'healthy', 'provider']);
    }
    expect(d.storage).toMatchObject({ enabled: true, provider: 'local', healthy: true });
    expect(d.email).toMatchObject({ enabled: false, provider: 'memory', healthy: null });
    expect(d.malwareScan).toMatchObject({ enabled: false, healthy: null });
    expect(d.monitoring).toMatchObject({ enabled: false, healthy: null });
    const json = JSON.stringify(res.body);
    expect(json).not.toContain('lexflow-test-uploads'); // storage directory
    expect(json).not.toMatch(/postgres|localhost|127\.0\.0\.1/);
  });

  it('members without org:manage are refused (403)', async () => {
    const owner = await registerFirm('IntegrationsRbac');
    const paralegal = await addMember(owner, 'PARALEGAL');
    const res = await as(paralegal).get('/organizations/current/integrations');
    expect(res.status).toBe(403);
  });

  it('requires authentication (401)', async () => {
    const res = await as({ token: 'not-a-token' }).get('/organizations/current/integrations');
    expect(res.status).toBe(401);
  });
});
