import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isWithinRestoreWindow, restoreDeadline } from '../src/modules/documents/documents.service';
import { addMember, as, createCase, createClient, ownerAsLawyer, registerFirm, tinyPdf, type Session } from './helpers';

/** BL-R1-05: upload a new document version + restore a soft-deleted document within the window. */

const DAY = 24 * 60 * 60 * 1000;
const owner = new PrismaClient({ datasourceUrl: process.env.DIRECT_DATABASE_URL }); // lexflow_migrator (test inspection only)
afterAll(async () => {
  await owner.$disconnect();
});

/** Moves a document's deletedAt into the past as the schema owner (simulates time passing). */
const backdateDeletion = (documentId: string, daysAgo: number) =>
  owner.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.rls_bypass', 'on', true)`;
    await tx.document.update({ where: { id: documentId }, data: { deletedAt: new Date(Date.now() - daysAgo * DAY) } });
  });

const binary = (t: ReturnType<ReturnType<typeof as>['get']>) =>
  t.buffer(true).parse((res, cb) => {
    const chunks: Buffer[] = [];
    res.on('data', (c: Buffer) => chunks.push(c));
    res.on('end', () => cb(null, Buffer.concat(chunks)));
  });

const pdfV2 = () => Buffer.concat([tinyPdf(), Buffer.from('% revised draft (synthetic)\n', 'latin1')]);

interface VersionRow {
  id: string;
  versionNumber: number;
  originalFilename: string;
  sha256Checksum: string;
  isCurrent: boolean;
  uploadedBy: { id: string };
}

