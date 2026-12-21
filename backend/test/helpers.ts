import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { SystemRoleKey } from '@lexflow/shared';
import { createApp } from '../src/app';
import { email, type MemoryEmailAdapter } from '../src/shared/email/email';

export const app = createApp();
export const outbox = email as MemoryEmailAdapter;
export const PASSWORD = 'Str0ngPassw0rd!';
export const API = '/api/v1';

export interface Session {
  token: string;
  userId: string;
  email: string;
  organizationId: string;
  /** Raw Set-Cookie headers from the last auth response (refresh + CSRF cookies). */
  cookies: string[];
  csrfToken: string;
  lawyerProfileId?: string;
}

export const uid = () => randomUUID().slice(0, 8);

/** Authenticated request helpers bound to one member (optionally forcing an org header). */
export function as(s: Pick<Session, 'token'> & { organizationId?: string }, orgHeader?: string) {
  const withAuth = (t: request.Test) => {
    t.set('Authorization', `Bearer ${s.token}`);
    if (orgHeader ?? s.organizationId) t.set('X-Organization-Id', orgHeader ?? s.organizationId!);
    return t;
  };
  const agent = request(app);
  return {
    get: (url: string) => withAuth(agent.get(`${API}${url}`)),
    post: (url: string, body?: object) => withAuth(agent.post(`${API}${url}`)).send(body ?? {}),
    patch: (url: string, body?: object) => withAuth(agent.patch(`${API}${url}`)).send(body ?? {}),
    put: (url: string, body?: object) => withAuth(agent.put(`${API}${url}`)).send(body ?? {}),
    delete: (url: string) => withAuth(agent.delete(`${API}${url}`)),
    upload: (url: string, fields: Record<string, string>, file: { name: string; content: Buffer; type?: string }) => {
      const t = withAuth(agent.post(`${API}${url}`));
      for (const [k, v] of Object.entries(fields)) t.field(k, v);
      return t.attach('file', file.content, { filename: file.name, contentType: file.type ?? 'application/octet-stream' });
    },
  };
}

export const setCookies = (res: request.Response): string[] => {
  const raw = res.headers['set-cookie'] as unknown;
  return Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
};

export const cookieValue = (cookies: string[], name: string): string | undefined =>
  cookies.map((c) => c.split(';')[0]!).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);

function toSession(res: request.Response, emailAddress: string): Session {
  if (res.status >= 300) throw new Error(`Auth failed (${res.status}): ${JSON.stringify(res.body)}`);
  const d = res.body.data;
  return {
    token: d.accessToken,
    userId: d.user.id,
    email: emailAddress,
    organizationId: d.user.activeOrganizationId,
    cookies: setCookies(res),
    csrfToken: d.csrfToken,
  };
}

/** Registers a brand-new firm; the registrant is its ORG_OWNER. */
export async function registerFirm(label = 'Firm'): Promise<Session> {
  const emailAddress = `owner.${uid()}@${label.toLowerCase().replace(/\W/g, '')}.test`;
  const res = await request(app)
    .post(`${API}/auth/register`)
    .send({ fullName: `${label} Owner`, email: emailAddress, password: PASSWORD, organizationName: `${label} ${uid()} (Test)` });
  return toSession(res, emailAddress);
}

export async function roleId(owner: Session, key: SystemRoleKey): Promise<string> {
  const res = await as(owner).get('/roles');
  const role = (res.body.data as { id: string; key: string }[]).find((r) => r.key === key);
  if (!role) throw new Error(`Role ${key} not found`);
  return role.id;
}

export function tokenFromOutbox(to: string, pathPrefix: string): string {
  const msg = outbox.lastTo(to);
  const match = msg?.text.match(new RegExp(`${pathPrefix}([A-Za-z0-9_-]{20,})`));
  if (!match) throw new Error(`No ${pathPrefix} link emailed to ${to}`);
  return match[1]!;
}

/** Invites a person with the given role through the real invitation flow and signs them in. */
export async function addMember(owner: Session, role: SystemRoleKey, opts: { lawyer?: boolean; label?: string } = {}): Promise<Session> {
  const emailAddress = `${(opts.label ?? role).toLowerCase()}.${uid()}@member.test`;
  const invite = await as(owner).post('/users/invite', { email: emailAddress, fullName: `${role} Member`, roleId: await roleId(owner, role) });
  if (invite.status !== 201) throw new Error(`Invite failed (${invite.status}): ${JSON.stringify(invite.body)}`);
  const token = tokenFromOutbox(emailAddress, '/invite/');
  const accepted = await request(app).post(`${API}/auth/accept-invite`).send({ token, fullName: `${role} Member`, password: PASSWORD });
  const session = toSession(accepted, emailAddress);
  session.organizationId = owner.organizationId;
  if (opts.lawyer) {
    const lp = await as(owner).post('/lawyers', { userId: session.userId });
    if (lp.status !== 201) throw new Error(`Lawyer profile failed (${lp.status}): ${JSON.stringify(lp.body)}`);
    session.lawyerProfileId = lp.body.data.id;
  }
  return session;
}

/** Ensures the owner has an advocate profile (needed to lead cases they create). */
export async function ownerAsLawyer(owner: Session): Promise<Session> {
  const lp = await as(owner).post('/lawyers', { userId: owner.userId, barEnrollmentNo: `D/${Math.floor(Math.random() * 9000) + 1000}/2015` });
  if (lp.status !== 201) throw new Error(`Owner lawyer profile failed (${lp.status}): ${JSON.stringify(lp.body)}`);
  return { ...owner, lawyerProfileId: lp.body.data.id };
}

export async function createClient(s: Session, name = 'Test Client'): Promise<string> {
  const res = await as(s).post('/clients', { clientType: 'INDIVIDUAL', name: `${name} ${uid()}`, consentRecorded: true });
  if (res.status !== 201) throw new Error(`Client failed (${res.status}): ${JSON.stringify(res.body)}`);
  return res.body.data.id;
}

export async function createCase(s: Session, clientId: string, extra: Record<string, unknown> = {}): Promise<{ id: string; caseRef: string }> {
  const res = await as(s).post('/cases', { title: `Test matter ${uid()}`, primaryClientId: clientId, category: 'CIVIL', caseType: 'Civil suit', ...extra });
  if (res.status !== 201) throw new Error(`Case failed (${res.status}): ${JSON.stringify(res.body)}`);
  return { id: res.body.data.id, caseRef: res.body.data.caseRef };
}

/** A valid minimal PDF for upload tests. */
export const tinyPdf = () => Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n', 'latin1');

/** First global court with a location and courtroom. */
export async function globalCourtroom(s: Session): Promise<{ courtId: string; courtLocationId: string; courtroomId: string; courtroom2Id: string }> {
  const list = await as(s).get('/courts?search=Tis%20Hazari');
  const courtId = (list.body.data as { id: string; name: string }[]).find((c) => c.name.includes('Central Delhi'))?.id;
  if (!courtId) throw new Error(`Global court not found: ${JSON.stringify(list.body)}`);
  const detail = await as(s).get(`/courts/${courtId}`);
  const loc = detail.body.data.locations[0];
  return { courtId, courtLocationId: loc.id, courtroomId: loc.courtrooms[0].id, courtroom2Id: loc.courtrooms[1].id };
}
