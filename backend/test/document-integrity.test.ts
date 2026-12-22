import { beforeAll, describe, expect, it } from 'vitest';
import { withTenant } from '../src/shared/db/prisma';
import { storage } from '../src/shared/storage/storage';
import { addMember, as, createCase, createClient, ownerAsLawyer, registerFirm, tinyPdf, type Session } from './helpers';

/** Chain of custody: stored files are re-hashed against their upload checksum; copies can be verified. */

const pdf = (marker: string) => Buffer.concat([tinyPdf(), Buffer.from(`% ${marker}\n`, 'latin1')]);

async function storageKeys(orgId: string, documentId: string) {
  return withTenant(orgId, (scope) =>
    scope.db.documentVersion.findMany({ where: { organizationId: orgId, documentId }, select: { versionNumber: true, storageKey: true }, orderBy: { versionNumber: 'asc' } }),
  );
}

describe('document integrity', () => {
  let owner: Session;
  let outsider: Session;
  let foreign: Session;
  let docId: string;
  let caseRef: string;
  const marker = `integrity-${Date.now()}`;

  beforeAll(async () => {
    owner = await ownerAsLawyer(await registerFirm('IntegrityFirm'));
    outsider = await addMember(owner, 'LAWYER', { lawyer: true, label: 'outsider' });
    foreign = await registerFirm('IntegrityForeign');
    const kase = await createCase(owner, await createClient(owner));
    caseRef = kase.caseRef;
    const up = await as(owner).upload('/documents', { caseId: kase.id, category: 'EVIDENCE', title: 'Sale deed (certified copy)' }, { name: 'deed.pdf', content: pdf(`${marker}-v1`), type: 'application/pdf' });
    expect(up.status, JSON.stringify(up.body)).toBe(201);
    docId = up.body.data.id;
    const v2 = await as(owner).upload(`/documents/${docId}/versions`, {}, { name: 'deed-v2.pdf', content: pdf(`${marker}-v2`), type: 'application/pdf' });
    expect(v2.status, JSON.stringify(v2.body)).toBe(201);
  });

  it('reports every version intact right after upload', async () => {
    const res = await as(owner).get(`/documents/${docId}/integrity`);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.intact).toBe(true);
    expect(res.body.data.versions.map((v: { versionNumber: number; status: string }) => [v.versionNumber, v.status])).toEqual([
      [1, 'INTACT'],
      [2, 'INTACT'],
    ]);
  });

  it('recognises an identical copy and names the version; a different file matches nothing', async () => {
    const same = await as(owner).upload('/documents/verify-copy', {}, { name: 'from-client.pdf', content: pdf(`${marker}-v1`), type: 'application/pdf' });
    expect(same.status, JSON.stringify(same.body)).toBe(200);
    expect(same.body.data.matches).toEqual([
      expect.objectContaining({ documentId: docId, versionNumber: 1, isCurrent: false, case: expect.objectContaining({ caseRef }) }),
    ]);
    const other = await as(owner).upload('/documents/verify-copy', {}, { name: 'altered.pdf', content: pdf(`${marker}-tampered`), type: 'application/pdf' });
    expect(other.body.data.matches).toEqual([]);
    // Nothing was stored by verifying.
    expect((await storageKeys(owner.organizationId!, docId)).length).toBe(2);
  });

  it('does not reveal documents the caller cannot read, nor another firm’s', async () => {
    const hidden = await as(outsider).upload('/documents/verify-copy', {}, { name: 'x.pdf', content: pdf(`${marker}-v1`), type: 'application/pdf' });
    expect(hidden.status).toBe(200);
    expect(hidden.body.data.matches).toEqual([]);
    expect((await as(outsider).get(`/documents/${docId}/integrity`)).status).toBe(404);
    expect((await as(foreign).get(`/documents/${docId}/integrity`)).status).toBe(404);
    expect((await as(foreign).upload('/documents/verify-copy', {}, { name: 'x.pdf', content: pdf(`${marker}-v1`), type: 'application/pdf' })).body.data.matches).toEqual([]);
  });

  it('detects a file altered or removed in storage, and audits the check', async () => {
    const [v1, v2] = await storageKeys(owner.organizationId!, docId);
    // Storage is write-once, so tampering is simulated outside the app: replace the bytes directly.
    await storage.remove(v1!.storageKey);
    await storage.put(v1!.storageKey, pdf(`${marker}-tampered`));
    await storage.remove(v2!.storageKey);
    const res = await as(owner).get(`/documents/${docId}/integrity`);
    expect(res.status).toBe(200);
    expect(res.body.data.intact).toBe(false);
    expect(res.body.data.versions.map((v: { status: string }) => v.status)).toEqual(['ALTERED', 'MISSING']);
    const audit = await as(owner).get('/audit-logs?action=document.integrity_check');
    expect(audit.status).toBe(200);
    expect(audit.body.data[0]).toMatchObject({ action: 'document.integrity_check', resourceId: docId });
  });
});
