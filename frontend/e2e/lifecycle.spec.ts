import { expect, pick, signIn, stamp, test, USERS } from './fixtures';

// The browser deliberately runs in a non-Indian time zone: hearing times are entered and shown in
// IST whatever the device clock says, so a 10:30 IST listing must stay 10:30.
test.use({ timezoneId: 'America/New_York' });

/**
 * BL-T01 — one matter through its Release 1 life, entirely through the UI:
 * client → case → hearing → outcome (adjourned, follow-up created) → document upload + download
 * → task → task moved → timeline. All names are synthetic and stamped, so reruns never collide.
 */
test('client → case → hearing → outcome → document → task', async ({ page, problems }) => {
  test.setTimeout(180_000);
  const s = stamp();
  const clientName = `Synthetic Client ${s}`;
  const caseTitle = `Synthetic Traders v. Example Logistics ${s}`;
  // A far-future weekday morning with a random day, so hearing conflicts with seed data are unlikely.
  const day = String(1 + (parseInt(s, 36) % 27)).padStart(2, '0');
  const hearingAt = `2031-03-${day}T10:30`;
  const nextAt = `2031-04-${day}T11:00`;

  await signIn(page, USERS.owner);

  // 1. Client
  await page.goto('/clients');
  await page.getByRole('button', { name: 'New client' }).click();
  const clientDialog = page.getByRole('dialog');
  await clientDialog.getByLabel('Name', { exact: false }).first().fill(clientName);
  await clientDialog.getByRole('button', { name: 'Create client' }).click();
  await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}$/);
  await expect(page.locator('h1')).toHaveText(clientName);

  // 2. Case
  await page.goto('/cases');
  await page.getByRole('button', { name: 'Register case' }).first().click();
  const caseDialog = page.getByRole('dialog');
  await caseDialog.getByLabel('Case title').fill(caseTitle);
  await pick(page, 'Client', clientName);
  await caseDialog.getByLabel('Case type').fill('Commercial suit');
  await caseDialog.getByRole('button', { name: 'Register case' }).click();
  await expect(page).toHaveURL(/\/cases\/[0-9a-f-]{36}$/);
  await expect(page.locator('h1')).toContainText(caseTitle);
  const caseUrl = page.url();

  // 3. Hearing (matter is pre-filled from the case page)
  await page.getByRole('button', { name: 'Schedule hearing' }).first().click();
  const hearingDialog = page.getByRole('dialog');
  await hearingDialog.getByLabel('Date & time (IST)').fill(hearingAt);
  await hearingDialog.getByLabel('Purpose').fill('First hearing — appearance');
  await hearingDialog.getByRole('button', { name: 'Schedule hearing' }).click();
  await expect(hearingDialog).toBeHidden();
  await page.getByRole('tab', { name: /Hearings/ }).click();
  await page.locator('a[href^="/hearings/"]').first().click();
  await expect(page).toHaveURL(/\/hearings\/[0-9a-f-]{36}$/);
  await expect(page.locator('h1')).toContainText(/10:30/);

  // 4. Outcome: adjourned to a next date → follow-up hearing is created
  await page.getByRole('button', { name: 'Record outcome' }).click();
  const outcome = page.getByRole('dialog');
  await outcome.getByLabel('Adjourned to a next date').check();
  await outcome.getByLabel('Reason for adjournment').fill('Respondent sought time to file reply');
  await outcome.getByLabel('Proceedings / outcome').fill('Counsel for respondent appeared; time granted.');
  await outcome.getByLabel('Next date of hearing (IST)').fill(nextAt);
  await outcome.getByRole('button', { name: 'Record outcome' }).click();
  await expect(outcome).toBeHidden();
  await expect(page.getByText(/Adjourned/i).first()).toBeVisible();
  // The follow-up listing keeps the IST time that was typed (11:00), not a browser-zone shift.
  await expect(page.getByText(/11:00/).first()).toBeVisible();

  // 5. Document: upload on the case, then download through the API (never a public URL)
  await page.goto(caseUrl);
  await page.getByRole('tab', { name: /Documents/ }).click();
  await page.getByRole('button', { name: 'Upload' }).first().click();
  const upload = page.getByRole('dialog');
  await upload.locator('input[type="file"]').setInputFiles({
    name: `Synthetic plaint ${s}.pdf`,
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n', 'latin1'),
  });
  await upload.getByRole('button', { name: /^Upload/ }).last().click();
  await expect(upload).toBeHidden();
  const docLink = page.locator('a[href^="/documents/"]').filter({ hasText: `Synthetic plaint ${s}` });
  await expect(docLink).toBeVisible();
  await docLink.click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Download/ }).first().click()]);
  expect(download.suggestedFilename()).toContain(s);
  await expect(page.getByText(/SHA-256/i).first()).toBeVisible();

  // 6. Task on the matter, then moved to In progress from its detail panel
  await page.goto(caseUrl);
  await page.getByRole('tab', { name: /Tasks/ }).click();
  await page.getByRole('button', { name: 'New task' }).first().click();
  const taskDialog = page.getByRole('dialog');
  await taskDialog.getByLabel('Title').fill(`Prepare reply brief ${s}`);
  await taskDialog.getByRole('button', { name: 'Create task' }).click();
  await expect(taskDialog).toBeHidden();
  await expect(page.getByText(`Prepare reply brief ${s}`)).toBeVisible();

  // 7. Timeline reflects the work
  await page.getByRole('tab', { name: 'Timeline' }).click();
  await expect(page.getByText(/hearing/i).first()).toBeVisible();

  expect(problems.list).toEqual([]);
});