describe('documents: upload new version (BL-R1-05)', () => {
  let firm: Session;
  let associate: Session;
  let caseId: string;
  beforeAll(async () => {
    firm = await ownerAsLawyer(await registerFirm('Versions'));
    caseId = (await createCase(firm, await createClient(firm))).id;
    associate = await addMember(firm, 'PARALEGAL');
  });
  const uploadDoc = async (name = 'Written statement.pdf') => {
    const res = await as(firm).upload('/documents', { caseId, category: 'PLEADING' }, { name, content: tinyPdf(), type: 'application/pdf' });
    expect(res.status).toBe(201);
    return res.body.data.id as string;
  };

  it('creates version 2, bumps currentVersion, keeps ordered history and serves the latest file', async () => {
    const id = await uploadDoc();
    const up = await as(associate).upload(`/documents/${id}/versions`, {}, { name: 'Written statement v2.pdf', content: pdfV2(), type: 'application/pdf' });
    expect(up.status).toBe(201);
    expect(up.body.data.currentVersion).toBe(2);
    expect(up.body.data.version).toMatchObject({ versionNumber: 2, originalFilename: 'Written statement v2.pdf', mimeType: 'application/pdf' });

    const history = await as(firm).get(`/documents/${id}/versions`);
    expect(history.status).toBe(200);
    const rows = history.body.data as VersionRow[];
    expect(rows.map((v) => v.versionNumber)).toEqual([2, 1]);
    expect(rows.map((v) => v.isCurrent)).toEqual([true, false]);
    expect(rows[0]!.uploadedBy.id).toBe(associate.userId);
    expect(rows[1]!.uploadedBy.id).toBe(firm.userId);
    expect(rows[0]!.sha256Checksum).toMatch(/^[a-f0-9]{64}$/);
    expect(rows[0]!.sha256Checksum).not.toBe(rows[1]!.sha256Checksum);

    const latest = await binary(as(firm).get(`/documents/${id}/download`));
    expect(latest.status).toBe(200);
    expect(latest.headers['content-disposition']).toMatch(/^attachment; filename="Written statement v2.pdf"/);
    expect((latest.body as Buffer).equals(pdfV2())).toBe(true);

    const old = await binary(as(firm).get(`/documents/${id}/versions/${rows[1]!.id}/download`));
    expect(old.status).toBe(200);
    expect(old.headers['x-content-type-options']).toBe('nosniff');
    expect(old.headers['cache-control']).toMatch(/no-store/);
    expect(old.headers['content-disposition']).toMatch(/^attachment; filename="Written statement.pdf"/);
    expect((old.body as Buffer).equals(tinyPdf())).toBe(true);

    const detail = await as(firm).get(`/documents/${id}`);
    expect(detail.body.data.accessLog.map((a: { versionNumber: number }) => a.versionNumber)).toEqual([1, 2]);

    const audit = await as(firm).get(`/audit-logs?resourceId=${id}&action=document.version_upload`);
    expect(audit.body.data).toHaveLength(1);
    const events = await as(firm).get(`/cases/${caseId}/events?limit=50`);
    expect(events.body.data.some((e: { eventType: string; title: string }) => e.eventType === 'DOCUMENT_VERSION_UPLOADED' && e.title.includes('v2'))).toBe(true);
  });

  it('rejects a disallowed or spoofed file (415) without creating a version', async () => {
    const id = await uploadDoc('Affidavit.pdf');
    expect((await as(firm).upload(`/documents/${id}/versions`, {}, { name: 'run.exe', content: Buffer.from('MZ\x90\x00'), type: 'application/octet-stream' })).status).toBe(415);
    expect((await as(firm).upload(`/documents/${id}/versions`, {}, { name: 'fake.pdf', content: Buffer.from('<html></html>'), type: 'application/pdf' })).status).toBe(415);
    expect((await as(firm).post(`/documents/${id}/versions`)).status).toBe(400); // no file
    const history = await as(firm).get(`/documents/${id}/versions`);
    expect(history.body.data).toHaveLength(1);
    expect((await as(firm).get(`/documents/${id}`)).body.data.currentVersion).toBe(1);
  });

  it('a version of another document, or of a deleted document, is not reachable', async () => {
    const a = await uploadDoc('Exhibit A.pdf');
    const b = await uploadDoc('Exhibit B.pdf');
    const bVersion = ((await as(firm).get(`/documents/${b}/versions`)).body.data as VersionRow[])[0]!.id;
    expect((await as(firm).get(`/documents/${a}/versions/${bVersion}/download`)).status).toBe(404);

    expect((await as(firm).delete(`/documents/${a}`)).status).toBe(200);
    expect((await as(firm).upload(`/documents/${a}/versions`, {}, { name: 'late.pdf', content: tinyPdf(), type: 'application/pdf' })).status).toBe(404);
    expect((await as(firm).get(`/documents/${a}/versions`)).status).toBe(404);
  });
});

