import type { Page } from '@playwright/test';
import { addSampleData, alert, expect, heading, newBusiness, newEmail, provider, test } from './helpers';

const main = (page: Page) => page.getByRole('main');
/** The owner's side of an invitation. Returns the link they would copy. */
async function invite(owner: Page, name: string, email: string, role = 'Employee') {
  await owner.goto('/app/team');
  await owner.getByRole('button', { name: 'Invite employee' }).click();
  const dialog = owner.getByRole('dialog');
  await dialog.getByLabel('Full name').fill(name);
  await dialog.getByLabel('Email').fill(email);
  await dialog.getByLabel('Role').selectOption(role);
  await dialog.getByRole('button', { name: /Create link/ }).click();
  const link = await dialog.getByLabel('Invitation link').inputValue();
  await dialog.getByRole('button', { name: 'Done' }).click();
  return link;
}
/** The invited person's side, in their own browser: open the link, log in, accept. */
async function join(page: Page, link: string, email: string) {
  await page.goto(link);
  await page.getByRole('link', { name: 'Log in to continue' }).click();
  await page.getByRole('link', { name: 'Continue to log in' }).click();
  await provider(page, email);
  await page.getByRole('button', { name: 'Join the team' }).click();
}

test('an invited worker joins through their own login and gets the field app, not the owner’s', async ({ page: owner, browser }) => {
  await newBusiness(owner, 'Maple Pipes');
  const email = newEmail('wes');
  const link = await invite(owner, 'Wes Worker', email);
  expect(link).toMatch(/^https:\/\/tradegrid-staging\.pages\.dev\/invite#[\w-]{43}$/);
  await expect(owner.getByText('1 of 10 seats used, 1 kept for an invitation')).toBeVisible();

  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const worker = await context.newPage();
  const requests: string[] = [];
  worker.on('request', r => requests.push(r.url() + (r.headers().referer ?? '')));
  // Logging in as someone else first: the link is refused, survives logging out, and then works.
  await worker.goto(link);
  await heading(worker, 'You’re invited to join a team');
  expect(worker.url()).toBe('https://tradegrid-staging.pages.dev/invite'); // the token left the address bar
  await worker.getByRole('link', { name: 'Log in to continue' }).click();
  await worker.getByRole('link', { name: 'Continue to log in' }).click();
  await provider(worker, newEmail('stranger'));
  await expect(alert(worker)).toContainText('sent to a different email address');
  await expect(worker.getByText('Maple Pipes')).toHaveCount(0);
  await worker.getByRole('button', { name: 'Log out' }).click();
  await worker.getByRole('link', { name: 'Continue to log in' }).click();
  await provider(worker, email);
  await heading(worker, 'Join Maple Pipes');
  await expect(worker.getByLabel('Your name')).toHaveValue('Wes Worker');
  await worker.getByRole('button', { name: 'Join the team' }).click();
  await expect(worker.getByText('Here’s your work at Maple Pipes.')).toBeVisible();
  expect(requests.filter(r => r.includes(link.split('#')[1]!))).toEqual([]);

  // The owner books them.
  await owner.goto('/app/jobs/new');
  await owner.getByLabel('Job title').fill('Fix the kitchen tap');
  await owner.getByRole('button', { name: 'New customer' }).click();
  await owner.getByLabel('Customer name').fill('Pat Example');
  await owner.getByLabel('Phone').fill('416-555-0100');
  await owner.getByLabel('Description').fill('Shut off the water first');
  await owner.getByLabel('Status').selectOption('Scheduled');
  await owner.getByLabel('Date').fill(await owner.evaluate(() => new Intl.DateTimeFormat('en-CA').format(new Date())));
  await owner.getByLabel('Start time').fill('23:00');
  await owner.getByRole('checkbox', { name: /Wes Worker/ }).check();
  await owner.getByRole('button', { name: 'Create job' }).click();
  await heading(owner, 'Fix the kitchen tap');

  await worker.reload();
  const card = worker.getByRole('article', { name: 'Fix the kitchen tap' });
  await expect(card.getByText('Shut off the water first')).toBeVisible();
  await expect(card.getByRole('link', { name: '416-555-0100' })).toHaveAttribute('href', 'tel:416-555-0100');
  await card.getByRole('button', { name: 'Start job' }).click();
  await expect(card.getByRole('button', { name: 'Complete' })).toBeVisible();
  const photo = card.getByRole('link', { name: 'Photo', exact: true });
  await expect(photo).toHaveAttribute('href', /\/app\/camera\?job=/);
  const [inner, outer] = [(await photo.boundingBox())!, (await card.boundingBox())!];
  expect(inner.x + inner.width).toBeLessThan(outer.x + outer.width); // the buttons stay inside the card on a phone
  for (const text of ['Revenue received', 'Outstanding invoices', 'Credits', 'Team availability']) await expect(worker.getByText(text)).toHaveCount(0);
  const nav = worker.getByRole('navigation', { name: 'Shortcuts' });
  await expect(nav.getByRole('link')).toHaveText(['My day', 'Calendar', 'Camera', 'Jobs']);
  for (const path of ['/team', '/customers', '/invoices', '/expenses']) {
    await worker.goto(`/app${path}`);
    await expect(alert(worker)).toBeVisible();
  }

  // What the worker did shows up for the owner, and deactivating ends the worker's access.
  await owner.goto('/app/team');
  await expect(owner.getByText('Job in progress')).toBeVisible();
  await owner.getByRole('link', { name: 'Wes Worker' }).click();
  await heading(owner, 'Wes Worker');
  await owner.getByRole('button', { name: 'Deactivate' }).click();
  await owner.getByRole('dialog').getByRole('button', { name: 'Deactivate' }).click();
  await expect(owner.getByText('Wes cannot open this business and uses no seat.', { exact: false })).toBeVisible();
  await worker.goto('/app');
  await expect(worker.getByText('Maple Pipes')).toHaveCount(0);
  await worker.goto(link);
  await expect(alert(worker)).toContainText('already used');
  await context.close();
});

test('a manager runs the work without seeing pay, and a cancelled link is refused', async ({ page: owner, browser }) => {
  await newBusiness(owner);
  const email = newEmail('max');
  const link = await invite(owner, 'Max Manager', email, 'Manager');
  const context = await browser.newContext();
  const manager = await context.newPage();
  await join(manager, link, email);
  await expect(manager.getByText('Active jobs')).toBeVisible();
  await expect(manager.getByText('Revenue received')).toHaveCount(0);
  await manager.goto('/app/team');
  await expect(manager.getByRole('link', { name: 'Max Manager' })).toBeVisible();
  await expect(manager.getByRole('button', { name: 'Invite employee' })).toHaveCount(0);
  await manager.getByRole('link', { name: 'Max Manager' }).click();
  await heading(manager, 'Max Manager');
  for (const text of ['Hourly pay', 'Deactivate', email]) await expect(main(manager).getByText(text)).toHaveCount(0);
  await context.close();

  const late = newEmail('late');
  const cancelled = await invite(owner, 'Late Person', late);
  await owner.getByRole('button', { name: 'Cancel invitation for Late Person' }).click();
  await owner.getByRole('dialog').getByRole('button', { name: 'Cancel invitation' }).click();
  await expect(owner.getByText('Pending invitations')).toHaveCount(0);
  const other = await browser.newContext();
  const person = await other.newPage();
  await person.goto(cancelled);
  await person.getByRole('link', { name: 'Log in to continue' }).click();
  await person.getByRole('link', { name: 'Continue to log in' }).click();
  await provider(person, late);
  await expect(alert(person)).toContainText('This invitation was cancelled');
  await other.close();
});

test('the team can be searched and filtered, and pay gives a labour cost only when it is known', async ({ page }) => {
  await newBusiness(page);
  await addSampleData(page);
  await page.goto('/app/team');
  await expect(page.getByText('4 of 10 seats used')).toBeVisible();
  const list = page.getByRole('region', { name: 'Employee directory' });
  await expect(list.getByRole('status')).toHaveText('4 people');
  await list.getByLabel('Search team').fill('apprentice');
  await expect(list.getByRole('status')).toHaveText('1 person');
  await expect(list.getByRole('link', { name: 'Sam Porter' })).toBeVisible();
  await list.getByLabel('Search team').fill('');
  await list.getByLabel('Role').selectOption('Manager');
  await expect(list.getByRole('link')).toHaveText(['Morgan Manager']);
  await list.getByRole('button', { name: 'Inactive' }).click();
  await expect(list.getByText('Nobody is deactivated')).toBeVisible();

  await page.goto('/app/team');
  await page.getByRole('link', { name: 'Alex Fielder' }).click();
  await expect(page.getByText('$32', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Set rate' }).click();
  await page.getByLabel(/Hourly rate/).fill('abc');
  await page.getByRole('button', { name: 'Save rate' }).click();
  await expect(page.getByLabel(/Hourly rate/)).toHaveAccessibleDescription('Enter an amount such as 28.50');
  await page.getByLabel(/Hourly rate/).fill('34.50');
  await page.getByRole('button', { name: 'Save rate' }).click();
  await expect(main(page).locator('strong', { hasText: '$34.50' })).toBeVisible();

  // Finished before the new rate started: 3.5 hours by one person, then 9 hours shared by two people with different pay.
  const ws = await page.evaluate(() => fetch('/api/v1/auth/session').then(r => r.json()).then(x => x.workspaces[0].id as string));
  await page.goto(`/app/jobs/sample-${ws}-job-6?tab=costs`);
  await expect(page.getByText('$112', { exact: true })).toBeVisible();
  await page.goto(`/app/jobs/sample-${ws}-job-7?tab=costs`);
  await expect(page.getByText('$216 to $288', { exact: true })).toBeVisible();
  await page.goto(`/app/jobs/sample-${ws}-job-1?tab=costs`);
  await expect(page.getByText(/Someone assigned has no hourly pay/)).toBeVisible();
});
