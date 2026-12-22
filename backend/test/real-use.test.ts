import { describe, expect, it } from 'vitest';
import { addMember, as, createCase, createClient, ownerAsLawyer, registerFirm, uid } from './helpers';

/** BL-R1-01: soft duplicate warnings. They warn (never block), stay inside the firm and never echo PII. */
describe('BL-R1-01 duplicate warnings', () => {
  it('clients: matches name (case/space-insensitive), phone (last 10 digits), email; PAN only for pii_reveal holders', async () => {
    const A = await registerFirm('DupA');
    const B = await registerFirm('DupB');
    const tag = uid();
    const name = `Meera Iyer ${tag}`;
    const created = await as(A).post('/clients', {
      clientType: 'INDIVIDUAL',
      name,
      phone: '+91 98765 43210',
      email: `meera.${tag}@example.test`,
      pan: 'ABCPE1234F',
      consentRecorded: true,
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const id = created.body.data.id as string;

    const check = (s: typeof A, body: Record<string, unknown>) =>
      as(s).post('/clients/duplicate-check', body);

    const byName = await check(A, { name: `  meera   IYER ${tag} ` });
    expect(byName.status).toBe(200);
    expect(byName.body.data).toEqual([
      { id, name, clientType: 'INDIVIDUAL', status: expect.any(String), archived: false, matched: ['name'] },
    ]);

    const byAll = await check(A, {
      name,
      phone: '09876543210',
      email: `MEERA.${tag}@example.test`,
      pan: 'abcpe1234f',
    });
    expect(byAll.body.data[0].matched).toEqual(['name', 'email', 'phone', 'pan']);
    // No contact details or PAN in the warning, masked or not.
    expect(JSON.stringify(byAll.body)).not.toMatch(/ABCPE|1234F|98765|example\.test/i);

    // A member without clients:pii_reveal cannot use the check to test PAN guesses.
    const lawyer = await addMember(A, 'LAWYER');
    expect((await check(lawyer, { pan: 'ABCPE1234F' })).body.data).toEqual([]);
    expect((await check(lawyer, { name })).body.data).toHaveLength(1);

    // Editing the record itself is not a duplicate of itself.
    expect((await check(A, { name, excludeId: id })).body.data).toEqual([]);
    // Another firm with the same details sees nothing.
    expect((await check(B, { name, phone: '9876543210', pan: 'ABCPE1234F' })).body.data).toEqual([]);
    // Nothing to compare is a validation error, not an empty success.
    expect((await check(A, {})).status).toBe(400);
  });

  it('cases: same CNR or court case number; unassigned matters are counted, not described; other firms see nothing', async () => {
    const A = await ownerAsLawyer(await registerFirm('DupCaseA'));
    const B = await ownerAsLawyer(await registerFirm('DupCaseB'));
    const cnr = 'DLCT010012342026';
    const first = await createCase(A, await createClient(A), {
      cnrNumber: cnr,
      courtCaseNumber: `CS 512/${uid()}`,
    });
    const detail = await as(A).get(`/cases/${first.id}`);
    const ccn = detail.body.data.courtCaseNumber as string;

    const check = (s: typeof A, body: Record<string, unknown>) => as(s).post('/cases/duplicate-check', body);

    const byCnr = await check(A, { cnrNumber: 'dlct01-001234-2026' });
    expect(byCnr.status).toBe(200);
    expect(byCnr.body.data.restrictedCount).toBe(0);
    expect(byCnr.body.data.matches).toEqual([
      expect.objectContaining({ id: first.id, caseRef: first.caseRef, matched: ['cnrNumber'] }),
    ]);
    expect((await check(A, { courtCaseNumber: ccn.toLowerCase() })).body.data.matches[0].matched).toEqual([
      'courtCaseNumber',
    ]);
    expect((await check(A, { cnrNumber: cnr, excludeId: first.id })).body.data.matches).toEqual([]);

    // A second matter with the same CNR is still allowed (warning only).
    expect(
      (
        await as(A).post('/cases', {
          title: 'Synthetic duplicate',
          primaryClientId: await createClient(A),
          category: 'CIVIL',
          caseType: 'Civil suit',
          cnrNumber: cnr,
        })
      ).status,
    ).toBe(201);

    const lawyer = await addMember(A, 'LAWYER', { lawyer: true });
    const restricted = await check(lawyer, { cnrNumber: cnr });
    expect(restricted.body.data).toEqual({ matches: [], restrictedCount: 2 });

    expect((await check(B, { cnrNumber: cnr })).body.data).toEqual({ matches: [], restrictedCount: 0 });
  });
});

/** BL-R1-02: CNR rule follows the published eCourts rule; a CNR added later is a timeline milestone. */
describe('BL-R1-02 CNR handling', () => {
  it('accepts any 16 letters/digits (non-district layouts too), normalises spaces/hyphens, rejects other lengths', async () => {
    const A = await ownerAsLawyer(await registerFirm('Cnr'));
    const clientId = await createClient(A);
    const hc = await createCase(A, clientId, { cnrNumber: 'HCBM01A012342026' });
    expect((await as(A).get(`/cases/${hc.id}`)).body.data.cnrNumber).toBe('HCBM01A012342026');
    const dashed = await createCase(A, clientId, { cnrNumber: 'pbjl01-015294-2016' });
    expect((await as(A).get(`/cases/${dashed.id}`)).body.data.cnrNumber).toBe('PBJL010152942016');
    for (const bad of ['PBJL01015294201', 'PBJL0101529420166', 'PBJL01_015294_2016']) {
      const res = await as(A).post('/cases', {
        title: 'Bad CNR',
        primaryClientId: clientId,
        category: 'CIVIL',
        caseType: 'Civil suit',
        cnrNumber: bad,
      });
      expect(res.status, bad).toBe(400);
    }
  });

  it('records CNR_RECORDED / CNR_CHANGED / CNR_REMOVED on the timeline', async () => {
    const A = await ownerAsLawyer(await registerFirm('CnrTimeline'));
    const { id } = await createCase(A, await createClient(A));
    expect((await as(A).patch(`/cases/${id}`, { cnrNumber: 'DLCT010012342026' })).status).toBe(200);
    expect((await as(A).patch(`/cases/${id}`, { cnrNumber: 'DLCT010099992026' })).status).toBe(200);
    expect((await as(A).patch(`/cases/${id}`, { cnrNumber: null })).status).toBe(200);
    const events = (await as(A).get(`/cases/${id}/events?limit=50`)).body.data as {
      eventType: string;
      title: string;
    }[];
    const types = events.map((e) => e.eventType);
    expect(types).toEqual(expect.arrayContaining(['CNR_RECORDED', 'CNR_CHANGED', 'CNR_REMOVED']));
    expect(events.find((e) => e.eventType === 'CNR_RECORDED')?.title).toBe('CNR recorded: DLCT010012342026');
    // Only the CNR changed, so no generic "details updated" event was added for these edits.
    expect(types).not.toContain('CASE_UPDATED');
  });
});

/** BL-R1-10: owner-only firm export, tenant-pure, secrets removed, audited. */
describe('BL-R1-10 firm data export', () => {
  it('owner downloads only their firm, without secrets; others are refused', async () => {
    const A = await ownerAsLawyer(await registerFirm('ExportA'));
    const B = await registerFirm('ExportB');
    const tag = uid();
    const mine = await as(A).post('/clients', {
      clientType: 'INDIVIDUAL',
      name: `Export Mine ${tag}`,
      pan: 'ABCPE9876F',
      consentRecorded: true,
    });
    expect(mine.status).toBe(201);
    await as(B).post('/clients', {
      clientType: 'INDIVIDUAL',
      name: `Export Theirs ${tag}`,
      consentRecorded: true,
    });
    await createCase(A, mine.body.data.id as string);

    const res = await as(A).get('/organizations/current/export');
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toMatch(/^attachment; filename="lexflow-export-.+\.json"/);
    expect(res.headers['cache-control']).toBe('no-store');
    const text = res.text;
    const data = JSON.parse(text) as {
      format: string;
      tables: Record<string, Record<string, unknown>[]>;
      counts: Record<string, number>;
      members: unknown[];
    };
    expect(data.format).toBe('lexflow-export');
    expect(data.tables.clients!.map((c) => c.name)).toEqual([`Export Mine ${tag}`]);
    expect(data.counts.cases).toBe(1);
    expect(data.tables.clients![0]!.panLast4).toBe('876F');
    expect(data.members.length).toBeGreaterThan(0);
    expect(text).not.toContain(`Export Theirs ${tag}`);
    expect(text).not.toMatch(
      /ABCPE9876F|panCiphertext|passwordHash|tokenHash|refreshTokenHash|storageKey|"v1:/,
    );
    expect(Object.keys(data.tables)).not.toContain('user_sessions');
    for (const rows of Object.values(data.tables))
      for (const r of rows) if ('organizationId' in r) expect(r.organizationId).toBe(A.organizationId);

    const audit = await as(A).get('/audit-logs?action=organization.export');
    expect(audit.status).toBe(200);
    expect((audit.body.data as { action: string }[]).some((a) => a.action === 'organization.export')).toBe(
      true,
    );

    const admin = await addMember(A, 'ORG_ADMIN');
    expect((await as(admin).get('/organizations/current/export')).status).toBe(403);
    const lawyer = await addMember(A, 'LAWYER');
    expect((await as(lawyer).get('/organizations/current/export')).status).toBe(403);
  });
});

/** BL-SEC03: the most sensitive single-record and whole-firm reads have their own limits. */
describe('BL-SEC03 sensitive rate limits', () => {
  it('PAN reveal is limited (60 per 15 min) and answers 429 with the standard envelope', async () => {
    const A = await registerFirm('RateA');
    const created = await as(A).post('/clients', {
      clientType: 'INDIVIDUAL',
      name: `Rate ${uid()}`,
      pan: 'ABCPE1111F',
      consentRecorded: true,
    });
    const statuses: number[] = [];
    for (let i = 0; i < 60; i++)
      statuses.push((await as(A).post(`/clients/${created.body.data.id}/pii-reveal`)).status);
    expect(statuses.every((s) => s === 200)).toBe(true);
    const limited = await as(A).post(`/clients/${created.body.data.id}/pii-reveal`);
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
  });
});

/** Calendar file export: valid iCalendar, minimal by default, tenant/access-scoped and audited. */
describe('hearing calendar export (.ics)', () => {
  it('exports only accessible hearings, hides party names unless asked, and folds/escapes per RFC 5545', async () => {
    const A = await ownerAsLawyer(await registerFirm('IcsA'));
    const B = await ownerAsLawyer(await registerFirm('IcsB'));
    const title = `Sharma, Iyer & Co v. State; long title ${'x'.repeat(80)} ${uid()}`;
    const { id: caseId, caseRef } = await createCase(A, await createClient(A), { title });
    const start = new Date('2031-07-14T05:00:00.000Z'); // 10:30 IST
    expect((await as(A).post('/hearings', { caseId, startAt: start.toISOString(), hearingType: 'FIRST_HEARING', purpose: 'Appearance, filing' })).status).toBe(201);
    const { id: otherCase } = await createCase(B, await createClient(B), { title: `Other firm secret ${uid()}` });
    await as(B).post('/hearings', { caseId: otherCase, startAt: start.toISOString(), hearingType: 'FIRST_HEARING' });

    const range = 'from=2031-07-01T00:00:00.000Z&to=2031-08-01T00:00:00.000Z';
    const minimal = await as(A).get(`/hearings/calendar.ics?${range}`);
    expect(minimal.status).toBe(200);
    expect(minimal.headers['content-type']).toMatch(/^text\/calendar/);
    expect(minimal.headers['content-disposition']).toMatch(/^attachment; filename="lexflow-hearings-2031-07-01\.ics"/);
    const ics = minimal.text;
    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
    expect(ics.trimEnd().endsWith('END:VCALENDAR')).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(ics).toContain('DTSTART:20310714T050000Z');
    expect(ics).toContain(caseRef);
    expect(ics).not.toContain('Sharma'); // party names stay out by default
    expect(ics).not.toContain('Appearance'); // purpose too
    expect(ics).not.toContain('Other firm secret');
    for (const line of ics.split('\r\n')) expect(Buffer.byteLength(line, 'utf8')).toBeLessThanOrEqual(75);

    const full = (await as(A).get(`/hearings/calendar.ics?${range}&detail=full`)).text;
    const unfolded = full.replace(/\r\n /g, '');
    expect(unfolded).toContain('Sharma\\, Iyer & Co v. State\\; long title');
    expect(unfolded).toContain('Purpose: Appearance\\, filing');

    const audit = await as(A).get('/audit-logs?action=hearing.calendar_export');
    expect((audit.body.data as unknown[]).length).toBe(2);
    expect((await as(A).get('/hearings/calendar.ics?from=2031-01-01T00:00:00.000Z&to=2031-12-31T00:00:00.000Z')).status).toBe(400);
  });
});