describe('documents: restore within the retention window (BL-R1-05)', () => {
  let firm: Session;
  let paralegal: Session;
  let other: Session;
  let caseId: string;
  beforeAll(async () => {
    firm = await ownerAsLawyer(await registerFirm('Restore'));
    caseId = (await createCase(firm, await createClient(firm))).id;
    paralegal = await addMember(firm, 'PARALEGAL');
    other = await registerFirm('RestoreOther');
  });
  const deletedDoc = async (name: string) => {
    const up = await as(firm).upload('/documents', { caseId, category: 'EVIDENCE' }, { name, content: tinyPdf(), type: 'application/pdf' });
    expect(up.status).toBe(201);
    const id = up.body.data.id as string;
    expect((await as(firm).delete(`/documents/${id}`)).status).toBe(200);
    return id;
  };

  it('lists recently deleted documents and restores one within the window (audited + timeline)', async () => {
    const id = await deletedDoc('Bank statement.pdf');
    const list = await as(firm).get('/documents/deleted');
    expect(list.status).toBe(200);
    const row = (list.body.data as { id: string; canRestore: boolean; deletedBy: { id: string }; deletedAt: string; restorableUntil: string }[]).find((d) => d.id === id);
    expect(row).toBeDefined();
    expect(row!.canRestore).toBe(true);
    expect(row!.deletedBy.id).toBe(firm.userId);
    expect(new Date(row!.restorableUntil).getTime() - new Date(row!.deletedAt).getTime()).toBe(30 * DAY);
    expect(list.body.meta.restoreWindowDays).toBe(30);

    const restored = await as(firm).post(`/documents/${id}/restore`);
    expect(restored.status).toBe(200);
    expect(restored.body.data.id).toBe(id);
    expect((await as(firm).get(`/documents/${id}`)).status).toBe(200);
    expect((await as(firm).get(`/documents?caseId=${caseId}`)).body.data.some((d: { id: string }) => d.id === id)).toBe(true);
    expect((await as(firm).get('/documents/deleted')).body.data.some((d: { id: string }) => d.id === id)).toBe(false);

    const audit = await as(firm).get(`/audit-logs?resourceId=${id}&action=document.restore`);
    expect(audit.body.data).toHaveLength(1);
    const events = await as(firm).get(`/cases/${caseId}/events?limit=50`);
    expect(events.body.data.some((e: { eventType: string }) => e.eventType === 'DOCUMENT_RESTORED')).toBe(true);

    // Restoring a live document is not possible (it is not in the deleted set).
    expect((await as(firm).post(`/documents/${id}/restore`)).status).toBe(404);
  });

  it('refuses to restore once the window has passed (422) and flags it in the list', async () => {
    const id = await deletedDoc('Old receipt.pdf');
    await backdateDeletion(id, 31);
    const res = await as(firm).post(`/documents/${id}/restore`);
    expect(res.status).toBe(422);
    expect(res.body.error.message).toMatch(/more than 30 days ago/);
    expect((await as(firm).get(`/documents/${id}`)).status).toBe(404);
    const row = ((await as(firm).get('/documents/deleted')).body.data as { id: string; canRestore: boolean }[]).find((d) => d.id === id);
    expect(row?.canRestore).toBe(false);

    await backdateDeletion(id, 29);
    expect((await as(firm).post(`/documents/${id}/restore`)).status).toBe(200);
  });

  it('another firm gets 404 for restore and versions; a role without documents:delete gets 403', async () => {
    const id = await deletedDoc('Tenant check.pdf');
    expect((await as(other).post(`/documents/${id}/restore`)).status).toBe(404);
    expect((await as(other).get('/documents/deleted')).body.data.some((d: { id: string }) => d.id === id)).toBe(false);

    expect((await as(paralegal).post(`/documents/${id}/restore`)).status).toBe(403);
    expect((await as(paralegal).get('/documents/deleted')).status).toBe(403);

    expect((await as(firm).post(`/documents/${id}/restore`)).status).toBe(200);
    expect((await as(other).get(`/documents/${id}/versions`)).status).toBe(404);
    expect((await as(other).upload(`/documents/${id}/versions`, {}, { name: 'x.pdf', content: tinyPdf(), type: 'application/pdf' })).status).toBe(404);
    const vid = ((await as(firm).get(`/documents/${id}/versions`)).body.data as VersionRow[])[0]!.id;
    expect((await as(other).get(`/documents/${id}/versions/${vid}/download`)).status).toBe(404);
    expect((await as(firm).get(`/documents/${id}/versions`)).body.data).toHaveLength(1);
  });

  it('window arithmetic is inclusive of the deadline', () => {
    const deletedAt = new Date('2026-11-01T10:00:00.000Z');
    expect(restoreDeadline(deletedAt, 30).toISOString()).toBe('2026-12-01T10:00:00.000Z');
    expect(isWithinRestoreWindow(deletedAt, new Date('2026-12-01T10:00:00.000Z'), 30)).toBe(true);
    expect(isWithinRestoreWindow(deletedAt, new Date('2026-12-01T10:00:00.001Z'), 30)).toBe(false);
  });
});
