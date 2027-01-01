import type { Page } from '@playwright/test';
import { addSampleData, alert, expect, heading, logIn, newBusiness, newEmail, onboard, test } from './helpers';

const metric = (page: Page, label: string) => page.locator('dl > div').filter({ has: page.locator('dt', { hasText: new RegExp(`^${label}$`) }) }).locator('dd').first();
const main = (page: Page) => page.getByRole('main');

test('the dashboard starts at zero, shows sample data as sample data, and lets it go again', async ({ page }) => {
  await newBusiness(page);
  await expect(page.getByText('Here’s how your plumbing business is doing.')).toBeVisible();
  for (const [label, value] of [['Revenue received', '$0'], ['Outstanding invoices', '$0'], ['Recorded expenses', '$0'], ['Active jobs', '0'], ['New customer requests', '0'], ['Available team members', '1']] as const) await expect(metric(page, label)).toHaveText(value);
  await expect(page.getByText('Nothing booked today')).toBeVisible();

  await addSampleData(page);
  await page.goto('/app');
  await expect(page.getByText('Sample data is on.')).toBeVisible();
  await expect(metric(page, 'Revenue received')).toHaveText('$3,345');
  await expect(metric(page, 'Outstanding invoices')).toHaveText('$945');
  await expect(metric(page, 'Completed jobs')).toHaveText('5');
  await expect(main(page).getByText('Bob’s House — Kitchen faucet replacement').first()).toBeVisible();
  await page.getByRole('button', { name: 'Last 7 days' }).click();
  await expect(metric(page, 'Revenue received')).toHaveText('$400');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Last 7 days' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByText('Show as a table').click();
  await expect(page.getByRole('cell', { name: '$400' })).toBeVisible();

  await page.goto('/app/settings?section=sample');
  await page.getByRole('button', { name: 'Remove sample data' }).click();
  await page.getByRole('button', { name: 'Remove it' }).click();
  await expect(page.getByText('No sample data in this business')).toBeVisible();
  await page.goto('/app');
  await expect(metric(page, 'Revenue received')).toHaveText('$0');
});

