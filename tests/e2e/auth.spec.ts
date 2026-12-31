import { alert, DEPLOYMENT, expect, heading, logIn, newEmail, onboard, provider, test } from './helpers';

test('first visit to returning owner: login, onboarding, refresh, logout, login again', async ({ page, context }) => {
  const email = newEmail();
  await logIn(page, email);
  await heading(page, 'What’s your trade?');
  await onboard(page, { trade: 'Plumbing', name: 'Sample Pipes' });
  await page.getByRole('button', { name: 'Create workspace' }).click();
  await heading(page, 'Sample Pipes');
  await page.reload();
  await heading(page, 'Sample Pipes');

  const session = (await context.cookies()).find(c => c.name === '__Host-tg_session')!;
  expect(session).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax', path: '/', domain: 'tradegrid-staging.pages.dev' });
  expect((await context.cookies()).filter(c => c.name.includes('tg_oidc'))).toEqual([]);

  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('link', { name: 'Continue to log in' })).toBeVisible();
  // The old cookie is dead even if someone kept a copy.
  await context.addCookies([session]);
  await page.goto('/app');
  await expect(alert(page)).toContainText('You are not logged in');

  await logIn(page, email); // logout also ended the provider's session, so it asks again
  await heading(page, 'Sample Pipes');
  await page.goto('/onboarding');
  await heading(page, 'Sample Pipes');
});

test('signing in from a deployment address moves to the main address first', async ({ page }) => {
  await page.goto(`${DEPLOYMENT}/login`);
  expect(page.url()).toBe('https://tradegrid-staging.pages.dev/login');
  await page.getByRole('link', { name: 'Continue to log in' }).click();
  await provider(page, newEmail());
  await heading(page, 'What’s your trade?');
});

test.describe('without the site password', () => {
  test.use({ httpCredentials: undefined });
  test('nothing is reachable, and the message says which password is wanted', async ({ page }) => {
    for (const path of ['/', '/login', '/api/v1/health', '/api/v1/auth/callback']) expect((await page.goto(path))!.status(), path).toBe(401);
    await page.setExtraHTTPHeaders({ Authorization: `Basic ${btoa('tradegrid:wrong')}` });
    expect((await page.goto('/login'))!.status()).toBe(401);
    await expect(page.getByText('not your TradeGrid or Auth0 login')).toBeVisible();
  });
});

test('the button shows progress and a second click does not start a second login', async ({ page }) => {
  let starts = 0;
  await page.route('**/api/v1/auth/login*', async route => { starts++; await new Promise(r => setTimeout(r, 1000)); await route.continue(); });
  await page.goto('/login');
  await expect(page.getByRole('link', { name: 'Continue to log in' })).toBeVisible();
  // Inside the page, because Playwright itself waits for the navigation the click starts.
  const label = await page.evaluate(async () => {
    const link = document.querySelector<HTMLAnchorElement>('a[href^="/api/v1/auth/login"]')!;
    link.click();
    await new Promise(r => setTimeout(r, 100));
    link.click();
    return link.textContent;
  });
  expect(label).toBe('Opening secure login…');
  await provider(page, newEmail());
  await heading(page, 'What’s your trade?');
  expect(starts).toBe(1);
});

test('two tabs can sign in at the same time', async ({ page, context }) => {
  const other = await context.newPage();
  for (const tab of [page, other]) { await tab.goto('/login'); await tab.getByRole('link', { name: 'Continue to log in' }).click(); await heading(tab, 'Mock provider'); }
  const email = newEmail();
  await provider(page, email); // the older attempt finishes first
  await heading(page, 'What’s your trade?');
  await provider(other, email);
  await heading(other, 'What’s your trade?');
});

for (const [kind, message, code] of [
  ['refused', 'did not allow this login', 'refused'],
  ['unverified', 'not verified yet', 'unverified'],
  ['badclient', 'Changing your password will not help', 'client_invalid'],
] as const) test(`${kind}: explains the problem, and trying again lets the person switch account`, async ({ page }) => {
  await logIn(page, newEmail(kind));
  await expect(alert(page)).toContainText(message);
  await expect(alert(page)).toContainText(new RegExp(`Support code: ${code} · [0-9a-f]{8}`));
  // The provider remembers the failed account. Without asking again, this would bounce straight back here for ever.
  await page.getByRole('link', { name: 'Try logging in again' }).click();
  await provider(page, newEmail());
  await heading(page, 'What’s your trade?');
});

test('a browser that loses the session is told so, without a redirect loop', async ({ page }) => {
  await page.route('**/api/v1/auth/session', route => route.fulfill({ json: { mode: 'oidc', user: null, workspaces: [] } }));
  let pages = 0;
  page.on('framenavigated', frame => { if (frame === page.mainFrame()) pages++; });
  await logIn(page, newEmail());
  await expect(alert(page)).toContainText('did not keep the session');
  const settled = pages;
  await page.waitForTimeout(1500);
  expect(pages).toBe(settled);
});

test('a callback opened twice does not disturb the signed-in person', async ({ page }) => {
  let callback = '';
  page.on('request', r => { if (r.url().includes('/auth/callback')) callback = r.url(); });
  await logIn(page, newEmail());
  await heading(page, 'What’s your trade?');
  await page.goto(callback);
  await heading(page, 'What’s your trade?');
});

test('a callback after the attempt expired says so', async ({ page, context }) => {
  await page.goto('/login');
  await page.getByRole('link', { name: 'Continue to log in' }).click();
  await heading(page, 'Mock provider');
  const attempt = (await context.cookies()).find(c => c.name.startsWith('__Host-tg_oidc_'))!;
  expect(attempt).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax' });
  expect(attempt.expires - Date.now() / 1000).toBeLessThanOrEqual(600);
  await context.clearCookies({ name: attempt.name });
  await provider(page, newEmail());
  await expect(alert(page)).toContainText('expired or was already used');
});

test('a failed session check can be retried', async ({ page }) => {
  let broken = true;
  await page.route('**/api/v1/auth/session', route => (broken ? route.fulfill({ status: 502, body: 'bad gateway' }) : route.continue()));
  await page.goto('/login');
  await expect(alert(page)).toContainText('TradeGrid is unavailable');
  broken = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('link', { name: 'Continue to log in' })).toBeVisible();
});

test('a failed logout says so', async ({ page }) => {
  await logIn(page, newEmail());
  await page.route('**/api/v1/auth/logout', route => route.abort());
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(alert(page)).toContainText('still logged in');
});

test('the login page fits a phone and the keyboard reaches the button', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/login');
  const button = page.getByRole('link', { name: 'Continue to log in' });
  await expect(button).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await button.focus();
  await page.keyboard.press('Enter');
  await heading(page, 'Mock provider');
});
