import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { drainExtractionQueue } from '../src/modules/intelligence/intelligence.service';
import {
  addPeriod,
  clauses,
  extractDirections,
  findOrderDate,
  parseNumber,
  type PageText,
} from '../src/shared/extraction/directions';
import {
  API,
  PASSWORD,
  addMember,
  app,
  as,
  createCase,
  createClient,
  ownerAsLawyer,
  registerFirm,
  tokenFromOutbox,
  uid,
  type Session,
} from './helpers';

/** Order-to-deadline proposals: deterministic extractor and API (synthetic orders only). */

const NOW = new Date('2026-12-23T00:00:00Z');
const page = (text: string, pageNumber = 1): PageText => ({ pageNumber, pageIsSection: false, text });
const run = (text: string, orderDate?: string) => extractDirections([page(text)], { now: NOW, orderDate });

describe('direction extractor: dates and time limits', () => {
  it.each([
    ['List on 12.01.2027.', '2027-01-12'],
    ['List on 12/01/2027.', '2027-01-12'],
    ['List on 12-01-2027.', '2027-01-12'],
    ['List on 12th January 2027.', '2027-01-12'],
    ['List on 12 Jan 2027.', '2027-01-12'],
    ['List on 12 Jan, 2027.', '2027-01-12'],
    ['Next date of hearing: 03.02.2027.', '2027-02-03'],
    ['Notice returnable on 1st March 2027.', '2027-03-01'],
    ['The matter stands adjourned to 15.02.2027.', '2027-02-15'],
    ['Put up on 20th February, 2027 for arguments.', '2027-02-20'],
  ])('reads the hearing date in %j', (text, iso) => {
    const [p] = run(text).proposals;
    expect(p).toMatchObject({
      kind: 'HEARING_DATE',
      dueDate: iso,
      basis: 'EXPLICIT_DATE',
      confidence: 'HIGH',
    });
  });

  it.each([
    ['Respondents to file reply within four weeks.', 'FILING', '2027-02-09'],
    ['Written statement be filed within 30 days.', 'FILING', '2027-02-11'],
    ['Counter affidavit be filed within 2 (two) weeks.', 'FILING', '2027-01-26'],
    ['The petitioner shall deposit the costs within a fortnight.', 'DEPOSIT', '2027-01-26'],
    ['The applicant shall produce the original lease within one month.', 'COURT_DIRECTION', '2027-02-12'],
    ['Respondent No. 2 shall file the status report within a period of 10 days.', 'FILING', '2027-01-22'],
  ])('counts %j from the order date', (text, kind, iso) => {
    const [p] = run(`Order dated 12.01.2027. ${text}`).proposals;
    expect(p).toMatchObject({ kind, dueDate: iso, basis: 'COMPUTED', confidence: 'MEDIUM' });
    expect(p!.dueDateReason).toContain('2027-01-12');
  });

  it('uses an explicit deadline over a computed one, and keeps the amount and party in the title', () => {
    const [p] = run(
      'Order dated 12.01.2027. The petitioner shall deposit Rs. 50,000/- with the Registry on or before 15th February 2027.',
    ).proposals;
    expect(p).toMatchObject({
      kind: 'DEPOSIT',
      title: 'Deposit Rs. 50,000 — Petitioner',
      dueDate: '2027-02-15',
      confidence: 'HIGH',
    });
  });

  it('never turns a limit counted from another event into a date', () => {
    const r = run(
      'Order dated 12.01.2027. Reply within four weeks; rejoinder, if any, within two weeks thereafter. Steps for service be taken within 7 days from receipt of this order.',
    );
    expect(r.proposals.map((p) => [p.kind, p.dueDate])).toEqual([
      ['FILING', '2027-02-09'],
      ['FILING', null],
      ['SERVICE', null],
    ]);
    expect(r.proposals[1]!.dueDateReason).toMatch(/event/);
    expect(r.proposals[1]!.confidence).toBe('LOW');
  });

  it('asks for the order date when the order does not give one, and uses the date the user gives', () => {
    const text = 'Reply be filed within four weeks.';
    expect(run(text).orderDate).toEqual({ iso: null, source: 'NONE', pageNumber: null });
    expect(run(text).proposals[0]).toMatchObject({ dueDate: null, basis: 'NONE' });
    expect(run(text).proposals[0]!.dueDateReason).toMatch(/order date was not found/);
    expect(run(text, '2027-03-01').proposals[0]).toMatchObject({ dueDate: '2027-03-29', basis: 'COMPUTED' });
    expect(run(text, '2027-03-01').orderDate).toMatchObject({ iso: '2027-03-01', source: 'USER' });
  });

  it('ignores narration, the order date itself and dates before the order', () => {
    const r = run(
      'Order dated 12.01.2027. The agreement dated 05.01.2025 was executed between the parties. The plaintiff was directed on 05.01.2026 to file documents.',
    );
    expect(r.proposals.every((p) => p.dueDate === null)).toBe(true);
    expect(run('Present: Ld. counsel for the petitioner. Heard.').proposals).toEqual([]);
  });

  it('keeps the exact sentence and page of each proposal', () => {
    const text =
      'Heard. Issue notice.\nRespondents to file counter affidavit within four weeks. List on 15.03.2027.';
    const r = extractDirections([page('ORDER dated 12.01.2027', 1), page(text, 2)], { now: NOW });
    expect(r.orderDate).toMatchObject({ iso: '2027-01-12', source: 'TEXT', pageNumber: 1 });
    for (const p of r.proposals) {
      expect(p.source.pageNumber).toBe(2);
      expect(text.slice(p.source.start, p.source.end).replace(/\s+/g, ' ')).toBe(p.source.sentence);
    }
    expect(r.proposals.map((p) => p.source.sentence)).toEqual([
      'Respondents to file counter affidavit within four weeks.',
      'List on 15.03.2027.',
    ]);
  });

  it('splits sentences without breaking dates or abbreviations', () => {
    const text =
      'Deposit Rs. 500 by 12.01.2027. Respondent No. 2 to appear. Under O. 39 R. 1 C.P.C. relief is refused.';
    expect(clauses(text).map((s) => text.slice(s.start, s.end))).toEqual([
      'Deposit Rs. 500 by 12.01.2027.',
      'Respondent No. 2 to appear.',
      'Under O. 39 R. 1 C.P.C. relief is refused.',
    ]);
  });

  it('parses numbers and adds calendar periods', () => {
    expect([parseNumber('four'), parseNumber('30'), parseNumber('a'), parseNumber('many')]).toEqual([
      4,
      30,
      1,
      null,
    ]);
    expect(addPeriod('2027-01-31', 1, 'month')).toBe('2027-02-28');
    expect(addPeriod('2028-01-31', 1, 'month')).toBe('2028-02-29');
    expect(addPeriod('2027-12-20', 2, 'week')).toBe('2028-01-03');
    expect(findOrderDate([page('Date: 05/02/2027')], NOW)).toMatchObject({ iso: '2027-02-05' });
  });
});

