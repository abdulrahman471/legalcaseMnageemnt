import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { config } from '../src/config/env';
import { verificationDeadline } from '../src/shared/security/email-verification';
import { API, PASSWORD, app, as, registerFirm, roleId, tokenFromOutbox, uid } from './helpers';

const ownerDb = new PrismaClient({ datasourceUrl: process.env.DIRECT_DATABASE_URL }); // lexflow_migrator (test set-up only)
afterAll(() => ownerDb.$disconnect());

const post = (url: string, body: object) => request(app).post(`${API}${url}`).send(body);
const register = (email: string, organizationName = `Claimed ${uid()} (Test)`) =>
  post('/auth/register', { fullName: 'Asha Iyer', email, password: PASSWORD, organizationName });
/** Moves an account's creation time back so its verification grace period has passed. */
const ageAccount = (email: string, hours: number) =>
  ownerDb.user.update({ where: { email }, data: { createdAt: new Date(Date.now() - hours * 3_600_000) } });

describe('TEAM-08: an invitation that was never accepted does not lock the address out', () => {
  it('a revoked invitation can be followed by self-registration, which claims the pending account', async () => {
    const firm = await registerFirm('Revoker');
    const email = `revoked.${uid()}@member.test`;
    const invite = await as(firm).post('/users/invite', { email, fullName: 'Pending Person', roleId: await roleId(firm, 'CASE_MANAGER') });
    expect(invite.status).toBe(201);
    expect((await as(firm).delete(`/users/${invite.body.data.membershipId ?? invite.body.data.id}/invite`)).status).toBeLessThan(300);

    const res = await register(email);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data.user).toMatchObject({ email, fullName: 'Asha Iyer', emailVerified: false });
    // The revoking firm is not reachable through the claimed account.
    expect(res.body.data.user.memberships.map((m: { organizationId: string }) => m.organizationId)).not.toContain(firm.organizationId);

    const audit = await as({ token: res.body.data.accessToken }).get('/audit-logs?action=organization.register');
    expect(JSON.stringify(audit.body)).toContain('"claimedPendingAccount":true');
  });

  it('an address with a real account still cannot be registered again', async () => {
    const firm = await registerFirm('Taken');
    expect((await register(firm.email)).status).toBe(409);
  });

  it('an open invitation cannot be claimed by registering: only its emailed link sets the password', async () => {
    const firm = await registerFirm('OpenInvite');
    const email = `open.${uid()}@member.test`;
    expect((await as(firm).post('/users/invite', { email, fullName: 'Pending Person', roleId: await roleId(firm, 'INTAKE_STAFF') })).status).toBe(201);
    const token = tokenFromOutbox(email, '/invite/');

    const refused = await register(email);
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe('INVITATION_PENDING');

    // The invitee is unaffected: the link still asks them to set up the account.
    expect((await request(app).get(`${API}/auth/invitations/${token}`)).body.data.requiresAccountSetup).toBe(true);
    const accepted = await post('/auth/accept-invite', { token, fullName: 'Pending Person', password: PASSWORD });
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200);
    expect(accepted.body.data.user).toMatchObject({ fullName: 'Pending Person', emailVerified: true });
    expect(accepted.body.data.user.memberships.map((m: { organizationId: string }) => m.organizationId)).toContain(firm.organizationId);
  });

  it('two registrations racing for the same pending account: exactly one wins', async () => {
    const firm = await registerFirm('Race');
    const email = `race.${uid()}@member.test`;
    const invite = await as(firm).post('/users/invite', { email, fullName: 'Pending Person', roleId: await roleId(firm, 'CASE_MANAGER') });
    expect((await as(firm).delete(`/users/${invite.body.data.membershipId ?? invite.body.data.id}/invite`)).status).toBeLessThan(300);

    const results = await Promise.all([register(email, `Race A ${uid()} (Test)`), register(email, `Race B ${uid()} (Test)`)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    // The loser's firm was rolled back with it: the address owns exactly one firm.
    const winner = results.find((r) => r.status === 201)!;
    expect(winner.body.data.user.memberships).toHaveLength(1);
  });
});

