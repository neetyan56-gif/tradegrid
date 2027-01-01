import type { Page } from '@playwright/test';
import { expect, newBusiness, test } from './helpers';

const TRADES = ['plumbing', 'electrical', 'hvac', 'roofing', 'construction', 'landscaping'];
const PAGES = ['/', '/demo', '/pricing', '/product/business-management', '/product/camera', '/product/ai', '/product/marketplace', '/product/network',
  ...TRADES.map(t => `/industries/${t}`), '/guides', '/faq', '/help', '/about', '/privacy', '/terms', '/photo-credits'];
const WIDTHS = [360, 390, 768, 1024, 1440, 1920];
/** Every call the page makes to the server, as "METHOD /path". */
const calls = (page: Page) => { const seen: string[] = []; page.on('request', r => { const { pathname } = new URL(r.url()); if (pathname.startsWith('/api/')) seen.push(`${r.method()} ${pathname}`); }); return seen; };
const ready = (page: Page) => expect(page.getByRole('heading', { level: 1 })).toBeVisible();

test('every public page has its own title, description and one main heading, and every internal link leads somewhere', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  const titles = new Set<string>(), descriptions = new Set<string>(), headings = new Set<string>(), links = new Set<string>();
  for (const path of PAGES) {
    await page.goto(path); await ready(page);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    titles.add(await page.title()); descriptions.add((await page.locator('meta[name=description]').getAttribute('content'))!); headings.add(await page.getByRole('heading', { level: 1 }).innerText());
    for (const href of await page.locator('a[href^="/"], a[href^="#"]').evaluateAll(all => all.map(a => (a as HTMLAnchorElement).href))) { const u = new URL(href); links.add(u.pathname + u.hash); }
    // Only Creative Commons and the photographers' own pages are outside links.
    for (const href of await page.locator('a[href^="http"]').evaluateAll(all => all.map(a => a.getAttribute('href')!))) expect(new URL(href).hostname).toMatch(/^(www\.flickr\.com|creativecommons\.org)$/);
  }
  expect([titles.size, descriptions.size, headings.size]).toEqual([PAGES.length, PAGES.length, PAGES.length]);
  const known = new Set([...PAGES, '/login']);
  expect([...links].map(l => l.split('#')[0]!).filter(l => !known.has(l))).toEqual([]);
  for (const link of [...links].filter(l => l.includes('#'))) { await page.goto(link); await ready(page); await expect(page.locator(`#${link.split('#')[1]}`), link).toBeAttached(); }
  await page.goto('/no-such-page');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('desktop menus open, lead to the right part of a page, and close with Escape', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Main' });
  const product = nav.getByRole('button', { name: 'Product', exact: true });
  await product.press('Enter');
  await expect(product).toHaveAttribute('aria-expanded', 'true');
  for (const name of ['Business Management', 'Jobs', 'Customers', 'Scheduling', 'Invoices', 'Expenses', 'TradeGrid Camera', 'AI Intelligence']) await expect(nav.getByRole('link', { name: new RegExp(`^${name}`) })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(product).toHaveAttribute('aria-expanded', 'false');
  await expect(product).toBeFocused();
  await nav.getByRole('button', { name: 'Industries', exact: true }).click();
  await expect(nav.locator('#menu-industries').getByRole('link')).toHaveCount(6);
  await nav.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(nav.locator('#menu-industries')).toHaveCount(0);
  await nav.getByRole('link', { name: /^Business Referrals/ }).click();
  await expect(page).toHaveURL(/\/product\/network#referrals$/);
  await expect(page.locator('#referrals')).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Business referrals' })).toBeInViewport();
  await expect(nav.locator('#menu-connect')).toHaveCount(0);
});

test('the phone menu opens, goes to a page and closes behind itself', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden();
  await page.getByRole('button', { name: 'Open menu' }).click();
  const menu = page.getByRole('navigation', { name: 'Phone menu' });
  await menu.getByText('Industries', { exact: true }).click();
  await menu.getByRole('link', { name: 'Roofing' }).click();
  await expect(page).toHaveURL(/\/industries\/roofing$/);
  await expect(menu).toHaveCount(0);
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

test('the showcase changes its words, picture and links, with the mouse or the arrow keys', async ({ page }) => {
  await page.goto('/');
  const panel = page.getByRole('tabpanel');
  const tab = (name: string) => page.getByRole('tab', { name, exact: true });
  await expect(panel.getByRole('link', { name: 'See business management' })).toBeVisible();
  await tab('Document').click();
  await expect(panel.getByRole('img', { name: /photo library/ })).toBeVisible();
  await expect(panel.getByRole('link', { name: 'See TradeGrid Camera' })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(tab('Automate')).toBeFocused();
  await expect(panel.getByText('AI Receptionist', { exact: true }).first()).toBeVisible();
  // The list beside the picture: nothing AI is called finished, and nothing planned is called working.
  await expect(panel.getByRole('listitem').filter({ hasText: 'Works today' })).toHaveCount(0);
  await page.keyboard.press('End');
  await expect(tab('Connect')).toHaveAttribute('aria-selected', 'true');
  await expect(panel.getByRole('listitem').filter({ hasText: 'Simulated' })).toHaveCount(4);
});

test('the before and after slider works with the keyboard', async ({ page }) => {
  await page.goto('/product/camera');
  const slider = page.getByRole('slider', { name: /before and after/ });
  await slider.press('End');
  await expect(slider).toHaveAttribute('aria-valuetext', '100% before, 0% after');
});

test('each trade has its own page, plan advice and way into the demo', async ({ page }) => {
  await page.goto('/pricing'); await ready(page);
  const catalog = await page.evaluate(async () => (await fetch('/api/v1/catalog')).json()) as { plans: { name: string; base_ai_credits: number }[]; rates: { feature_id: string; credits_per_unit: number }[] };
  const orders = new Set<string>();
  for (const trade of TRADES) {
    await page.goto(`/industries/${trade}`); await ready(page);
    for (const name of ['What gets in the way', 'What changes with TradeGrid', 'Worth a photo', 'Straight answers']) await expect(page.getByRole('heading', { name })).toBeVisible();
    await expect(page.getByRole('main').getByRole('link', { name: /in the demo$/ })).toHaveAttribute('href', /^\/demo\?screen=/);
    orders.add((await page.getByRole('main').getByRole('heading', { level: 2 }).allInnerTexts()).slice(0, 3).join());
    // The advice names a plan, and its split of credits adds up to what that plan really includes.
    const advised = (await page.getByRole('heading', { name: /^We would start with/ }).innerText()).replace(/\s+/g, ' ').split(' ').at(-1);
    const rows = await page.locator('#plan dl > div').evaluateAll(all => all.map(d => [d.querySelector('dt')!.textContent!, Number(d.querySelector('strong')!.textContent)] as const));
    const rate = (row: string) => catalog.rates.find(r => r.feature_id === ({ Receptionist: 'receptionist', 'Live Vision': 'vision', Receipts: 'receipt', Invoices: 'invoice', Inbox: 'inbox' })[row])!.credits_per_unit;
    expect(rows.reduce((sum, [row, n]) => sum + n * rate(row), 0), trade).toBe(catalog.plans.find(p => p.name === advised)!.base_ai_credits);
  }
  expect(orders.size).toBeGreaterThan(5);
});

test('prices, seats, credits and features are the approved ones', async ({ page }) => {
  await page.goto('/pricing');
  const card = (id: string) => page.locator(`[data-plan=${id}]`);
  for (const [id, ...facts] of [['free', '$0', 'Up to 5 users', '30 AI credits'], ['starter', '$11', 'Up to 5 users', '240 AI credits'], ['essential', '$28', 'Up to 10 users', '1,480 AI credits'], ['business', '$59', 'Up to 15 users', '3,320 AI credits'], ['enterprise', 'Custom', 'Custom number of users', 'Custom AI credits']] as const) for (const fact of facts) await expect(card(id)).toContainText(fact);
  const row = (name: RegExp) => page.getByRole('row', { name }).getByRole('cell');
  for (const name of [/^AI receptionist/, /^Live Vision/]) await expect(row(name)).toHaveText(['Not included', 'Not included', 'Included', 'Included', 'Included']);
  await expect(row(/^AI inbox/)).toHaveText(['Not included', 'Included', 'Included', 'Included', 'Included']);
  await page.getByText('What does the Marketplace cost?').click();
  await expect(page.getByText(/the business receives \$190/)).toBeVisible();
  await expect(page.getByRole('main').getByRole('button', { name: /buy|subscribe|checkout|trial/i })).toHaveCount(0);
});

test('the demo runs without a login, asks the server for no business data, and forgets everything on reload', async ({ page }) => {
  const seen = calls(page);
  await page.goto('/demo');
  const demo = page.getByRole('navigation', { name: 'Demo screens' });
  await demo.getByRole('link', { name: 'AI request' }).click();
  for (let line = 2; line <= 7; line++) await page.getByRole('button', { name: 'Next line' }).click();
  await page.getByRole('button', { name: 'Review and create job' }).click();
  await page.getByRole('button', { name: /Leak through kitchen ceiling/ }).click();
  await page.getByRole('button', { name: 'Start job' }).click();
  await page.getByRole('button', { name: 'Mark completed' }).click();
  await page.getByRole('button', { name: 'Preview invoice' }).click();
  await expect(page.getByText('$214.70')).toBeVisible(); // 2 hours at $95, and 13% tax
  await demo.getByRole('link', { name: 'Company photos' }).click();
  await page.getByRole('button', { name: 'Before', exact: true }).click();
  await expect(page.getByRole('main').getByRole('img')).toHaveCount(1);
  await demo.getByRole('link', { name: 'Marketplace' }).click();
  await page.getByRole('button', { name: 'Ask for a visit as Robin Sample' }).click();
  await page.getByRole('button', { name: 'Accept' }).click();
  await expect(page.getByText('$190.00')).toBeVisible(); // $200 less 5%
  await page.getByRole('button', { name: 'Turn it into a job' }).click();
  await page.getByRole('button', { name: /Drain cleaning/ }).click();
  await page.reload();
  await demo.getByRole('link', { name: 'Calendar' }).click();
  await expect(page.getByRole('button', { name: /Kitchen faucet replacement/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Leak through kitchen ceiling/ })).toHaveCount(0);
  expect([...new Set(seen)]).toEqual(['GET /api/v1/auth/session']);
});

test('a signed-in person sees only fictional data in the demo, and a way back to their own business', async ({ page }) => {
  await newBusiness(page, 'Quiet Harbour Repairs');
  await page.waitForLoadState('networkidle'); // the dashboard's own requests are not the demo's
  const seen = calls(page);
  await page.goto('/demo'); await ready(page);
  await expect(page.getByText('Quiet Harbour Repairs')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Go to your dashboard' }).first()).toHaveAttribute('href', '/app');
  expect([...new Set(seen)]).toEqual(['GET /api/v1/auth/session']);
});

test('public pages offer a login but no registration, and the business app stays closed', async ({ page }) => {
  for (const path of ['/', '/pricing', '/help']) {
    await page.goto(path); await ready(page);
    await expect(page.locator('a[href*="register"], a[href*="signup"]')).toHaveCount(0);
  }
  await page.goto('/');
  await page.getByRole('banner').getByRole('link', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/app/jobs');
  await expect(page).toHaveURL(/\/login\?error=signed_out$/);
  const site = await page.goto('/');
  expect(site!.headers()['x-robots-tag']).toBe('noindex, nofollow');
});

test('no page is wider than the screen at any of the six sizes', async ({ page }) => {
  test.setTimeout(180_000);
  const wide: string[] = [];
  for (const path of PAGES) {
    await page.goto(path); await ready(page);
    if (path === '/pricing') await expect(page.locator('[data-plan=free]')).toBeVisible();
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForFunction(w => innerWidth === w, width);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (over > 0) wide.push(`${path} at ${width}: ${over}px`);
    }
  }
  expect(wide).toEqual([]);
});

test('nothing moves for people who ask for less motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/'); await ready(page);
  await page.getByRole('tab', { name: 'Connect', exact: true }).click();
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});

test('the guided tour visits all thirteen topics, says what is real, and its screens work together', async ({ page }) => {
  const seen = calls(page);
  await page.goto('/demo'); await ready(page);
  await page.getByRole('link', { name: 'Take the guided tour' }).click();
  const tour = page.getByRole('region', { name: 'Guided tour' });
  const at = async (n: number, title: string, stage: string) => {
    await expect(tour.getByRole('heading', { name: title, exact: true })).toBeVisible();
    await expect(tour.getByText(`Stop ${n} of 13`)).toBeVisible();
    await expect(tour.getByText(stage, { exact: true })).toBeVisible();
  };
  const next = () => tour.getByRole('link', { name: /^Next/ }).click();
  const main = page.getByRole('main');
  await at(1, 'The website', 'Works today'); await next();
  await at(2, 'Manage, connect and grow', 'Works today'); await next();
  await at(3, 'Set up for your trade', 'Works today');
  await main.getByRole('button', { name: 'Roofing' }).click();
  await expect(main.getByText('Gutters')).toBeVisible(); await next();
  await at(4, 'The owner’s morning', 'Works today'); await next();
  await at(5, 'One job, everything on it', 'Works today'); await next();
  await at(6, 'TradeGrid Camera', 'Works today');
  await main.getByRole('button', { name: 'Issue', exact: true }).click();
  await main.getByRole('button', { name: 'Take photo' }).click();
  await main.getByRole('button', { name: 'See company photos' }).click();
  await main.getByRole('button', { name: 'Issue', exact: true }).click();
  await expect(main.getByRole('listitem').filter({ hasText: 'Kitchen faucet replacement' })).toHaveCount(1);
  await tour.getByRole('link', { name: 'Return to this stop' }).click();
  await expect(main.getByText('1 photo filed under the right job.')).toBeVisible(); await next();
  await at(7, 'The employee’s app', 'Works today');
  await expect(main.getByText(/\$\d/)).toHaveCount(0);
  await main.getByRole('button', { name: 'Mark completed' }).click(); await next();
  await at(8, 'From job to invoice', 'Works today');
  await expect(main.getByText('$616.98')).toBeVisible(); // 3 hours at $95, $261 of parts, and 13% tax
  await next();
  await at(9, 'AI Receptionist', 'Simulated'); await next();
  await at(10, 'Live Vision', 'Simulated');
  await main.getByRole('button', { name: 'Start looking' }).click();
  await main.getByRole('button', { name: 'Next observation' }).click();
  await expect(main.getByText(/not a diagnosis/)).toBeVisible(); await next();
  await at(11, 'Marketplace', 'Simulated'); await next();
  await at(12, 'Network', 'Simulated');
  await main.getByRole('button', { name: 'Accept referral' }).click();
  await main.getByRole('button', { name: 'Create job from referral' }).click();
  await expect(main.getByRole('button', { name: /Leaking pipe beside a furnace/ })).toBeVisible(); await next();
  await at(13, 'Pricing', 'Works today');
  for (const text of ['$11', '$28', '$59', '1,480 AI credits']) await expect(main.getByText(text, { exact: true })).toBeVisible();
  await tour.getByRole('link', { name: 'Explore on your own' }).click();
  await expect(tour).toHaveCount(0);
  // Only the public price list is asked for, never a business.
  expect([...new Set(seen)].sort()).toEqual(['GET /api/v1/auth/session', 'GET /api/v1/catalog']);
});
