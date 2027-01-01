import type { Page } from '@playwright/test';
import { addSampleData, expect, heading, invite, join, newBusiness, newEmail, test } from './helpers';

// The full browser, still without a window: the lighter one cannot ask for the camera.
test.use({ channel: 'chromium' });

const main = (page: Page) => page.getByRole('main');
const metric = (page: Page, label: string) => main(page).locator('dl > div').filter({ has: page.locator('dt', { hasText: new RegExp(`^${label}$`) }) }).locator('dd').first();
const dollars = async (page: Page, label: string) => Number((await metric(page, label).innerText()).replace(/[$,]/g, ''));
/** Tomorrow in the business's own time, so the visit is always still ahead, also just before midnight. */
const tomorrow = (page: Page) => page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 1); return new Intl.DateTimeFormat('en-CA').format(d); });
const saved = async (page: Page, title: string) => { await page.getByRole('button', { name: /^Create job/ }).click(); await heading(page, title); };
/** The job must be on the calendar on its day, and open from there. */
async function onCalendar(page: Page, title: string, date: string) {
  await page.goto(`/app/calendar?view=day&date=${date}`);
  await main(page).getByRole('link', { name: new RegExp(title) }).first().click();
  await heading(page, title);
}

test('a working day: customer, job, worker, photo, invoice, payment, and the dashboard follows', async ({ page: owner, browser }) => {
  test.setTimeout(150_000);
  await newBusiness(owner, 'Summit Plumbing');
  await addSampleData(owner);
  const email = newEmail('wes');
  const link = await invite(owner, 'Wes Worker', email);
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['camera'] });
  const worker = await phone.newPage();
  await join(worker, link, email);
  await expect(worker.getByText('Here’s your work at Summit Plumbing.')).toBeVisible();

  await owner.goto('/app');
  await expect(metric(owner, 'Revenue received')).toBeVisible();
  const before = { revenue: await dollars(owner, 'Revenue received'), owed: await dollars(owner, 'Outstanding invoices'), done: await dollars(owner, 'Completed jobs') };

  // The owner: a new customer, then a job for them, given to the worker.
  await owner.goto('/app/customers/new');
  await owner.getByLabel('Customer name').fill('Pat Example');
  await owner.getByLabel('Phone').fill('416-555-0100');
  await owner.getByRole('button', { name: 'Add customer' }).click();
  await heading(owner, 'Pat Example');
  await main(owner).getByRole('link', { name: 'New job' }).first().click();
  await heading(owner, 'New job');
  const date = await tomorrow(owner);
  await owner.getByLabel('Job title').fill('Replace the laundry tap');
  await owner.getByLabel('Status').selectOption('Scheduled');
  await owner.getByLabel('Date').fill(date);
  await owner.getByLabel('Start time').fill('10:00');
  await owner.getByLabel(/^Actual/).fill('2');
  await owner.getByRole('checkbox', { name: /Wes Worker/ }).check();
  await saved(owner, 'Replace the laundry tap');
  await expect(main(owner).getByText('Pat Example').first()).toBeVisible();
  const job = new URL(owner.url()).pathname;
  await onCalendar(owner, 'Replace the laundry tap', date);

  // The worker, on a phone: open the job, photograph it, finish it. No money is shown.
  await worker.goto('/app/jobs');
  await main(worker).getByRole('link', { name: /Replace the laundry tap/ }).first().click();
  await heading(worker, 'Replace the laundry tap');
  await expect(main(worker).getByText(/\$\s?\d/)).toHaveCount(0);
  await expect(worker.getByRole('link', { name: 'Create invoice' })).toHaveCount(0);
  await worker.getByRole('tab', { name: 'Photos' }).click();
  await worker.getByRole('link', { name: 'Take photos' }).click();
  await worker.getByRole('button', { name: 'Take photo' }).click();
  await worker.getByRole('button', { name: 'After', exact: true }).click();
  await worker.getByLabel('Description').fill('New laundry tap in place');
  await worker.getByRole('button', { name: 'Save photo' }).click();
  await expect.poll(() => worker.evaluate(async id => { const s = await (await fetch('/api/v1/auth/session')).json(); return (await (await fetch(`/api/v1/workspaces/${s.workspaces[0].id}/photos?job=${id}`)).json()).items.length; }, job.split('/').at(-1)!)).toBe(1);
  await worker.goto(`${job}?tab=photos`);
  await expect(main(worker).getByRole('button', { name: /New laundry tap in place/ })).toBeVisible();
  await worker.getByLabel('Job status').selectOption('In progress');
  await expect(worker.getByText('Marked in progress')).toBeVisible();
  await worker.getByLabel('Job status').selectOption('Completed');
  await expect(worker.getByText('Marked completed')).toBeVisible();
  await phone.close();

  // The owner: the photo and the finished job are there. Bill it and record the payment.
  await owner.goto(`${job}?tab=photos`);
  await expect(main(owner).getByRole('button', { name: /New laundry tap in place/ })).toBeVisible();
  await expect(owner.getByLabel('Job status')).toHaveValue('completed');
  await owner.getByRole('link', { name: 'Create invoice' }).click();
  await owner.getByLabel('Rate per hour').fill('90');
  await owner.getByRole('button', { name: 'Save draft' }).click();
  await owner.getByRole('button', { name: 'Mark as sent' }).click();
  await owner.getByRole('dialog').getByRole('button', { name: 'Mark as sent' }).click();
  await expect(owner.getByRole('button', { name: 'Record payment' })).toBeVisible();
  const total = Number((await owner.getByLabel('Invoice totals', { exact: true }).locator('div').filter({ hasText: /^Total/ }).locator('dd').first().innerText()).replace(/[^\d.]/g, ''));
  expect(total).toBeGreaterThanOrEqual(180);
  const invoice = owner.url();
  await owner.goto('/app');
  await expect.poll(() => dollars(owner, 'Outstanding invoices')).toBeCloseTo(before.owed + total, 2);
  await owner.goto(invoice);
  await owner.getByRole('button', { name: 'Record payment' }).click();
  await owner.getByRole('dialog').getByLabel(/^Amount/).fill(String(total));
  await owner.getByRole('dialog').getByRole('button', { name: 'Record payment' }).click();
  await expect(main(owner).getByText('Paid', { exact: true }).first()).toBeVisible();

  await owner.goto('/app');
  await expect.poll(() => dollars(owner, 'Revenue received')).toBeCloseTo(before.revenue + total, 2);
  expect(await dollars(owner, 'Outstanding invoices')).toBeCloseTo(before.owed, 2);
  expect(await dollars(owner, 'Completed jobs')).toBe(before.done + 1);

  // Letting the examples go leaves the real work alone.
  await owner.goto('/app/settings?section=sample');
  await owner.getByRole('button', { name: 'Remove sample data' }).click();
  await owner.getByRole('dialog').getByRole('button', { name: /Remove/ }).click();
  await expect(owner.getByText('No sample data in this business')).toBeVisible();
  await owner.goto('/app');
  await expect.poll(() => dollars(owner, 'Revenue received')).toBeCloseTo(total, 2);
  await onCalendar(owner, 'Replace the laundry tap', date);
});

