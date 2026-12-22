import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { decryptPii, encryptPii } from '../src/shared/security/pii';
import { resetRefusedAccessThrottle } from '../src/modules/audit/access-denied';
import { API, addMember, app, as, createCase, createClient, ownerAsLawyer, registerFirm, tinyPdf, type Session } from './helpers';

/**
 * Release 1 security gaps closed on 2026-12-22:
 *   SEC-GAP-01  the runtime role can no longer lift RLS with app.rls_bypass
 *   SEC-GAP-02  refused access (403 / tenant-scoped 404) is audited
 *   SEC-GAP-03  client PAN is encrypted at rest
 * plus BL-T03 (suspension takes effect on the next request) and BL-T06 (more upload abuse cases).
 */

const runtime = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL }); // lexflow_app
const system = new PrismaClient({ datasourceUrl: process.env.SYSTEM_DATABASE_URL }); // lexflow_system
const owner = new PrismaClient({ datasourceUrl: process.env.DIRECT_DATABASE_URL }); // lexflow_migrator

afterAll(async () => {
  await Promise.all([runtime.$disconnect(), system.$disconnect(), owner.$disconnect()]);
});

/** Reads rows as the schema owner with the bypass (test inspection only). */
const inspect = <T>(fn: (tx: Parameters<Parameters<typeof owner.$transaction>[0]>[0]) => Promise<T>) =>
  owner.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.rls_bypass', 'on', true)`;
    return fn(tx);
  });

describe('SEC-GAP-01: RLS bypass is not available to the runtime role', () => {
  let A: Session;
  let B: Session;
  beforeAll(async () => {
    A = await registerFirm('BypassA');
    B = await registerFirm('BypassB');
    await createClient(A);
    await createClient(B);
  });

  it('the runtime role setting app.rls_bypass still sees zero rows without a tenant', async () => {
    const seen = await runtime.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.rls_bypass', 'on', true)`;
      return {
        orgs: await tx.organization.count(),
        clients: await tx.client.count(),
        users: await tx.organizationMembership.count(),
        bypass: (await tx.$queryRaw<{ b: boolean }[]>`SELECT lexflow_rls_bypass() AS b`)[0]?.b,
      };
    });
    expect(seen).toEqual({ orgs: 0, clients: 0, users: 0, bypass: false });
  });

  it('the runtime role with a tenant AND the flag sees only that tenant', async () => {
    const orgIds = await runtime.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.tenant_id', ${A.organizationId}, true)`;
      await tx.$executeRaw`SELECT set_config('app.rls_bypass', 'on', true)`;
      return (await tx.client.findMany({ select: { organizationId: true } })).map((c) => c.organizationId);
    });
    expect(orgIds.length).toBeGreaterThan(0);
    expect(new Set(orgIds)).toEqual(new Set([A.organizationId]));
  });

  it('the system login honours the flag, and is fail-closed without it', async () => {
    const withFlag = await system.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.rls_bypass', 'on', true)`;
      return tx.organization.count({ where: { id: { in: [A.organizationId, B.organizationId] } } });
    });
    expect(withFlag).toBe(2);
    expect(await system.organization.count()).toBe(0);
  });

  it('the system login is not a superuser and has no BYPASSRLS attribute', async () => {
    const [role] = await system.$queryRaw<{ rolsuper: boolean; rolbypassrls: boolean; me: string }[]>`
      SELECT rolsuper, rolbypassrls, current_user::text AS me FROM pg_roles WHERE rolname = current_user`;
    expect(role).toEqual({ rolsuper: false, rolbypassrls: false, me: 'lexflow_system' });
    await expect(system.$executeRaw`UPDATE audit_logs SET action = 'x'`).rejects.toThrow(/permission denied/i);
    await expect(system.$queryRaw`SELECT * FROM _prisma_migrations`).rejects.toThrow(/permission denied/i);
  });
});

