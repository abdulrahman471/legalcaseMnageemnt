import { beforeAll, describe, expect, it } from 'vitest';
import { addMember, as, createCase, createClient, ownerAsLawyer, registerFirm, tinyPdf, type Session } from './helpers';

describe('documents: upload validation, download controls and access logging', () => {
  let owner: Session;
  let caseId: string;
  beforeAll(async () => {
    owner = await ownerAsLawyer(await registerFirm('Docs'));
    caseId = (await createCase(owner, await createClient(owner))).id;
  });
  const upload = (name: string, content: Buffer, type?: string, fields: Record<string, string> = {}) =>
    as(owner).upload('/documents', { caseId, category: 'PLEADING', ...fields }, { name, content, type });

  it('accepts a genuine PDF and stores checksum + size', async () => {
    const res = await upload('Plaint (final).pdf', tinyPdf(), 'application/pdf');
    expect(res.status).toBe(201);
    expect(res.body.data.version).toMatchObject({ versionNumber: 1, mimeType: 'application/pdf', originalFilename: 'Plaint (final).pdf' });
    expect(res.body.data.version.sha256Checksum).toMatch(/^[a-f0-9]{64}$/);
    expect(res.body.data.title).toBe('Plaint (final)');
  });

  it('rejects disallowed types, spoofed content and oversize files', async () => {
    expect((await upload('run.exe', Buffer.from('MZ\x90\x00'), 'application/octet-stream')).status).toBe(415);
    expect((await upload('fake.pdf', Buffer.from('<html><script>alert(1)</script>'), 'application/pdf')).status).toBe(415);
    expect((await upload('page.html', Buffer.from('<html></html>'), 'text/html')).status).toBe(415);
    expect((await upload('pic.png', tinyPdf(), 'image/png')).status).toBe(415);
    expect((await upload('empty.txt', Buffer.alloc(0), 'text/plain')).status).toBe(400);
    const big = Buffer.concat([tinyPdf(), Buffer.alloc(1024 * 1024 + 10, 0x20)]); // MAX_UPLOAD_MB=1 in tests
    expect((await upload('big.pdf', big, 'application/pdf')).status).toBe(413);
    expect((await as(owner).post('/documents', { caseId, category: 'OTHER' })).status).toBe(400); // no file
  });

  it('sanitises path-traversal filenames', async () => {
    const res = await upload('../../etc/passwd.txt', Buffer.from('synthetic text'), 'text/plain');
    expect(res.status).toBe(201);
    expect(res.body.data.version.originalFilename).toBe('passwd.txt');
  });

  it('downloads as a non-cacheable, non-sniffable attachment and logs the access', async () => {
    const up = await upload('order.pdf', tinyPdf(), 'application/pdf');
    const id = up.body.data.id;
    const dl = await as(owner).get(`/documents/${id}/download`).buffer(true).parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(dl.status).toBe(200);
    expect(dl.headers['content-disposition']).toMatch(/^attachment; filename="order.pdf"/);
    expect(dl.headers['x-content-type-options']).toBe('nosniff');
    expect(dl.headers['cache-control']).toMatch(/no-store/);
    expect((dl.body as Buffer).equals(tinyPdf())).toBe(true);

    const detail = await as(owner).get(`/documents/${id}`);
    expect(detail.body.data.accessLog[0]).toMatchObject({ action: 'DOWNLOAD', versionNumber: 1 });
    const audit = await as(owner).get(`/audit-logs?resourceId=${id}&action=document.download`);
    expect(audit.body.data).toHaveLength(1);
  });

  it('soft-deleted documents disappear and cannot be downloaded', async () => {
    const id = (await upload('gone.pdf', tinyPdf(), 'application/pdf')).body.data.id;
    expect((await as(owner).delete(`/documents/${id}`)).status).toBe(200);
    expect((await as(owner).get(`/documents/${id}`)).status).toBe(404);
    expect((await as(owner).get(`/documents/${id}/download`)).status).toBe(404);
  });
});

describe('tasks: Kanban, dependencies and assignment rules', () => {
  let owner: Session;
  let associate: Session;
  beforeAll(async () => {
    owner = await registerFirm('Tasks');
    associate = await addMember(owner, 'ASSOCIATE');
  });
  const newTask = async (s: Session, body: Record<string, unknown>) => {
    const r = await as(s).post('/tasks', { title: `Task ${Math.random().toString(36).slice(2, 7)}`, ...body });
    expect(r.status).toBe(201);
    return r.body.data.id as string;
  };

  it('a task cannot be completed while a prerequisite is unfinished', async () => {
    const prep = await newTask(owner, { title: 'Collect documents' });
    const draft = await newTask(owner, { title: 'Draft petition' });
    expect((await as(owner).post(`/tasks/${draft}/dependencies`, { dependsOnTaskId: prep })).status).toBe(201);
    const blocked = await as(owner).post(`/tasks/${draft}/move`, { status: 'DONE' });
    expect(blocked.status).toBe(422);
    expect(blocked.body.error.details[0].message).toContain('Collect documents');
    expect((await as(owner).post(`/tasks/${prep}/move`, { status: 'DONE' })).status).toBe(200);
    const done = await as(owner).post(`/tasks/${draft}/move`, { status: 'DONE' });
    expect(done.status).toBe(200);
    expect(done.body.data.completedAt).toBeTruthy();
  });

  it('rejects self-dependencies, duplicates and cycles (A→B→C→A)', async () => {
    const a = await newTask(owner, {});
    const b = await newTask(owner, {});
    const c = await newTask(owner, {});
    expect((await as(owner).post(`/tasks/${a}/dependencies`, { dependsOnTaskId: a })).status).toBe(422);
    expect((await as(owner).post(`/tasks/${a}/dependencies`, { dependsOnTaskId: b })).status).toBe(201);
    expect((await as(owner).post(`/tasks/${a}/dependencies`, { dependsOnTaskId: b })).status).toBe(422);
    expect((await as(owner).post(`/tasks/${b}/dependencies`, { dependsOnTaskId: c })).status).toBe(201);
    const cycle = await as(owner).post(`/tasks/${c}/dependencies`, { dependsOnTaskId: a });
    expect(cycle.status).toBe(422);
    expect(cycle.body.error.message).toMatch(/circular/i);
  });

  it('members without tasks:read_all only see and assign their own tasks', async () => {
    const ownersPrivate = await newTask(owner, { title: 'Partner-only task' });
    expect((await as(associate).get(`/tasks/${ownersPrivate}`)).status).toBe(404);
    expect((await as(associate).post('/tasks', { title: 'Delegate to partner', assigneeId: owner.userId })).status).toBe(403);
    const mine = await newTask(associate, { title: 'My research' });
    expect((await as(associate).get(`/tasks/${mine}`)).body.data.assignee.id).toBe(associate.userId);

    const delegated = await newTask(owner, { title: 'Delegated research', assigneeId: associate.userId });
    expect((await as(associate).get(`/tasks/${delegated}`)).status).toBe(200);
    const notes = await as(associate).get('/notifications');
    expect(notes.body.data.some((n: { type: string }) => n.type === 'TASK_ASSIGNED')).toBe(true);
  });

  it('board groups tasks into the four columns', async () => {
    const board = await as(owner).get('/tasks/board');
    expect(board.status).toBe(200);
    expect(Object.keys(board.body.data).sort()).toEqual(['DONE', 'IN_PROGRESS', 'IN_REVIEW', 'TODO']);
  });
});