test('a simulated call, a marketplace request and a referral each wait in the Inbox and end on the calendar', async ({ page }) => {
  test.setTimeout(150_000);
  await newBusiness(page, 'Summit Plumbing');
  await addSampleData(page);
  const date = await tomorrow(page);
  const waiting = (name: string) => main(page).getByRole('article', { name: `Request from ${name}` });
  async function becomesJob(title: string, time: string) {
    await heading(page, 'New job');
    await page.getByLabel('Job title').fill(title);
    await page.getByLabel('Status').selectOption('Scheduled');
    await page.getByLabel('Date').fill(date);
    await page.getByLabel('Start time').fill(time);
    await saved(page, title);
    await onCalendar(page, title, date);
  }

  // The call.
  await page.goto('/app/receptionist');
  await page.getByRole('button', { name: 'Start simulated call' }).click();
  await page.getByRole('button', { name: 'Skip to the end' }).click();
  await expect(page.getByText('Call ended')).toBeVisible();
  await page.goto('/app/inbox');
  await expect(waiting('Jordan Pell').getByText(/^Simulated call/)).toBeVisible();
  await waiting('Jordan Pell').getByRole('link', { name: 'Review and create job' }).click();
  await becomesJob('Burst pipe from the call', '08:00');
  await page.goto('/app/inbox');
  await expect(waiting('Jordan Pell')).toHaveCount(0);

  // The marketplace request comes with the sample data. It must be accepted before it can be a job.
  await main(page).getByRole('link', { name: 'Answer in the Marketplace' }).first().click();
  await page.getByRole('button', { name: 'Accept' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Accept request' }).click();
  await main(page).getByRole('link', { name: 'Create job' }).first().click();
  await becomesJob('Work from the marketplace', '11:00');

  // The referral: accepted by the owner, then a job.
  await page.goto('/app/network/referrals');
  const referral = main(page).getByRole('article', { name: 'Referral from Northwind Heating and Air' });
  await referral.getByRole('button', { name: 'Accept' }).click();
  await expect(referral.getByRole('link', { name: 'Create job' })).toBeVisible();
  await page.goto('/app/inbox');
  await main(page).getByRole('article').filter({ hasText: 'Referral,' }).getByRole('link', { name: 'Review and create job' }).click();
  await becomesJob('Work from a referral', '14:00');
});