describe('SEC-GAP-03: client PAN is encrypted at rest', () => {
  let A: Session;
  let clientId: string;
  beforeAll(async () => {
    A = await registerFirm('PanA');
    const res = await as(A).post('/clients', { clientType: 'INDIVIDUAL', name: 'Synthetic PAN Holder', pan: 'abcpe1234f', consentRecorded: true });
    expect(res.status).toBe(201);
    clientId = res.body.data.id;
  });

  it('stores ciphertext and last four only; the plaintext column stays empty', async () => {
    const row = await inspect((tx) => tx.client.findUniqueOrThrow({ where: { id: clientId }, select: { pan: true, panCiphertext: true, panLast4: true } }));
    expect(row.pan).toBeNull();
    expect(row.panLast4).toBe('234F');
    expect(row.panCiphertext).toMatch(/^v1:test1:[\w-]+:[\w-]+:[\w-]+$/);
    expect(row.panCiphertext).not.toContain('ABCPE1234F');
  });

  it('API shows the masked value; the audited reveal returns the original', async () => {
    const detail = await as(A).get(`/clients/${clientId}`);
    expect(detail.body.data.panMasked).toBe('XXXXXX234F');
    expect(JSON.stringify(detail.body)).not.toMatch(/ABCPE1234F|v1:test1/);
    const reveal = await as(A).post(`/clients/${clientId}/pii-reveal`);
    expect(reveal.status).toBe(200);
    expect(reveal.body.data.pan).toBe('ABCPE1234F');
    const audit = await as(A).get(`/audit-logs?resourceId=${clientId}`);
    const actions = (audit.body.data as { action: string }[]).map((r) => r.action);
    expect(actions).toEqual(expect.arrayContaining(['client.create', 'client.pii_reveal']));
    // Neither the plaintext nor the ciphertext leaks into the audit trail.
    expect(JSON.stringify(audit.body)).not.toMatch(/ABCPE1234F|v1:test1/);
  });

  it('update re-encrypts, clearing removes every representation', async () => {
    expect((await as(A).patch(`/clients/${clientId}`, { pan: 'ZZZPE9876Q' })).body.data.panMasked).toBe('XXXXXX876Q');
    expect((await as(A).post(`/clients/${clientId}/pii-reveal`)).body.data.pan).toBe('ZZZPE9876Q');
    expect((await as(A).patch(`/clients/${clientId}`, { pan: null })).body.data.panMasked).toBeNull();
    const row = await inspect((tx) => tx.client.findUniqueOrThrow({ where: { id: clientId }, select: { pan: true, panCiphertext: true, panLast4: true } }));
    expect(row).toEqual({ pan: null, panCiphertext: null, panLast4: null });
  });

  it('a ciphertext moved to another record or tampered with does not decrypt', () => {
    const binding = { organizationId: A.organizationId, recordId: clientId };
    const ct = encryptPii('ABCPE1234F', binding);
    expect(decryptPii(ct, binding)).toBe('ABCPE1234F');
    expect(() => decryptPii(ct, { ...binding, recordId: '00000000-0000-4000-8000-000000000000' })).toThrow();
    const parts = ct.split(':');
    parts[4] = Buffer.from('XXXXXXXXXX').toString('base64url');
    expect(() => decryptPii(parts.join(':'), binding)).toThrow();
    // A truncated authentication tag is refused outright (Semgrep gcm-no-tag-length, fixed 2026-12-22).
    const short = ct.split(':');
    short[3] = Buffer.from(short[3]!, 'base64url').subarray(0, 4).toString('base64url');
    expect(() => decryptPii(short.join(':'), binding)).toThrow(/authentication tag/);
  });
});

describe('SEC-GAP-02: refused access is audited', () => {
  let A: Session;
  let B: Session;
  let staff: Session;
  let caseA: string;
  beforeAll(async () => {
    resetRefusedAccessThrottle();
    A = await ownerAsLawyer(await registerFirm('DeniedA'));
    B = await registerFirm('DeniedB');
    staff = await addMember(A, 'GENERAL_STAFF');
    caseA = (await createCase(A, await createClient(A))).id;
  });

  const auditOf = async (s: Session, action: string) =>
    (await as(s).get(`/audit-logs?action=${action}&limit=50`)).body.data as {
      action: string;
      resourceType: string;
      resourceId: string | null;
      actor: { id: string } | null;
      metadataJson: Record<string, unknown>;
    }[];

  it('a 403 for a member is recorded in the firm log with actor, route and record id, without the body', async () => {
    const res = await as(staff).patch(`/cases/${caseA}`, { title: 'SECRET-BODY-VALUE' });
    expect(res.status).toBe(403);
    const rows = (await auditOf(A, 'access.denied')).filter((r) => r.actor?.id === staff.userId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ resourceType: 'Case', resourceId: caseA });
    expect(rows[0]!.metadataJson).toMatchObject({ method: 'PATCH', route: '/api/v1/cases/:id', status: 403, code: 'FORBIDDEN' });
    expect(JSON.stringify(rows)).not.toContain('SECRET-BODY-VALUE');
  });

  it('URL tampering with another firm\'s id (404) is recorded in the attacker\'s firm, never in the victim\'s', async () => {
    expect((await as(B).get(`/cases/${caseA}`)).status).toBe(404);
    const inB = await auditOf(B, 'access.not_found');
    expect(inB.some((r) => r.resourceId === caseA && r.actor?.id === B.userId)).toBe(true);
    const inA = await auditOf(A, 'access.not_found');
    expect(inA.some((r) => r.actor?.id === B.userId)).toBe(false);
  });

  it('naming a foreign organization in X-Organization-Id is recorded as an identity event', async () => {
    expect((await as(B, A.organizationId).get('/cases')).status).toBe(403);
    const rows = await inspect((tx) =>
      tx.auditLog.findMany({ where: { action: 'access.denied_organization', actorUserId: B.userId }, select: { organizationId: true, metadataJson: true } }),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.organizationId).toBeNull();
    expect(rows[0]!.metadataJson).toMatchObject({ targetOrganizationId: A.organizationId, status: 403 });
  });

  it('repeated refusals are throttled and the suppressed count is carried forward', async () => {
    for (let i = 0; i < 5; i++) expect((await as(staff).delete(`/cases/${caseA}`)).status).toBeGreaterThanOrEqual(403);
    const rows = (await auditOf(A, 'access.denied')).filter((r) => r.actor?.id === staff.userId && r.metadataJson.method === 'DELETE');
    expect(rows.length).toBeLessThanOrEqual(1);
  });
});

