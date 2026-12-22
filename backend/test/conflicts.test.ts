import { describe, expect, beforeAll, it } from 'vitest';
import { compareNames, nameParts } from '../src/modules/conflicts/conflicts.service';
import { addMember, as, createCase, ownerAsLawyer, registerFirm, uid, type Session } from './helpers';

/** Conflict-of-interest search over the firm's own records (synthetic names only). */

describe('name matching', () => {
  const cmp = (a: string, b: string) => compareNames(nameParts(a), nameParts(b));

  it('ignores honorifics, punctuation, case and company suffixes', () => {
    expect(cmp('Smt. Kavita R. Deshmukh', 'kavita deshmukh')?.level).toBe('EXACT'); // a middle initial is not a core word
    expect(cmp('M/s Zenvora Textiles Pvt. Ltd.', 'ZENVORA TEXTILES PRIVATE LIMITED')).toEqual({ level: 'EXACT', score: 100 });
    expect(cmp('Ravi Shankar Iyer', 'Ravi Iyer')?.level).toBe('STRONG');
  });

  it('allows one-letter spelling slips and swapped letters in longer words', () => {
    expect(cmp('Harpreet Agrawal', 'Harpreet Agarwal')?.level).toBe('STRONG');
    expect(cmp('Zenvora Textiles', 'Zenvora Textile')?.level).toBe('STRONG');
  });

  it('does not match on a common surname alone, but does on initials that fit', () => {
    expect(cmp('Anil Sharma', 'Sunita Sharma')).toBeNull();
    expect(cmp('Rajesh Kumar', 'Mahesh Kumar')).toBeNull();
    expect(cmp('A. K. Talwarkar', 'Anil Kumar Talwarkar')?.level).toBe('POSSIBLE');
  });
});

