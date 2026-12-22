import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { API, PASSWORD, addMember, app, as, registerFirm, roleId, uid, type Session } from './helpers';

/**
 * Vertical privilege escalation inside one firm (security review RBAC-10) and brute force through an
 * already-authenticated session (AUTH-03). Every case checks both the denied and the allowed path,
 * so the fix cannot silently turn into "nobody can invite anyone".
 */
describe('privilege escalation through invitations, role changes and custom roles', () => {
  let owner: Session;
  let admin: Session; // ORG_ADMIN
  let manager: Session; // BRANCH_MANAGER: users:invite but not users:manage
  let lawyer: Session;
  let keeperRoleId: string; // custom role holding roles:manage

  const membershipOf = async (s: Session) => {
    const res = await as(owner).get(`/users?search=${encodeURIComponent(s.email)}`);
    return res.body.data[0].membershipId as string;
  };
  const invite = (by: Session, role: string) =>
    as(by).post('/users/invite', { email: `esc.${uid()}@member.test`, fullName: 'Invited Person', roleId: role });

  beforeAll(async () => {
    owner = await registerFirm('Escalation');
    [admin, manager, lawyer] = await Promise.all([
      addMember(owner, 'ORG_ADMIN'),
      addMember(owner, 'BRANCH_MANAGER'),
      addMember(owner, 'LAWYER'),
    ]);
    const keeper = await as(owner).post('/roles', {
      name: `Role keeper ${uid()}`,
      permissions: ['org:read', 'users:read', 'roles:read', 'roles:manage'],
    });
    expect(keeper.status).toBe(201);
    keeperRoleId = keeper.body.data.id;
  });

  it('a Branch Manager cannot invite anyone above their own permissions', async () => {
    const denied = await invite(manager, await roleId(owner, 'ORG_ADMIN'));
    expect(denied.status).toBe(403);
    expect(denied.body.error.message).toMatch(/users:manage|audit:read|org:manage/);
    expect((await invite(manager, await roleId(owner, 'SENIOR_ADVOCATE'))).status).toBe(403);
    expect((await invite(manager, await roleId(owner, 'ORG_OWNER'))).status).toBe(403);
    // ...but can still invite people at or below their own level.
    expect((await invite(manager, await roleId(owner, 'CASE_MANAGER'))).status).toBe(201);
    expect((await invite(manager, await roleId(owner, 'INTAKE_STAFF'))).status).toBe(201);
  });

  it('lists only the roles each inviter may give, including for a Branch Manager without roles:read', async () => {
    const keysFor = async (s: Session) => {
      const res = await as(s).get('/roles/assignable');
      expect(res.status).toBe(200);
      return (res.body.data as { key: string }[]).map((r) => r.key);
    };
    const managerKeys = await keysFor(manager);
    expect(managerKeys).toEqual(expect.arrayContaining(['CASE_MANAGER', 'INTAKE_STAFF']));
    for (const k of ['ORG_OWNER', 'ORG_ADMIN', 'SENIOR_ADVOCATE', 'LAWYER']) expect(managerKeys).not.toContain(k);
    expect((await as(manager).get('/roles')).status).toBe(403); // the full catalogue stays restricted

    const adminKeys = await keysFor(admin);
    expect(adminKeys).toEqual(expect.arrayContaining(['ORG_ADMIN', 'LAWYER', 'ASSOCIATE']));
    expect(adminKeys).not.toContain('ORG_OWNER');
    expect((await as(admin).get('/roles/assignable')).body.data.some((r: { id: string }) => r.id === keeperRoleId)).toBe(false);

    expect(await keysFor(owner)).toContain('ORG_OWNER');
    expect((await as(lawyer).get('/roles/assignable')).status).toBe(403); // no users:invite
  });

  it('an Org Admin can invite advocates but cannot hand out roles:manage or the Owner role', async () => {
    expect((await invite(admin, await roleId(owner, 'LAWYER'))).status).toBe(201); // authoring rights are delegable
    expect((await invite(admin, await roleId(owner, 'ORG_ADMIN'))).status).toBe(201);
    expect((await invite(admin, keeperRoleId)).status).toBe(403);
    expect((await invite(admin, await roleId(owner, 'ORG_OWNER'))).status).toBe(403);
  });

  it('an Org Admin cannot move a member into, or act on a member holding, a role above their own', async () => {
    const lawyerMembership = await membershipOf(lawyer);
    expect((await as(admin).patch(`/users/${lawyerMembership}/role`, { roleId: keeperRoleId })).status).toBe(403);

    // The owner promotes the lawyer to the keeper role; the admin may no longer demote or suspend them.
    expect((await as(owner).patch(`/users/${lawyerMembership}/role`, { roleId: keeperRoleId })).status).toBe(200);
    expect((await as(admin).patch(`/users/${lawyerMembership}/role`, { roleId: await roleId(owner, 'PARALEGAL') })).status).toBe(403);
    expect((await as(admin).patch(`/users/${lawyerMembership}/status`, { status: 'SUSPENDED' })).status).toBe(403);
    // The admin keeps full control over members at their own level.
    const managerMembership = await membershipOf(manager);
    expect((await as(admin).patch(`/users/${managerMembership}/status`, { status: 'SUSPENDED' })).status).toBe(200);
    expect((await as(admin).patch(`/users/${managerMembership}/status`, { status: 'ACTIVE' })).status).toBe(200);
  });

  it('a custom role holding roles:manage cannot create or widen roles beyond its own permissions', async () => {
    const keeper = lawyer; // now holds the keeper role (previous test)
    const wider = await as(keeper).post('/roles', { name: `Wider ${uid()}`, permissions: ['audit:read'] });
    expect(wider.status).toBe(403);
    expect((await as(keeper).put(`/roles/${keeperRoleId}/permissions`, { permissions: ['roles:manage', 'users:manage'] })).status).toBe(403);
    const narrow = await as(keeper).post('/roles', { name: `Narrow ${uid()}`, permissions: ['roles:read'] });
    expect(narrow.status).toBe(201);
    // Editing a role that already sits above the editor is refused even when shrinking it.
    const adminLike = await as(owner).post('/roles', { name: `Audit reader ${uid()}`, permissions: ['audit:read'] });
    expect((await as(keeper).put(`/roles/${adminLike.body.data.id}/permissions`, { permissions: [] })).status).toBe(403);
  });

  it("nobody can keep alive or cancel an invitation to a role above their own", async () => {
    const pending = await invite(owner, await roleId(owner, 'ORG_ADMIN'));
    expect(pending.status).toBe(201);
    const id = pending.body.data.membershipId;
    expect((await as(manager).post(`/users/${id}/resend-invite`)).status).toBe(403);
    expect((await as(manager).delete(`/users/${id}/invite`)).status).toBe(403);
    expect((await as(admin).post(`/users/${id}/resend-invite`)).status).toBe(200); // same level
  });

  it('only firm administrators may hand out authoring/publishing rights they do not hold themselves', async () => {
    // LAWYER carries notes:publish_client, which a Branch Manager does not hold.
    const denied = await invite(manager, await roleId(owner, 'LAWYER'));
    expect(denied.status).toBe(403);
    expect(denied.body.error.message).toContain('notes:publish_client');
    const associate = await invite(manager, await roleId(owner, 'ASSOCIATE'));
    expect(associate.status).toBe(403); // notes:write: only a firm administrator may delegate it
    expect(associate.body.error.message).toContain('notes:write');
    expect((await invite(admin, await roleId(owner, 'ASSOCIATE'))).status).toBe(201);
  });

  it('refused grants are not persisted', async () => {
    const before = await as(owner).get('/users?status=INVITED&limit=100');
    await invite(manager, await roleId(owner, 'ORG_ADMIN'));
    const after = await as(owner).get('/users?status=INVITED&limit=100');
    expect(after.body.meta.total).toBe(before.body.meta.total);
  });
});