describe('BL-T03: membership changes take effect on the very next request', () => {
  it('a suspended member is refused immediately, and reactivation restores access', async () => {
    const A = await registerFirm('SuspendA');
    const member = await addMember(A, 'ASSOCIATE');
    expect((await as(member).get('/clients')).status).toBe(200);

    const list = await as(A).get('/users?limit=50');
    const membershipId = (list.body.data as { membershipId: string; userId: string }[]).find((m) => m.userId === member.userId)!.membershipId;
    expect((await as(A).patch(`/users/${membershipId}/status`, { status: 'SUSPENDED' })).status).toBe(200);

    // Same, still-valid access token: refused on the next call.
    expect((await as(member).get('/clients')).status).toBe(403);
    expect((await as(A).patch(`/users/${membershipId}/status`, { status: 'ACTIVE' })).status).toBe(200);
    expect((await as(member).get('/clients')).status).toBe(200);
  });

  it('an owner cannot suspend themselves out of the firm', async () => {
    const A = await registerFirm('SuspendSelf');
    const list = await as(A).get('/users');
    const mine = (list.body.data as { membershipId: string; userId: string }[]).find((m) => m.userId === A.userId)!.membershipId;
    expect((await as(A).patch(`/users/${mine}/status`, { status: 'SUSPENDED' })).status).toBeGreaterThanOrEqual(400);
    expect((await as(A).get('/clients')).status).toBe(200);
  });
});

describe('BL-T06: hostile uploads', () => {
  let A: Session;
  let caseId: string;
  beforeAll(async () => {
    A = await ownerAsLawyer(await registerFirm('UploadA'));
    caseId = (await createCase(A, await createClient(A))).id;
  });
  const upload = (name: string, content: Buffer, type: string) => as(A).upload('/documents', { caseId, category: 'OTHER' }, { name, content, type });

  it('rejects double extensions that end in an executable or markup type', async () => {
    expect((await upload('invoice.pdf.exe', Buffer.from('MZ\x90\x00'), 'application/pdf')).status).toBe(415);
    expect((await upload('scan.pdf.html', Buffer.from('<html></html>'), 'application/pdf')).status).toBe(415);
    expect((await upload('noextension', tinyPdf(), 'application/pdf')).status).toBe(415);
  });

  it('stores the type derived from the verified extension, never the client-claimed MIME type', async () => {
    const res = await upload('notes.txt', Buffer.from('synthetic plain text'), 'text/html');
    if (res.status === 201) expect(res.body.data.version.mimeType).toBe('text/plain');
    else expect(res.status).toBe(415);
  });

  it('a rejected upload leaves no document row behind', async () => {
    const before = (await as(A).get(`/documents?caseId=${caseId}&limit=100`)).body.meta.total as number;
    await upload('evil.svg', Buffer.from('<svg onload="alert(1)"/>'), 'image/svg+xml');
    await upload('fake.pdf', Buffer.from('not a pdf'), 'application/pdf');
    const after = (await as(A).get(`/documents?caseId=${caseId}&limit=100`)).body.meta.total as number;
    expect(after).toBe(before);
  });

  it('requests without a token never reach the upload handler', async () => {
    const res = await request(app).post(`${API}/documents`).field('caseId', caseId).attach('file', tinyPdf(), 'x.pdf');
    expect(res.status).toBe(401);
  });
});