describe('POST /conflicts/check', () => {
  let owner: Session;
  let lawyer: Session;
  let intake: Session;
  let foreign: Session;
  const tag = uid().replace(/[^a-z]/g, 'q');
  const clientName = `Ishaan Vellanki ${tag}`;
  const opponent = `Brightwater Logistics ${tag} Pvt Ltd`;
  const witness = `Meera Okonkwo ${tag}`;
  let clientId: string;
  let openCase: { id: string; caseRef: string };
  let hiddenCase: { id: string; caseRef: string };

  beforeAll(async () => {
    owner = await ownerAsLawyer(await registerFirm('ConflictFirm'));
    lawyer = await addMember(owner, 'LAWYER', { lawyer: true });
    intake = await addMember(owner, 'INTAKE_STAFF');
    foreign = await registerFirm('ConflictForeign');
    const c = await as(owner).post('/clients', {
      clientType: 'INDIVIDUAL',
      name: clientName,
      consentRecorded: true,
      contacts: [{ name: `Farhan Quddusi ${tag}`, isPrimary: true }],
    });
    expect(c.status, JSON.stringify(c.body)).toBe(201);
    clientId = c.body.data.id;
    openCase = await createCase(owner, clientId, { leadLawyerId: lawyer.lawyerProfileId });
    hiddenCase = await createCase(owner, clientId);
    for (const [caseId, body] of [
      [openCase.id, { partyRole: 'PETITIONER', name: clientName, isOurClient: true }],
      [openCase.id, { partyRole: 'RESPONDENT', name: opponent }],
      [hiddenCase.id, { partyRole: 'DEFENDANT', name: opponent }],
      [hiddenCase.id, { partyRole: 'WITNESS', name: witness }],
    ] as const) {
      const r = await as(owner).post(`/cases/${caseId}/parties`, body);
      expect(r.status, JSON.stringify(r.body)).toBe(201);
    }
  });

  it('flags a prospective client who was on the other side as a conflict, with the matter', async () => {
    const res = await as(lawyer).post('/conflicts/check', { names: [{ name: `M/s Brightwater Logistics ${tag} Private Limited`, side: 'CLIENT' }] });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.risk).toBe('CONFLICT');
    expect(res.body.data.disclaimer).toMatch(/advocate must review/);
    const [r] = res.body.data.results;
    const visible = r.matches.find((m: { case: { id: string } | null }) => m.case?.id === openCase.id);
    expect(visible).toMatchObject({ source: 'CASE_PARTY', level: 'EXACT', risk: 'CONFLICT', restricted: false, partyRole: 'RESPONDENT', ourSide: false });
    expect(visible.reason).toContain(openCase.caseRef);
  });

  it('hides the detail of matters the caller cannot open but still reports the match', async () => {
    const res = await as(lawyer).post('/conflicts/check', { names: [{ name: opponent, side: 'CLIENT' }] });
    const hidden = res.body.data.results[0].matches.filter((m: { restricted: boolean }) => m.restricted);
    expect(hidden).toHaveLength(1);
    expect(hidden[0]).toMatchObject({ case: null, client: null, risk: 'CONFLICT' });
    expect(JSON.stringify(hidden[0])).not.toContain(hiddenCase.caseRef);
    // Intake staff (no case access) can run the check; every matter is restricted for them.
    const front = await as(intake).post('/conflicts/check', { names: [{ name: opponent, side: 'CLIENT' }] });
    expect(front.status).toBe(200);
    expect(front.body.data.results[0].matches.every((m: { restricted: boolean }) => m.restricted)).toBe(true);
    expect(front.body.data.risk).toBe('CONFLICT');
  });

  it('flags acting against an existing client or their contact person', async () => {
    const res = await as(owner).post('/conflicts/check', {
      names: [
        { name: `ishaan vellanki ${tag}`, side: 'OPPOSING' },
        { name: `Farhan Quddusi ${tag}`, side: 'OPPOSING' },
      ],
    });
    expect(res.body.data.risk).toBe('CONFLICT');
    const [byClient, byContact] = res.body.data.results;
    expect(byClient.matches.map((m: { source: string }) => m.source)).toEqual(expect.arrayContaining(['CLIENT', 'CASE_PARTY']));
    expect(byClient.risk).toBe('CONFLICT');
    expect(byContact.matches[0]).toMatchObject({ source: 'CLIENT_CONTACT', risk: 'CONFLICT', client: { id: clientId } });
  });

  it('treats a returning client and a witness as relationships to review, and unknown names as clear', async () => {
    const res = await as(owner).post('/conflicts/check', {
      names: [
        { name: clientName, side: 'CLIENT' },
        { name: witness, side: 'OPPOSING' },
        { name: `Unheard Ofname ${tag}`, side: 'OPPOSING' },
      ],
    });
    expect(res.body.data.results.map((r: { risk: string }) => r.risk)).toEqual(['REVIEW', 'REVIEW', 'CLEAR']);
    expect(res.body.data.risk).toBe('REVIEW');
  });

  it('excludes the matter being edited and never sees another firm', async () => {
    const res = await as(owner).post('/conflicts/check', { names: [{ name: opponent, side: 'CLIENT' }], excludeCaseId: openCase.id });
    expect(res.body.data.results[0].matches.map((m: { case: { id: string } | null }) => m.case?.id)).not.toContain(openCase.id);
    const other = await as(foreign).post('/conflicts/check', { names: [{ name: opponent, side: 'CLIENT' }, { name: clientName, side: 'OPPOSING' }] });
    expect(other.status).toBe(200);
    expect(other.body.data.risk).toBe('CLEAR');
  });

  it('records each check in the audit log and validates input', async () => {
    const audit = await as(owner).get('/audit-logs?action=conflict.check');
    expect(audit.status).toBe(200);
    expect(audit.body.data.length).toBeGreaterThan(0);
    expect(audit.body.data[0]).toMatchObject({ action: 'conflict.check' });
    expect((await as(owner).post('/conflicts/check', { names: [] })).status).toBe(400);
    expect((await as(owner).post('/conflicts/check', { names: [{ name: 'x' }] })).status).toBe(400);
    expect((await as(owner).post('/conflicts/check', { names: [{ name: 'Valid Name', side: 'JUDGE' }] })).status).toBe(400);
  });
});