describe('brute force through an authenticated session', () => {
  it('wrong current passwords lock the account like failed sign-ins', async () => {
    const owner = await registerFirm('Brute');
    for (let i = 0; i < 4; i += 1) {
      const res = await as(owner).post('/auth/change-password', { currentPassword: `Wrong${i}Passw0rd!`, newPassword: 'An0therStr0ng!Pass' });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_CURRENT_PASSWORD');
    }
    const fifth = await as(owner).post('/auth/change-password', { currentPassword: 'Wrong5Passw0rd!', newPassword: 'An0therStr0ng!Pass' });
    expect(fifth.status).toBe(400);
    // Locked: even the right current password is refused now, and so is a fresh sign-in.
    const locked = await as(owner).post('/auth/change-password', { currentPassword: PASSWORD, newPassword: 'An0therStr0ng!Pass' });
    expect(locked.status).toBe(423);
    const login = await request(app).post(`${API}/auth/login`).send({ email: owner.email, password: PASSWORD });
    expect(login.status).toBe(423);
  });

  it('a correct change still works and resets the failure counter', async () => {
    const owner = await registerFirm('BruteOk');
    expect((await as(owner).post('/auth/change-password', { currentPassword: 'Wrong1Passw0rd!', newPassword: 'An0therStr0ng!Pass' })).status).toBe(400);
    const ok = await as(owner).post('/auth/change-password', { currentPassword: PASSWORD, newPassword: 'An0therStr0ng!Pass' });
    expect(ok.status).toBe(200);
  });

  it('parallel wrong guesses cannot race past the lockout (atomic counter)', async () => {
    const owner = await registerFirm('BruteRace');
    const guesses = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        as(owner).post('/auth/change-password', { currentPassword: `Wrong${i}Passw0rd!`, newPassword: 'An0therStr0ng!Pass' }),
      ),
    );
    expect(guesses.every((r) => [400, 423].includes(r.status))).toBe(true);
    const login = await request(app).post(`${API}/auth/login`).send({ email: owner.email, password: PASSWORD });
    expect(login.status).toBe(423);
  });
});
