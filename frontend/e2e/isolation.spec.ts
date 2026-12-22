import { apiGet, apiToken, expect, signIn, test, USERS } from './fixtures';

/**
 * BL-T02 — two-tenant isolation through the UI. A Harbourline user pastes Saffron Lane URLs into
 * the address bar. Every one must answer "not found" (never the record, never a 403 that confirms
 * existence), and the attempt must appear in Harbourline's own audit log (SEC-GAP-02).
 */
test('another firm\'s record URLs show "not found" and the attempts are audited', async ({ page, request, problems }) => {
  const victim = await apiToken(request, USERS.owner);
  const cases = await apiGet<{ id: string; title: string }[]>(request, victim, '/cases?limit=1');
  const clients = await apiGet<{ id: string; name: string }[]>(request, victim, '/clients?limit=1');
  const docs = await apiGet<{ id: string; title: string }[]>(request, victim, '/documents?limit=1');
  const targets = [`/cases/${cases[0]!.id}`, `/clients/${clients[0]!.id}`, `/documents/${docs[0]!.id}`];
  for (const t of targets) problems.allow(404, t);

  await signIn(page, USERS.otherFirmOwner);
  for (const t of targets) {
    await page.goto(t);
    await expect(page.getByText('Not found'), t).toBeVisible();
  }
  await expect(page.getByText(cases[0]!.title)).toHaveCount(0);
  await expect(page.getByText(clients[0]!.name)).toHaveCount(0);

  // The attacker's firm log records the attempt; the victim's data never appears in it.
  await page.goto(`/audit?action=access.not_found`);
  await expect(page.getByText('access.not_found').first()).toBeVisible();
  expect(problems.list).toEqual([]);
});