test('a job goes from a new customer to the calendar, through the work, and into the archive', async ({ page }) => {
  await newBusiness(page);
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('link', { name: 'New job' }).last().click();
  await page.getByRole('button', { name: 'Create job' }).click();
  await expect(alert(page)).toContainText('Enter a job title');
  await page.getByLabel('Job title').fill('Fix the kitchen tap');
  await page.getByRole('button', { name: 'New customer' }).click();
  await page.getByLabel('Customer name').fill('Pat Example');
  await page.getByLabel('Street address').fill('1 Test Street');
  const today = await page.evaluate(() => new Intl.DateTimeFormat('en-CA').format(new Date()));
  await page.getByLabel('Date', { exact: false }).first().fill(today);
  await page.getByLabel('Start time').fill('09:00');
  await page.getByRole('checkbox').first().check();
  await page.getByRole('button', { name: 'Create job' }).dblclick();
  await heading(page, 'Fix the kitchen tap');
  await expect(page.getByText('JOB-0001').first()).toBeVisible();
  await expect(main(page).getByText('9:00 a.m.').first()).toBeVisible();

  await page.getByRole('link', { name: 'Edit', exact: true }).click();
  await page.getByLabel('Start time').fill('14:30');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(main(page).getByText('2:30 p.m.').first()).toBeVisible();
  await page.goto('/app/calendar');
  await main(page).getByRole('link', { name: /2:30 p\.m\.\s*Fix the kitchen tap/ }).click();
  await heading(page, 'Fix the kitchen tap');

  await page.getByLabel('Job status').selectOption('In progress');
  await expect(page.getByText('Marked in progress')).toBeVisible();
  await page.getByRole('tab', { name: 'Materials' }).click();
  await page.getByRole('button', { name: 'Add material' }).click();
  await page.getByLabel('Material', { exact: true }).fill('Cartridge');
  await page.getByLabel('Quantity').fill('2');
  await page.getByLabel('Unit cost').fill('12.50');
  await page.getByRole('dialog').getByRole('button', { name: 'Add material' }).click();
  await expect(page.getByRole('cell', { name: '$25' }).first()).toBeVisible();
  await page.getByRole('tab', { name: 'Notes' }).click();
  await page.getByLabel('Add a note').fill('Use the side door');
  await page.getByRole('button', { name: 'Add note' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Use the side door' })).toBeVisible();
  await page.getByRole('tab', { name: 'Photos' }).click();
  await expect(page.getByText('No photos yet')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Take photos' })).toBeVisible();
  await page.getByRole('tab', { name: 'Activity' }).click();
  await expect(page.getByText('marked this job as In progress')).toBeVisible();

  await page.getByRole('button', { name: 'Archive' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Archive' }).click();
  await page.getByRole('button', { name: 'Archive job' }).click();
  await expect(page.getByText('This job is archived.')).toBeVisible();
  await page.goto('/app/jobs');
  await expect(page.getByText('No open jobs')).toBeVisible();
  await page.getByLabel('Status').selectOption('Archived');
  await expect(main(page).getByRole('link', { name: 'Fix the kitchen tap' }).first()).toBeVisible();
});

test('customers can be added, corrected and found from anywhere', async ({ page }) => {
  await newBusiness(page);
  await page.goto('/app/customers/new');
  await page.getByLabel('Customer name').fill('Robin Example');
  await page.getByLabel('Email').fill('not-an-email');
  await page.getByRole('button', { name: 'Add customer' }).click();
  await expect(page.getByLabel('Email')).toHaveAccessibleDescription('Enter a valid email address');
  await page.getByLabel('Email').fill('robin@example.com');
  await page.getByRole('button', { name: 'Add customer' }).click();
  await heading(page, 'Robin Example');
  await page.getByRole('link', { name: 'Edit', exact: true }).click();
  await page.getByLabel('Company').fill('Robin Homes');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(main(page).getByText('Robin Homes')).toBeVisible();
  await page.goto('/app');
  await page.getByRole('searchbox', { name: 'Search jobs and customers' }).fill('robin homes');
  await page.getByRole('search').getByRole('link', { name: /Robin Example/ }).click();
  await heading(page, 'Robin Example');
  await page.getByRole('link', { name: 'New job' }).first().click();
  await expect(page.getByRole('combobox', { name: 'Customer' })).toHaveValue(/.+/);
});

test('settings and AI features save, and credits separate planned from used', async ({ page }) => {
  await newBusiness(page);
  await page.goto('/app/settings');
  await page.getByLabel('Business name').fill('Renamed Pipes');
  await page.getByLabel('Team size').fill('11');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByLabel('Team size')).toHaveAccessibleDescription(/supports up to 10 users/);
  await page.getByLabel('Team size').fill('9');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Settings saved')).toBeVisible();
  await page.goto('/app');
  await heading(page, 'Renamed Pipes');
  await page.goto('/app/credits');
  await expect(metric(page, 'Credits this period')).toHaveText('1,480');
  await expect(metric(page, 'Available')).toHaveText('1,480');
  await expect(metric(page, 'Used')).toHaveText('0');
  const vision = page.getByRole('switch', { name: 'Live Vision' });
  const before = await vision.getAttribute('aria-checked');
  await vision.click();
  await expect(vision).toHaveAttribute('aria-checked', before === 'true' ? 'false' : 'true');
  await page.reload();
  await expect(vision).toHaveAttribute('aria-checked', before === 'true' ? 'false' : 'true');
  await expect(metric(page, 'Available')).toHaveText('1,480');
});

test('prices in two currencies are never added together, and a search waits for the typing to stop', async ({ page }) => {
  await newBusiness(page);
  await page.goto('/app/jobs/new');
  await page.getByLabel('Job title').fill('Two currencies');
  await page.getByRole('button', { name: 'New customer' }).click();
  await page.getByLabel('Customer name').fill('Pat Example');
  await page.getByRole('button', { name: 'Create job' }).click();
  await heading(page, 'Two currencies');
  const job = page.url();
  const addMaterial = async (name: string, currency: string, cost: string) => {
    await page.goto(`${job}?tab=materials`);
    await page.getByRole('button', { name: 'Add material' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Material').fill(name);
    await dialog.getByLabel(`Unit cost (${currency})`).fill(cost);
    await dialog.getByRole('button', { name: 'Add material' }).click();
    await expect(main(page).getByRole('cell', { name, exact: true })).toBeVisible();
  };
  await addMaterial('Pipe', 'CAD', '50');
  await expect(page.getByRole('row', { name: 'Total materials' })).toHaveText('Total materials$50');
  await page.goto('/app/settings');
  await page.getByLabel('Currency').selectOption('USD');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Settings saved')).toBeVisible();
  await addMaterial('Valve', 'USD', '30');
  await expect(page.getByRole('row', { name: 'Total materials' })).toContainText('$50 CAD + $30 USD');
  await page.getByRole('button', { name: 'Edit Pipe' }).click();
  await expect(page.getByLabel('Unit cost (CAD)')).toHaveValue('50.00');
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'Costs' }).click();
  await expect(page.getByRole('row', { name: 'Total $50 CAD + $30 USD', exact: true })).toBeVisible();
  await page.goto('/app/expenses');
  await expect(page.getByRole('cell', { name: '$50 CAD' })).toBeVisible();

  await page.goto('/app/jobs/new');
  await expect(page.getByRole('option', { name: 'Pat Example' })).toBeAttached();
  const asked: string[] = [];
  page.on('request', r => { if (r.url().includes('/customers?q=')) asked.push(new URL(r.url()).searchParams.get('q')!); });
  await page.getByLabel('Find a customer').pressSequentially('nobody', { delay: 30 });
  await expect(page.getByText('Nobody matches.')).toBeVisible();
  expect(asked).toEqual(['nobody']);
});

test('the sidebar remembers how it was left, and simulated pages say what they are', async ({ page }) => {
  await newBusiness(page);
  await page.getByRole('button', { name: 'Connect' }).click();
  await expect(page.getByRole('link', { name: 'Marketplace' })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Connect' })).toHaveAttribute('aria-expanded', 'false');
  await page.getByRole('button', { name: 'Collapse sidebar' }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Jobs' })).toBeVisible();
  for (const [path, title] of [['marketplace', 'Marketplace'], ['network', 'Network'], ['growth', 'Growth']] as const) {
    await page.goto(`/app/${path}`);
    await heading(page, title);
    await expect(main(page).getByText('Simulated', { exact: true })).toBeVisible();
  }
});

test('an employee is not offered the owner’s pages', async ({ page }) => {
  await newBusiness(page);
  // The API's own refusals are covered by its tests. This is about what the page offers.
const session = await page.evaluate(() => fetch('/api/v1/auth/session').then(r => r.json()));
  session.workspaces[0].role = 'employee';
  await page.route('**/api/v1/auth/session', route => route.fulfill({ json: session }));
  await page.goto('/app');
  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  await expect(nav.getByRole('link', { name: 'Jobs' })).toBeVisible();
  for (const name of ['Customers', 'Team', 'Invoices', 'Expenses', 'Inbox', 'AI Intelligence', 'AI Receptionist', 'Live Vision', 'Marketplace', 'Network', 'Growth']) await expect(nav.getByRole('link', { name })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'New job' })).toHaveCount(0);
});

test('a session that ends while working leads back to login', async ({ page, context }) => {
  await newBusiness(page);
  await page.waitForLoadState('networkidle');
  await context.clearCookies({ name: '__Host-tg_session' });
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Jobs' }).click();
  await expect(alert(page)).toContainText('You are not logged in');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 740 } });
  test('every page fits at every width, and the menu, new job and camera are in reach', async ({ page }) => {
    test.setTimeout(180_000);
    await newBusiness(page);
    await addSampleData(page);
    for (const path of ['', '/jobs', '/jobs/new', '/customers', '/customers/new', '/calendar', '/calendar?view=month', '/calendar?view=day', '/calendar?view=upcoming', '/calendar?view=sites', '/team', '/my-day', '/invoices', '/expenses', '/photos', '/photos?view=list', '/camera', '/walkthrough', '/inbox', '/marketplace', '/marketplace?trade=plumbing', '/marketplace/businesses', '/marketplace/requests', '/marketplace/listings', '/marketplace/listings/new', '/marketplace/profile', '/network', '/network/businesses', '/network/opportunities', '/network/referrals', '/network/messages', '/growth', '/intelligence', '/receptionist', '/receptionist?tab=settings', '/receptionist?tab=queue', '/vision', '/credits', '/settings', '/settings?section=subscription', '/help']) {
      await page.goto(`/app${path}`);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForLoadState('networkidle');
      for (const width of [360, 390, 430, 768, 1024, 1440, 1920, 375]) {
        await page.setViewportSize({ width, height: 740 });
        // The new size can reach the page a moment after the call returns.
        await expect.poll(() => page.evaluate(() => [innerWidth, document.documentElement.scrollWidth]), { message: `${path} at ${width}` }).toEqual([width, width]);
      }
    }
    await page.goto('/app/jobs');
    await page.getByRole('link', { name: /Drain inspection|Water heater inspection/ }).first().click();
    await page.waitForLoadState('networkidle');
    expect(await page.evaluate(() => document.documentElement.scrollWidth), 'job').toBeLessThanOrEqual(375);
    await page.goto('/app/jobs?q=faucet');
    await page.getByRole('link', { name: /Kitchen faucet replacement/ }).first().click();
    await page.getByRole('tab', { name: 'Materials' }).click();
    await expect(page.getByRole('button', { name: 'Remove Main part' })).toBeInViewport({ ratio: 1 });
    await expect(page.getByText('2 × $14.50')).toBeVisible();
    const shortcuts = page.getByRole('navigation', { name: 'Shortcuts' });
    await shortcuts.getByRole('link', { name: 'Camera' }).click();
    await expect(page.getByRole('button', { name: 'Choose a job' })).toBeVisible();
    await page.getByRole('link', { name: 'Close camera' }).click();
    await heading(page, 'Company Photos');
    await shortcuts.getByRole('link', { name: 'New job' }).click();
    await heading(page, 'New job');
    await page.getByRole('button', { name: 'Open menu' }).click();
    await page.getByRole('dialog').getByRole('link', { name: 'Help and Support' }).click();
    await heading(page, 'Help and Support');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});
