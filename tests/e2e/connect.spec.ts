import type { Page } from '@playwright/test';
import { addSampleData, expect, heading, newBusiness, test } from './helpers';

const main = (page: Page) => page.getByRole('main');
const card = (page: Page, name: string | RegExp) => page.getByRole('article', { name });

test('marketplace: find a trade, ask, accept, see the commission and turn it into a job on the calendar', async ({ page }) => {
  await newBusiness(page);
  await addSampleData(page);
  await page.goto('/app/marketplace');
  await expect(main(page).getByText('Simulated', { exact: true })).toBeVisible();

  // Choose a trade, search, and look at a business and its service.
  await main(page).getByRole('button', { name: 'Plumbing' }).click();
  await page.getByLabel('Search services and businesses').fill('drain cleaning');
  await main(page).getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: /services?$/ })).toBeVisible();
  await expect(main(page).getByRole('heading', { name: 'EV charger installation' })).toHaveCount(0);
  await page.getByRole('listitem').filter({ hasText: 'Clearwater Drain Co' }).getByRole('link', { name: 'Drain cleaning', exact: true }).click();
  await main(page).getByRole('link', { name: 'Clearwater Drain Co' }).click();
  await heading(page, 'Clearwater Drain Co');
  await expect(main(page).getByText(/verified|licensed|reviews/i)).toHaveCount(0);

  // The owner's own service, asked for by a fictional customer.
  await page.goto('/app/marketplace/listings');
  await main(page).getByRole('link', { name: 'New service' }).click();
  await page.getByLabel('Service name').fill('Shower valve repair');
  await page.getByLabel('Description').fill('One shower valve, repaired and tested.');
  await page.getByLabel(/^Price \(/).fill('200');
  await expect(main(page).getByText('$190.00')).toBeVisible();
  await page.getByRole('button', { name: 'Save draft' }).click();
  const row = page.getByRole('listitem').filter({ hasText: 'Shower valve repair' });
  await expect(row.getByText('Draft', { exact: true })).toBeVisible();
  await row.getByRole('button', { name: 'Activate' }).click();
  await expect(row.getByText('Active', { exact: true })).toBeVisible();
  await row.getByRole('link', { name: 'Shower valve repair', exact: true }).click();

  await page.getByLabel('What needs doing').fill('Call me on 416 555 0199');
  await page.getByLabel('General area').fill('Lakeview');
  await page.getByRole('button', { name: 'Send request' }).click();
  await expect(main(page).getByText(/phone number, email address or link/)).toBeVisible();
  await page.getByLabel('What needs doing').fill('The shower drips all night.');
  const date = await page.getByLabel('Preferred date').getAttribute('min');
  await page.getByLabel('Preferred date').fill(date!);
  await page.getByLabel('Time').fill('15:00');
  await page.getByRole('button', { name: 'Send request' }).click();
  await expect(main(page).getByText('Nothing is booked until then.')).toBeVisible();
  // The same request again is refused.
  await page.getByRole('button', { name: 'Send another' }).click();
  await page.getByLabel('What needs doing').fill('The shower drips all night.');
  await page.getByLabel('General area').fill('Lakeview');
  await page.getByRole('button', { name: 'Send request' }).click();
  await expect(main(page).getByRole('alert')).toBeVisible();

  // It waits in the requests inbox too, and cannot become a job before it is accepted.
  await page.goto('/app/inbox');
  await expect(main(page).getByText('Shower valve repair in Lakeview')).toBeVisible();
  await page.goto('/app/marketplace/requests');
  const request = card(page, 'Shower valve repair for Robin Sample');
  await expect(request.getByRole('link', { name: 'Create job' })).toHaveCount(0);
  await request.getByRole('button', { name: 'Accept' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Accept request' }).click();
  await expect(request.getByText('$10.00')).toBeVisible();
  await expect(request.getByText('$190.00')).toBeVisible();
  await request.getByRole('link', { name: 'Create job' }).click();
  await heading(page, 'New job');
  await page.getByRole('button', { name: /^Create job/ }).click();
  await expect(page).toHaveURL(/\/app\/jobs\/(?!new)[^/?]+/);
  await expect(main(page).getByText(/shower drips all night/i).first()).toBeVisible();
  await page.goto('/app/marketplace/requests');
  await expect(card(page, 'Shower valve repair for Robin Sample').getByRole('link', { name: 'Open job' })).toBeVisible();
  await page.goto('/app/calendar?view=day');
  await expect(main(page).getByText(/Shower valve repair/).first()).toBeVisible();
});

test('profile: editing, previewing, and no private detail allowed in it', async ({ page }) => {
  await newBusiness(page, 'Harbour Test Pipes');
  await page.goto('/app/marketplace/profile');
  await page.getByLabel('Description').fill('Write to owner@example.com');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(main(page).getByText(/phone number, email address or link/)).toBeVisible();
  await page.getByLabel('Description').fill('Careful repairs for older houses.');
  await page.getByRole('button', { name: 'Preview' }).click();
  await expect(main(page).getByText('Careful repairs for older houses.')).toBeVisible();
  await page.getByRole('button', { name: 'Edit' }).click();
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByText('Profile saved')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Description')).toHaveValue('Careful repairs for older houses.');
});

test('network: connect, message, refer work and choose a subcontractor', async ({ page }) => {
  await newBusiness(page);
  await addSampleData(page);
  await page.goto('/app/network');
  const waiting = page.getByRole('listitem').filter({ hasText: 'Bright Harbour Electric' });
  await waiting.getByRole('button', { name: 'Accept' }).click();
  await expect(page.getByRole('heading', { name: 'Your connections (3)' })).toBeVisible();
  await waiting.getByRole('link', { name: 'Message' }).click();
  await page.getByLabel('Message to Bright Harbour Electric').fill('Could you look at a panel next week?');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(main(page).getByText('Could you look at a panel next week?').first()).toBeVisible();

  // An accepted referral becomes a request, then a job.
  await page.goto('/app/network/referrals');
  const referral = card(page, 'Referral from Northwind Heating and Air');
  await referral.getByRole('button', { name: 'Accept' }).click();
  await referral.getByRole('link', { name: 'Create job' }).click();
  await heading(page, 'New job');

  // Work we posted: one business is chosen, the other is not.
  await page.goto('/app/network/opportunities?show=mine');
  const work = card(page, 'Electrician to work beside us');
  await work.getByRole('button', { name: 'Choose' }).first().click();
  await expect(work.getByRole('button', { name: 'Choose' })).toHaveCount(0);

  // The growth page counts what was just done, and nothing it cannot measure.
  await page.goto('/app/growth');
  await expect(main(page).getByText('professional connections')).toBeVisible();
  await expect(main(page).getByText('$190.00').first()).toBeVisible();
  await expect(main(page).getByText(/impressions/i)).toHaveCount(0);
});
