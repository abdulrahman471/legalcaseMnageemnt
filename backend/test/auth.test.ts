import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { API, PASSWORD, app, as, cookieValue, registerFirm, setCookies, tokenFromOutbox, uid } from './helpers';

const post = (url: string, body: object) => request(app).post(`${API}${url}`).send(body);

/** Calls /auth/refresh exactly like the browser: refresh cookie + double-submit CSRF header. */
function refresh(cookies: string[], opts: { csrf?: string | null; origin?: string } = {}) {
  const csrf = opts.csrf === undefined ? cookieValue(cookies, 'lf_csrf') : opts.csrf;
  const t = request(app).post(`${API}/auth/refresh`).set('Cookie', cookies.map((c) => c.split(';')[0]!).join('; '));
  if (csrf) t.set('X-CSRF-Token', csrf);
  if (opts.origin) t.set('Origin', opts.origin);
  return t;
}

describe('registration & sign-in', () => {
  it('registers a firm, sets HttpOnly refresh cookie, never returns the refresh token in JSON', async () => {
    const emailAddress = `reg.${uid()}@firm.test`;
    const res = await post('/auth/register', { fullName: 'Asha Rao', email: emailAddress, password: PASSWORD, organizationName: 'Rao Chambers (Test)' });
    expect(res.status).toBe(201);
    expect(res.body.data.accessToken).toBeTypeOf('string');
    expect(JSON.stringify(res.body)).not.toMatch(/refreshToken"/);
    const cookies = setCookies(res);
    const rt = cookies.find((c) => c.startsWith('lf_rt='))!;
    expect(rt).toMatch(/HttpOnly/i);
    expect(rt).toMatch(/Path=\/api\/v1\/auth/);
    expect(rt).toMatch(/SameSite=Lax/i);
    expect(res.body.data.user.memberships[0].roleKey).toBe('ORG_OWNER');
  });

  it('rejects duplicate email (409) and weak passwords (400)', async () => {
    const owner = await registerFirm('Dup');
    const dup = await post('/auth/register', { fullName: 'X Y', email: owner.email, password: PASSWORD, organizationName: 'Other (Test)' });
    expect(dup.status).toBe(409);
    const weak = await post('/auth/register', { fullName: 'X Y', email: `weak.${uid()}@firm.test`, password: 'password', organizationName: 'Weak (Test)' });
    expect(weak.status).toBe(400);
    expect(weak.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('uses the same error for unknown accounts and wrong passwords (no enumeration)', async () => {
    const owner = await registerFirm('Enum');
    const unknown = await post('/auth/login', { email: `nobody.${uid()}@firm.test`, password: PASSWORD });
    const wrong = await post('/auth/login', { email: owner.email, password: 'Wrong-Passw0rd' });
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body.error.code).toBe(wrong.body.error.code);
    expect(unknown.body.error.message).toBe(wrong.body.error.message);
  });

  it('locks the account after 5 failed attempts — even the correct password is refused (423)', async () => {
    const owner = await registerFirm('Lock');
    for (let i = 0; i < 5; i++) {
      expect((await post('/auth/login', { email: owner.email, password: `Wrong-Passw0rd${i}` })).status).toBe(401);
    }
    const locked = await post('/auth/login', { email: owner.email, password: PASSWORD });
    expect(locked.status).toBe(423);
    expect(locked.body.error.code).toBe('ACCOUNT_LOCKED');
  });

  it('rejects missing, malformed and tampered access tokens', async () => {
    const owner = await registerFirm('Tok');
    expect((await request(app).get(`${API}/auth/me`)).status).toBe(401);
    expect((await request(app).get(`${API}/auth/me`).set('Authorization', 'Bearer not-a-jwt')).status).toBe(401);
    const [h, p, sig] = owner.token.split('.');
    const forged = `${h}.${Buffer.from(JSON.stringify({ sub: owner.userId, fam: 'x' })).toString('base64url')}.${sig}`;
    expect((await request(app).get(`${API}/auth/me`).set('Authorization', `Bearer ${forged}`)).status).toBe(401);
    expect(p).toBeTruthy();
    expect((await as(owner).get('/auth/me')).status).toBe(200);
  });
});

describe('refresh-token rotation, CSRF and revocation', () => {
  it('requires the double-submit CSRF header and an allowed Origin', async () => {
    const owner = await registerFirm('Csrf');
    expect((await refresh(owner.cookies, { csrf: null })).status).toBe(403);
    expect((await refresh(owner.cookies, { csrf: 'forged-token-value' })).status).toBe(403);
    const evil = await refresh(owner.cookies, { origin: 'https://evil.example' });
    expect(evil.status).toBe(403);
    expect((await refresh(owner.cookies, { origin: 'http://localhost:5173' })).status).toBe(200);
  });

  it('rotates on every refresh; replaying a rotated token revokes the whole session family', async () => {
    const owner = await registerFirm('Rotate');
    const first = await refresh(owner.cookies);
    expect(first.status).toBe(200);
    const rotatedCookies = setCookies(first);
    expect(cookieValue(rotatedCookies, 'lf_rt')).not.toBe(cookieValue(owner.cookies, 'lf_rt'));

    // An attacker replays the ORIGINAL (now rotated) refresh token.
    const replay = await refresh(owner.cookies);
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe('REFRESH_TOKEN_REUSED');

    // The legitimate, newer token is now dead too, and so is the access token of that family.
    expect((await refresh(rotatedCookies)).status).toBe(401);
    expect((await as({ token: first.body.data.accessToken }).get('/auth/me')).status).toBe(401);
  });

  it('logout revokes the session immediately (access token stops working)', async () => {
    const owner = await registerFirm('Logout');
    const res = await request(app)
      .post(`${API}/auth/logout`)
      .set('Cookie', owner.cookies.map((c) => c.split(';')[0]!).join('; '))
      .set('X-CSRF-Token', cookieValue(owner.cookies, 'lf_csrf')!)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(res.status).toBe(200);
    expect((await as(owner).get('/auth/me')).status).toBe(401);
    expect((await refresh(owner.cookies)).status).toBe(401);
  });
});

describe('email verification and password reset', () => {
  it('verifies email with the single-use emailed token', async () => {
    const owner = await registerFirm('Verify');
    const token = tokenFromOutbox(owner.email, 'verify-email\\?token=');
    expect((await post('/auth/verify-email', { token })).status).toBe(200);
    expect((await post('/auth/verify-email', { token })).status).toBe(400);
    expect((await as(owner).get('/auth/me')).body.data.emailVerified).toBe(true);
  });

  it('reset is single-use, revokes every session, and the new password works', async () => {
    const owner = await registerFirm('Reset');
    const unknown = await post('/auth/forgot-password', { email: `ghost.${uid()}@firm.test` });
    const known = await post('/auth/forgot-password', { email: owner.email });
    expect(unknown.status).toBe(200);
    expect(known.body).toEqual(unknown.body); // identical response: no account discovery

    const token = tokenFromOutbox(owner.email, 'reset-password\\?token=');
    const newPassword = 'N3w-Secure-Passw0rd';
    expect((await post('/auth/reset-password', { token, password: newPassword })).status).toBe(200);
    expect((await post('/auth/reset-password', { token, password: newPassword })).status).toBe(400);
    expect((await as(owner).get('/auth/me')).status).toBe(401);
    expect((await post('/auth/login', { email: owner.email, password: PASSWORD })).status).toBe(401);
    expect((await post('/auth/login', { email: owner.email, password: newPassword })).status).toBe(200);
  });
});
