import { alert, expect, heading, logIn, newEmail, next, onboard, test } from './helpers';

const ALL = ['AI Receptionist', 'Live Vision'];
// Live Vision has no share in the approved split for the last three, so it is offered but not suggested.
for (const [trade, suggested, minutes] of [['Plumbing', 5, 50], ['Electrical', 5, 40], ['HVAC', 5, 60], ['Roofing', 4, 20], ['Construction', 4, 20], ['Landscaping', 4, 40]] as const) {
  test(`${trade}: suggestions, plan and dashboard follow the trade, and survive a new login`, async ({ page }) => {
    const email = newEmail();
    await logIn(page, email);
    await page.getByText(trade, { exact: true }).click();
    await next(page);
    await page.getByLabel('Business name').fill(`Sample ${trade}`);
    await next(page);
    await next(page);
    await expect(page.getByText(`Suggested for ${trade}`)).toHaveCount(suggested);
    for (const feature of ALL) await page.getByRole('checkbox', { name: feature }).check();
    await next(page);
    await expect(page.getByText('We suggest Essential')).toBeVisible();
    await next(page);
    await page.getByRole('button', { name: 'Create workspace' }).click();
    await heading(page, `Sample ${trade}`);
    await expect(page.getByText(`${minutes} minutes`)).toBeVisible();
    await expect(page.getByText(`default split for ${trade} on Essential`)).toBeVisible();
    await page.getByRole('button', { name: 'Log out' }).click();
    await expect(page.getByRole('link', { name: 'Continue to log in' })).toBeVisible();
    await logIn(page, email);
    await heading(page, `Sample ${trade}`);
  });
}

test('required fields, Back, and a refresh in the middle keep what was typed', async ({ page }) => {
  await logIn(page, newEmail());
  await next(page);
  await heading(page, 'What’s your trade?'); // nothing chosen, so it does not move on
  await page.getByText('Roofing', { exact: true }).click();
  await next(page);
  await page.getByLabel('Business name').fill('   ');
  await next(page);
  await heading(page, 'Tell us about your business');
  await page.getByLabel('Business name').fill('Sample Roofs');
  await next(page);
  await page.getByLabel('People who need access').fill('0');
  await next(page);
  await heading(page, 'How big is the operation?');
  await page.getByLabel('People who need access').fill('12');
  await page.reload();
  await expect(page.getByLabel('People who need access')).toHaveValue('12');
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByLabel('Business name')).toHaveValue('Sample Roofs');
  await next(page);
  await next(page);
  await next(page);
  // Twelve people rule out every plan below Business.
  await expect(page.getByText('We suggest Business')).toBeVisible();
  for (const plan of ['Free', 'Starter', 'Essential']) await expect(page.getByRole('radio', { name: plan })).toBeDisabled();
});

test('a draft from an older version starts over instead of crashing', async ({ page }) => {
  await logIn(page, newEmail());
  await heading(page, 'What’s your trade?');
  await page.evaluate(() => { for (const key of Object.keys(sessionStorage)) sessionStorage.setItem(key, '{"step":99}'); });
  await page.reload();
  await heading(page, 'What’s your trade?');
});

test('a failed save can be retried, and a double click makes one business', async ({ page }) => {
  await logIn(page, newEmail());
  await onboard(page, { trade: 'HVAC', name: 'Sample Air', plan: 'Free' });
  await page.route('**/api/v1/workspaces', route => route.fulfill({ status: 500, json: { error: 'Internal server error' } }), { times: 1 });
  const create = page.getByRole('button', { name: 'Create workspace' });
  await create.click();
  await expect(alert(page)).toContainText('Internal server error');
  await create.dblclick();
  await heading(page, 'Sample Air');
  await expect(page.getByText('Your 30 credits are shared across all your AI features.')).toBeVisible();
});

test('a session that ends mid-way leads back to login and keeps the draft', async ({ page, context }) => {
  const email = newEmail();
  await logIn(page, email);
  await onboard(page, { trade: 'Electrical', name: 'Sample Sparks' });
  await context.clearCookies({ name: '__Host-tg_session' });
  await page.getByRole('button', { name: 'Create workspace' }).click();
  await expect(alert(page)).toContainText('You are not logged in');
  await page.getByRole('link', { name: 'Continue to log in' }).click(); // the provider remembers them
  await heading(page, 'Ready to create your workspace');
  await page.getByRole('button', { name: 'Create workspace' }).click();
  await heading(page, 'Sample Sparks');
  await page.waitForLoadState('networkidle'); // or a request still on its way leads to login before the clicks below
  await context.clearCookies({ name: '__Host-tg_session' });
  await page.getByRole('link', { name: 'Help and Support' }).click();
  await page.getByRole('link', { name: 'Dashboard', exact: true }).click();
  await expect(alert(page)).toContainText('You are not logged in');
});