async function customMember(owner: Session, permissions: string[], label: string): Promise<Session> {
  const role = await as(owner).post('/roles', { name: `${label} ${uid()}`, permissions });
  expect(role.status, JSON.stringify(role.body)).toBe(201);
  const email = `${label.toLowerCase().replace(/\s+/g, '.')}.${uid()}@member.test`;
  expect(
    (await as(owner).post('/users/invite', { email, fullName: label, roleId: role.body.data.id })).status,
  ).toBe(201);
  const accepted = await request(app)
    .post(`${API}/auth/accept-invite`)
    .send({ token: tokenFromOutbox(email, '/invite/'), fullName: label, password: PASSWORD });
  expect(accepted.status).toBe(200);
  return {
    token: accepted.body.data.accessToken,
    userId: accepted.body.data.user.id,
    email,
    organizationId: owner.organizationId,
    cookies: [],
    csrfToken: '',
  };
}

const ORDER = `IN THE COURT OF THE CIVIL JUDGE (SENIOR DIVISION), SYNTHETICA
O.S. No. 101 of 2026
Order dated 12.01.2027
Present: Ld. counsel for the plaintiff.
The defendant shall file the written statement within 30 days. The plaintiff shall deposit Rs. 25,000/- on or before 15th February 2027.
List on 20.02.2027.`;