describe('AUTH-10: email verification is enforced after a grace period', () => {
  it('an existing, unverified account is verified by accepting an emailed invitation', async () => {
    const other = await registerFirm('AlreadyHere');
    const inviter = await registerFirm('Inviter');
    expect((await as(inviter).post('/users/invite', { email: other.email, fullName: 'Ignored', roleId: await roleId(inviter, 'CASE_MANAGER') })).status).toBe(201);
    const token = tokenFromOutbox(other.email, '/invite/');
    const accepted = await post('/auth/accept-invite', { token, password: PASSWORD });
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200);
    expect(accepted.body.data.user).toMatchObject({ emailVerified: true, emailVerificationDeadline: null });
  });

  it('the grace period starts no earlier than EMAIL_VERIFICATION_ENFORCED_FROM', () => {
    const settings = config as { EMAIL_VERIFICATION_ENFORCED_FROM?: Date }; // read-only in app code
    const before = settings.EMAIL_VERIFICATION_ENFORCED_FROM;
    const old = { emailVerifiedAt: null, createdAt: new Date('2026-01-01T00:00:00Z') };
    try {
      settings.EMAIL_VERIFICATION_ENFORCED_FROM = undefined;
      expect(verificationDeadline(old)!.getTime()).toBe(old.createdAt.getTime() + config.EMAIL_VERIFICATION_GRACE_HOURS * 3_600_000);
      const rollout = new Date('2026-12-20T00:00:00Z');
      settings.EMAIL_VERIFICATION_ENFORCED_FROM = rollout;
      expect(verificationDeadline(old)!.getTime()).toBe(rollout.getTime() + config.EMAIL_VERIFICATION_GRACE_HOURS * 3_600_000);
      // An account created after the rollout counts from its own creation.
      const fresh = { emailVerifiedAt: null, createdAt: new Date('2026-12-21T00:00:00Z') };
      expect(verificationDeadline(fresh)!.getTime()).toBe(fresh.createdAt.getTime() + config.EMAIL_VERIFICATION_GRACE_HOURS * 3_600_000);
      expect(verificationDeadline({ ...old, emailVerifiedAt: new Date() })).toBeNull();
    } finally {
      settings.EMAIL_VERIFICATION_ENFORCED_FROM = before;
    }
  });

  it('blocks firm data once the grace period has passed, keeps account routes open, and lifts the block on verification', async () => {
    const owner = await registerFirm('Unverified');
    expect((await as(owner).get('/cases')).status).toBe(200); // inside the grace period
    await ageAccount(owner.email, 73);

    const blocked = await as(owner).get('/cases');
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('EMAIL_NOT_VERIFIED');
    const me = await as(owner).get('/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.data.emailVerified).toBe(false);
    expect(new Date(me.body.data.emailVerificationDeadline).getTime()).toBeLessThan(Date.now());

    expect((await as(owner).post('/auth/resend-verification')).status).toBe(200);
    const token = tokenFromOutbox(owner.email, 'verify-email\\?token=');
    expect((await post('/auth/verify-email', { token })).status).toBe(200);
    expect((await as(owner).get('/cases')).status).toBe(200);
    expect((await as(owner).get('/auth/me')).body.data.emailVerificationDeadline).toBeNull();
  });

  it('a password reset through the emailed link counts as verification', async () => {
    const owner = await registerFirm('ResetVerifies');
    await ageAccount(owner.email, 100);
    expect((await as(owner).get('/cases')).status).toBe(403);

    expect((await post('/auth/forgot-password', { email: owner.email })).status).toBe(200);
    const token = tokenFromOutbox(owner.email, 'reset-password\\?token=');
    const newPassword = 'An0ther-Str0ng-Pass!';
    expect((await post('/auth/reset-password', { token, password: newPassword })).status).toBe(200);
    const login = await post('/auth/login', { email: owner.email, password: newPassword });
    expect(login.status).toBe(200);
    expect(login.body.data.user.emailVerified).toBe(true);
    expect((await as({ token: login.body.data.accessToken, organizationId: owner.organizationId }).get('/cases')).status).toBe(200);
  });

  it('invited members are verified by accepting the emailed invitation', async () => {
    const firm = await registerFirm('InvitedVerified');
    const email = `invited.${uid()}@member.test`;
    expect((await as(firm).post('/users/invite', { email, fullName: 'New Member', roleId: await roleId(firm, 'CASE_MANAGER') })).status).toBe(201);
    const token = tokenFromOutbox(email, '/invite/');
    const accepted = await post('/auth/accept-invite', { token, fullName: 'New Member', password: PASSWORD });
    expect(accepted.status).toBe(200);
    expect(accepted.body.data.user).toMatchObject({ emailVerified: true, emailVerificationDeadline: null });
  });
});
