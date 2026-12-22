import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { partyKey } from '../src/modules/relations/relations.service';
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

/** Case relationship graph: links between matters and the matter graph (synthetic firms only). */

type Node = {
  key: string;
  type: string;
  label: string;
  href: string | null;
  restricted: boolean;
  ourSide?: boolean;
};
type Edge = { from: string; to: string; kind: string; label: string };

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

describe('partyKey', () => {
  it('folds honorifics, company suffixes, punctuation and word order', () => {
    expect(partyKey('M/s. Kaveri Infra Projects Pvt. Ltd.')).toBe(partyKey('Kaveri Infra Projects'));
    expect(partyKey('Smt. Lakshmi Narayanan')).toBe(partyKey('NARAYANAN, Lakshmi'));
    expect(partyKey('Kaveri Infra')).not.toBe(partyKey('Kaveri Infra Projects'));
  });
});

describe('case links and graph', () => {
  let owner: Session;
  let lawyer: Session;
  let reader: Session;
  let foreign: Session;
  let trial: { id: string; caseRef: string };
  let appeal: { id: string; caseRef: string };
  let sibling: { id: string; caseRef: string };
  let secret: { id: string; caseRef: string };
  let foreignCase: { id: string };
  let tag: string;

  beforeAll(async () => {
    owner = await ownerAsLawyer(await registerFirm('LinkFirm'));
    lawyer = await addMember(owner, 'LAWYER', { lawyer: true });
    reader = await customMember(owner, ['cases:read', 'cases:read_all'], 'Link Reader');
    foreign = await ownerAsLawyer(await registerFirm('LinkForeign'));
    tag = uid();
    const opponent = `Kaveri Infra Projects ${tag}`;
    const client = await createClient(owner, `Meera Iyer ${tag}`);
    const team = { leadLawyerId: lawyer.lawyerProfileId };
    trial = await createCase(owner, client, {
      ...team,
      title: `Trial ${tag}`,
      parties: [
        { partyRole: 'PLAINTIFF', name: `Meera Iyer ${tag}`, isOurClient: true },
        { partyRole: 'DEFENDANT', name: opponent },
        { partyRole: 'OTHER', name: `M/s. ${opponent} Pvt. Ltd.` },
      ],
    });
    appeal = await createCase(owner, client, { ...team, title: `Appeal ${tag}` });
    sibling = await createCase(owner, client, {
      ...team,
      title: `Sibling ${tag}`,
      parties: [{ partyRole: 'RESPONDENT', name: `${opponent} Limited` }],
    });
    secret = await createCase(owner, client, {
      leadLawyerId: owner.lawyerProfileId,
      title: `Secret ${tag}`,
      parties: [{ partyRole: 'RESPONDENT', name: opponent }],
    });
    foreignCase = await createCase(foreign, await createClient(foreign), {
      leadLawyerId: foreign.lawyerProfileId,
    });
  });

  it('links an appeal to the trial matter and shows it from both sides, with timeline and audit', async () => {
    const res = await as(lawyer).post(`/cases/${appeal.id}/links`, {
      toCaseId: trial.id,
      kind: 'APPEAL_OF',
      note: 'First appeal against the decree',
    });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data).toMatchObject({
      kind: 'APPEAL_OF',
      direction: 'OUTGOING',
      label: 'Appeal of',
      restricted: false,
      case: { id: trial.id },
    });

    const fromTrial = await as(lawyer).get(`/cases/${trial.id}/links`);
    expect(fromTrial.status).toBe(200);
    expect(fromTrial.body.data).toEqual([
      expect.objectContaining({
        direction: 'INCOMING',
        label: 'Appealed in',
        case: expect.objectContaining({ id: appeal.id }),
      }),
    ]);

    for (const id of [appeal.id, trial.id]) {
      const events = (await as(owner).get(`/cases/${id}/events`)).body.data as { eventType: string }[];
      expect(events.map((e) => e.eventType)).toContain('CASE_LINKED');
    }
    const audit = await as(owner).get('/audit-logs?action=case.link_add');
    expect(audit.body.data.map((a: { resourceId: string }) => a.resourceId)).toContain(res.body.data.id);
  });

  it('refuses duplicates (either way round), self links and bad input', async () => {
    expect(
      (await as(lawyer).post(`/cases/${appeal.id}/links`, { toCaseId: trial.id, kind: 'APPEAL_OF' })).status,
    ).toBe(409);
    expect(
      (await as(lawyer).post(`/cases/${trial.id}/links`, { toCaseId: appeal.id, kind: 'APPEAL_OF' })).status,
    ).toBe(409);
    expect(
      (await as(lawyer).post(`/cases/${trial.id}/links`, { toCaseId: trial.id, kind: 'CONNECTED' })).status,
    ).toBe(422);
    expect(
      (await as(lawyer).post(`/cases/${trial.id}/links`, { toCaseId: appeal.id, kind: 'COUSIN_OF' })).status,
    ).toBe(400);
    expect(
      (await as(lawyer).post(`/cases/${trial.id}/links`, { toCaseId: 'not-a-uuid', kind: 'CONNECTED' }))
        .status,
    ).toBe(400);
    expect(
      (
        await as(lawyer).post(`/cases/${trial.id}/links`, {
          toCaseId: appeal.id,
          kind: 'CONNECTED',
          extra: 1,
        })
      ).status,
    ).toBe(400);
  });

  it('cannot link to a matter the caller cannot open, or to another firm', async () => {
    expect(
      (await as(lawyer).post(`/cases/${trial.id}/links`, { toCaseId: secret.id, kind: 'CONNECTED' })).status,
    ).toBe(404);
    expect(
      (await as(lawyer).post(`/cases/${secret.id}/links`, { toCaseId: trial.id, kind: 'CONNECTED' })).status,
    ).toBe(404);
    expect(
      (await as(owner).post(`/cases/${trial.id}/links`, { toCaseId: foreignCase.id, kind: 'CONNECTED' }))
        .status,
    ).toBe(404);
    expect(
      (await as(foreign).post(`/cases/${foreignCase.id}/links`, { toCaseId: trial.id, kind: 'CONNECTED' }))
        .status,
    ).toBe(404);
    expect((await as(foreign).get(`/cases/${trial.id}/links`)).status).toBe(404);
    expect((await as(foreign).get(`/cases/${trial.id}/graph`)).status).toBe(404);
  });

  it('needs cases:write to link and cases:read to look', async () => {
    expect((await as(reader).get(`/cases/${trial.id}/links`)).status).toBe(200);
    expect((await as(reader).get(`/cases/${trial.id}/graph`)).status).toBe(200);
    expect(
      (await as(reader).post(`/cases/${trial.id}/links`, { toCaseId: sibling.id, kind: 'CONNECTED' })).status,
    ).toBe(403);
  });

  it('shows a link to a matter the caller cannot open only as restricted', async () => {
    const res = await as(owner).post(`/cases/${trial.id}/links`, {
      toCaseId: secret.id,
      kind: 'CONNECTED',
      note: 'Private note',
    });
    expect(res.status).toBe(201);
    const links = (await as(lawyer).get(`/cases/${trial.id}/links`)).body.data as {
      case: unknown;
      restricted: boolean;
      note: string | null;
    }[];
    const hidden = links.find((l) => l.restricted);
    expect(hidden).toMatchObject({ case: null, note: null, restricted: true });
    const graph = (await as(lawyer).get(`/cases/${trial.id}/graph`)).body.data as { nodes: Node[] };
    const restricted = graph.nodes.filter((n) => n.restricted);
    expect(restricted).toHaveLength(1);
    expect(restricted[0]).toMatchObject({ label: 'Restricted matter', href: null });
    expect(JSON.stringify(graph)).not.toContain(secret.caseRef);
    expect(JSON.stringify(graph)).not.toContain(`Secret ${tag}`);
  });

  it('draws parties (folded by name, our side marked), advocates, linked matters and matters sharing a party', async () => {
    const res = await as(lawyer).get(`/cases/${trial.id}/graph`);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const { center, nodes, edges } = res.body.data as { center: string; nodes: Node[]; edges: Edge[] };
    expect(center).toBe(`case:${trial.id}`);
    const parties = nodes.filter((n) => n.type === 'PARTY');
    expect(parties).toHaveLength(2); // the opponent written twice is one node
    expect(parties.find((p) => p.ourSide)?.label).toBe(`Meera Iyer ${tag}`);
    expect(nodes.find((n) => n.type === 'ADVOCATE')?.href).toBe(`/team/${lawyer.lawyerProfileId}`);
    expect(nodes.find((n) => n.key === `case:${appeal.id}`)).toMatchObject({
      type: 'LINKED_MATTER',
      href: `/cases/${appeal.id}`,
    });
    // The same opponent on the sibling matter (lawyer can open it); never the secret matter.
    expect(nodes.find((n) => n.key === `case:${sibling.id}`)).toMatchObject({ type: 'RELATED_MATTER' });
    expect(edges.some((e) => e.kind === 'SHARED_PARTY' && e.to === `case:${sibling.id}`)).toBe(true);
    expect(nodes.some((n) => n.key === `case:${secret.id}`)).toBe(false);

    // The owner can open the secret matter: it is now a linked matter and also shares the party.
    const mine = (await as(owner).get(`/cases/${trial.id}/graph`)).body.data as {
      nodes: Node[];
      edges: Edge[];
    };
    expect(mine.nodes.find((n) => n.key === `case:${secret.id}`)).toMatchObject({
      type: 'LINKED_MATTER',
      restricted: false,
    });
    expect(mine.edges.some((e) => e.kind === 'SHARED_PARTY' && e.to === `case:${secret.id}`)).toBe(true);
  });

  it('removes a link (write access to this matter), records it, and 404s a second time', async () => {
    const links = (await as(lawyer).get(`/cases/${appeal.id}/links`)).body.data as { id: string }[];
    const id = links[0]!.id;
    expect((await as(reader).delete(`/cases/${appeal.id}/links/${id}`)).status).toBe(403);
    expect((await as(foreign).delete(`/cases/${appeal.id}/links/${id}`)).status).toBe(404);
    expect((await as(lawyer).delete(`/cases/${sibling.id}/links/${id}`)).status).toBe(404); // not a link of that matter
    const res = await as(lawyer).delete(`/cases/${appeal.id}/links/${id}`);
    expect(res.status).toBe(200);
    expect((await as(lawyer).delete(`/cases/${appeal.id}/links/${id}`)).status).toBe(404);
    expect((await as(lawyer).get(`/cases/${appeal.id}/links`)).body.data).toEqual([]);
    const events = (await as(owner).get(`/cases/${trial.id}/events`)).body.data as { eventType: string }[];
    expect(events.map((e) => e.eventType)).toContain('CASE_UNLINKED');
    const audit = await as(owner).get('/audit-logs?action=case.link_remove');
    expect(audit.body.data.map((a: { resourceId: string }) => a.resourceId)).toContain(id);
  });
});