describe('order proposals API', () => {
  let owner: Session;
  let lawyer: Session;
  let outsider: Session;
  let noDocs: Session;
  let foreign: Session;
  let caseId: string;
  let otherCaseId: string;
  let orderId: string;
  let otherDocId: string;

  const upload = async (s: Session, kase: string, name: string, content: string) => {
    const res = await as(s).upload(
      '/documents',
      { caseId: kase, category: 'ORDER', title: name },
      { name, content: Buffer.from(content), type: 'text/plain' },
    );
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body.data.id as string;
  };

  beforeAll(async () => {
    owner = await ownerAsLawyer(await registerFirm('OrderFirm'));
    lawyer = await addMember(owner, 'LAWYER', { lawyer: true });
    outsider = await addMember(owner, 'LAWYER', { lawyer: true, label: 'outsider' });
    noDocs = await customMember(owner, ['cases:read', 'cases:read_all', 'cases:write'], 'No Docs');
    foreign = await registerFirm('OrderForeign');
    const client = await createClient(owner);
    caseId = (await createCase(owner, client, { leadLawyerId: lawyer.lawyerProfileId })).id;
    otherCaseId = (await createCase(owner, client, { leadLawyerId: lawyer.lawyerProfileId })).id;
    orderId = await upload(lawyer, caseId, 'Order 12.01.2027.txt', ORDER);
    otherDocId = await upload(lawyer, otherCaseId, 'Other order.txt', 'List on 01.03.2027.');
  });

  it('answers 422 until the text has been extracted', async () => {
    const res = await as(lawyer).get(`/documents/${orderId}/order-proposals`);
    expect(res.status).toBe(422);
    expect(res.body.error.details).toMatchObject({ extractionStatus: 'QUEUED' });
  });

  it('proposes each direction with its page, sentence, date and confidence, and creates nothing', async () => {
    await drainExtractionQueue({ organizationId: owner.organizationId });
    const res = await as(lawyer).get(`/documents/${orderId}/order-proposals`);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const d = res.body.data;
    expect(d.orderDate).toMatchObject({ iso: '2027-01-12', source: 'TEXT' });
    expect(
      d.proposals.map((p: { kind: string; dueDate: string; confidence: string; obligationKind: string }) => [
        p.kind,
        p.dueDate,
        p.confidence,
        p.obligationKind,
      ]),
    ).toEqual([
      ['FILING', '2027-02-11', 'MEDIUM', 'FILING'],
      ['DEPOSIT', '2027-02-15', 'HIGH', 'COURT_DIRECTION'],
      ['HEARING_DATE', '2027-02-20', 'HIGH', 'OTHER'],
    ]);
    expect(d.proposals[0].source).toMatchObject({
      pageNumber: 1,
      sentence: 'The defendant shall file the written statement within 30 days.',
    });
    expect(d.disclaimer).toMatch(/check every title and date/i);
    expect((await as(lawyer).get(`/cases/${caseId}/obligations`)).body.data).toEqual([]);
    const audit = await as(owner).get('/audit-logs?action=document.directions_extracted');
    expect(audit.body.data.map((a: { resourceId: string }) => a.resourceId)).toContain(orderId);
  });

  it('validates the order date and keeps documents inside the firm and the matter team', async () => {
    expect((await as(lawyer).get(`/documents/${orderId}/order-proposals?orderDate=2027-02-30`)).status).toBe(
      400,
    );
    expect(
      (await as(lawyer).get(`/documents/${orderId}/order-proposals?orderDate=2027-01-20`)).body.data
        .orderDate,
    ).toMatchObject({ iso: '2027-01-20', source: 'USER' });
    expect((await as(lawyer).get('/documents/not-a-uuid/order-proposals')).status).toBe(400);
    expect((await as(outsider).get(`/documents/${orderId}/order-proposals`)).status).toBe(404);
    expect((await as(foreign).get(`/documents/${orderId}/order-proposals`)).status).toBe(404);
    expect((await as(noDocs).get(`/documents/${orderId}/order-proposals`)).status).toBe(403);
  });

  it('creates only the selected, checked directions through the register, then skips repeats', async () => {
    const items = [
      {
        title: 'File written statement — Defendant',
        kind: 'FILING',
        dueDate: '2027-02-11',
        pageNumber: 1,
        proposalKind: 'FILING',
        sourceSentence: 'The defendant shall file the written statement within 30 days.',
      },
      {
        title: 'Deposit Rs. 25,000 — Plaintiff',
        kind: 'COURT_DIRECTION',
        dueDate: '2027-02-15',
        pageNumber: 1,
      },
    ];
    const res = await as(lawyer).post(`/cases/${caseId}/obligations/from-proposals`, {
      documentId: orderId,
      orderDate: '2027-01-12',
      items,
    });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data.created).toHaveLength(2);
    expect(res.body.data.created[0]).toMatchObject({
      kind: 'FILING',
      title: 'File written statement — Defendant',
      dueDate: '2027-02-11',
      directedOn: '2027-01-12',
    });
    expect(res.body.data.created[0].details).toContain('page 1');
    expect(res.body.data.skipped).toEqual([]);

    const again = await as(lawyer).post(`/cases/${caseId}/obligations/from-proposals`, {
      documentId: orderId,
      items: [items[0], { ...items[1], title: 'Second' }, { ...items[1], title: 'second ' }],
    });
    expect(again.status).toBe(201);
    expect(again.body.data.created.map((o: { title: string }) => o.title)).toEqual(['Second']);
    expect(again.body.data.skipped.map((s: { reason: string }) => s.reason)).toEqual([
      'ALREADY_RECORDED',
      'REPEATED_IN_REQUEST',
    ]);

    const proposals = (await as(lawyer).get(`/documents/${orderId}/order-proposals`)).body.data.proposals as {
      kind: string;
      alreadyRecorded: boolean;
    }[];
    expect(proposals.find((p) => p.kind === 'FILING')?.alreadyRecorded).toBe(true);
    const events = (await as(lawyer).get(`/cases/${caseId}/events`)).body.data as { eventType: string }[];
    expect(events.filter((e) => e.eventType === 'OBLIGATION_ADDED')).toHaveLength(3);
    const audit = await as(owner).get('/audit-logs?action=obligation.create_from_order');
    expect(audit.body.data.length).toBeGreaterThanOrEqual(2);
  });

  it('applies the register rules and refuses bad requests', async () => {
    const item = { title: 'File rejoinder', kind: 'FILING', dueDate: '2027-01-05', pageNumber: 1 };
    // Due before the order date: the obligations rule refuses it, and nothing is created.
    const early = await as(lawyer).post(`/cases/${caseId}/obligations/from-proposals`, {
      documentId: orderId,
      orderDate: '2027-01-12',
      items: [{ ...item, title: 'Valid one', dueDate: '2027-02-01' }, item],
    });
    expect(early.status).toBe(422);
    const titles = (
      (await as(lawyer).get(`/cases/${caseId}/obligations`)).body.data as { title: string }[]
    ).map((o) => o.title);
    expect(titles).not.toContain('Valid one');

    expect(
      (
        await as(lawyer).post(`/cases/${caseId}/obligations/from-proposals`, {
          documentId: orderId,
          items: [],
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await as(lawyer).post(`/cases/${caseId}/obligations/from-proposals`, {
          documentId: orderId,
          items: [{ ...item, kind: 'HEARING' }],
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await as(lawyer).post(`/cases/${caseId}/obligations/from-proposals`, {
          documentId: orderId,
          items: [{ ...item, dueDate: '12.01.2027' }],
        })
      ).status,
    ).toBe(400);
    // The order must belong to this matter.
    expect(
      (
        await as(lawyer).post(`/cases/${caseId}/obligations/from-proposals`, {
          documentId: otherDocId,
          items: [{ ...item, dueDate: null }],
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await as(outsider).post(`/cases/${caseId}/obligations/from-proposals`, {
          documentId: orderId,
          items: [{ ...item, dueDate: null }],
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await as(foreign).post(`/cases/${caseId}/obligations/from-proposals`, {
          documentId: orderId,
          items: [{ ...item, dueDate: null }],
        })
      ).status,
    ).toBe(404);
  });
});
