import { expect, pick, signIn, stamp, test, USERS } from './fixtures';

/** Write paths not covered by the lifecycle spec: invitations and the advocate-conflict override. */

test('invite a colleague, then revoke the pending invitation', async ({ page, problems }) => {
  const s = stamp();
  const email = `synthetic.invitee.${s}@saffronlane.test`;
  await signIn(page, USERS.owner);
  await page.goto('/settings/members');
  await page.getByRole('button', { name: 'Invite' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Email').fill(email);
  await dialog.getByLabel('Name (optional)').fill(`Synthetic Invitee ${s}`);
  await dialog.getByLabel('Role').selectOption({ label: 'Paralegal' });
  await dialog.getByRole('button', { name: 'Send invitation' }).click();
  await expect(dialog).toBeHidden();

  const row = page.getByRole('row').filter({ hasText: email });
  await expect(row).toBeVisible();
  await expect(row).toContainText(/invited/i);

  await row.getByRole('button', { name: /^Actions for/ }).click();
  await page.getByRole('menuitem', { name: 'Revoke invitation' }).click();
  await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: 'Revoke' }).click();
  await expect(page.getByRole('row').filter({ hasText: email })).toHaveCount(0);
  expect(problems.list).toEqual([]);
});

test('double-booking an advocate is blocked until an override reason is given', async ({ page, problems }) => {
  const s = stamp();
  const day = String(1 + (parseInt(s, 36) % 27)).padStart(2, '0');
  const at = `2032-02-${day}T15:00`; // far future, random day: no clash with seed data
  problems.allow(409, '/api/v1/hearings');
  await signIn(page, USERS.owner);

  // Two different matters led by the same advocate (the signed-in owner), listed at the same time.
  const schedule = async (caseSearch: string) => {
    await page.goto('/hearings?new=1');
    const dialog = page.getByRole('dialog');
    await pick(page, 'Matter', caseSearch);
    await dialog.getByLabel('Date & time (IST)').fill(at);
    await dialog.getByLabel('Purpose').fill(`Synthetic conflict check ${s}`);
    return dialog;
  };

  const first = await schedule('SLA');
  const advocate = first.getByRole('combobox', { name: 'Appearing advocate' });
  await advocate.click();
  await page.getByRole('textbox', { name: 'Search options' }).fill('Aditi');
  await page.getByRole('option', { name: /Aditi/ }).first().click();
  await first.getByRole('button', { name: 'Schedule hearing' }).click();
  await expect(first).toBeHidden();

  const second = await schedule('SLA');
  await second.getByRole('combobox', { name: 'Appearing advocate' }).click();
  await page.getByRole('textbox', { name: 'Search options' }).fill('Aditi');
  await page.getByRole('option', { name: /Aditi/ }).first().click();
  // The live check (or the server's 409 on save) shows the clash and disables saving.
  await expect(second.getByText('Advocate double-booked').first()).toBeVisible();
  await expect(second.getByRole('button', { name: 'Schedule hearing' })).toBeDisabled();

  await second.getByText('Schedule anyway (override is recorded in the audit log)').click();
  await second.getByLabel('Reason for override').fill('Senior counsel will appear in the other matter (synthetic)');
  await second.getByRole('button', { name: 'Schedule hearing' }).click();
  await expect(second).toBeHidden();
  expect(problems.list).toEqual([]);
});
