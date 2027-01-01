import type { Page } from '@playwright/test';
import { expect, test } from './helpers';

/** Everything the page asks for that is not one of its own files, as "METHOD /path", plus any other website. */
const watch = (page: Page) => {
  const calls = new Set<string>(), elsewhere = new Set<string>(), errors: string[] = [];
  page.on('request', r => { const u = new URL(r.url()); if (u.pathname.startsWith('/api/')) calls.add(`${r.method()} ${u.pathname}`); if (u.protocol.startsWith('http') && u.hostname !== new URL(page.url()).hostname && page.url() !== 'about:blank') elsewhere.add(u.hostname); });
  page.on('response', r => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  return { calls, elsewhere, errors };
};
const title = (page: Page) => page.getByRole('heading', { level: 1 });
const press = (page: Page, name: string | RegExp) => page.getByRole('main').getByRole('button', { name }).click();
const next = (page: Page) => page.getByRole('navigation', { name: 'Stops' }).getByRole('button', { name: /^(Next|Skip or next)/ }).click();
const FOUNDER = ['One place for a trade business', 'The whole business on one page', 'AI Receptionist', 'From request to job', 'Everything about the job', 'Material Finder', 'TradeGrid Camera', 'Live Vision', 'From finished job to invoice', 'Marketplace', 'How a booking would earn money', 'Professional Network', 'Business model', 'Manage. Connect. Grow.'];
const SIMULATED = ['AI Receptionist', 'Material Finder', 'Live Vision', 'From finished job to invoice', 'Marketplace', 'How a booking would earn money', 'Professional Network'];

test('the founder demo tells one connected story, with the right sums, and asks the server for nothing but the price list', async ({ page }) => {
  const seen = watch(page);
  const main = page.getByRole('main');
  await page.goto('/demo?stop=1');
  for (const [i, name] of FOUNDER.entries()) {
    await expect(title(page)).toHaveText(name);
    await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', String(i + 1));
    if (SIMULATED.includes(name)) await expect(title(page).locator('..').getByText('Simulated', { exact: true })).toBeVisible();
    if (name === 'AI Receptionist') {
      await press(page, 'Next line');
      await expect(main.getByText('Not said yet').first()).toBeVisible();
      await press(page, 'Skip to the end');
      await expect(main.getByText('Not said yet')).toHaveCount(0);
      await expect(main.getByText('416-555-0142', { exact: true })).toBeVisible();
    }
    if (name === 'From request to job') {
      await expect(main.getByText('Waiting for the owner')).toBeVisible();
      await press(page, '3:00 p.m.');
      await press(page, 'Approve and create job');
      await expect(main.getByRole('status')).toHaveText('JOB-1043 is on the calendar for Tuesday at 3:00 p.m. with Alex Fielder.');
    }
    if (name === 'Everything about the job') {
      await expect(main.getByText('Tuesday, 3:00 p.m.')).toBeVisible();
      await press(page, 'Start job');
      await expect(main.getByText('In progress')).toBeVisible();
    }
    if (name === 'Material Finder') {
      await press(page, 'Dictate');
      await press(page, 'Confirm specifications and add');
      await expect(main.getByText('Added to JOB-1043.')).toBeVisible();
    }
    if (name === 'TradeGrid Camera') {
      for (const label of ['Before', 'During work', 'After']) await press(page, `Take photo: ${label}`);
      await expect(main.getByText('3 of 3')).toBeVisible();
      await expect(main.getByRole('slider')).toBeVisible();
    }
    if (name === 'Live Vision') {
      await expect(main.getByText('Simulated Live Vision — prepared visual scenario.')).toBeVisible();
      await expect(main.getByRole('list', { name: 'Observations' })).toHaveCount(0); // not before the customer agrees
      await press(page, 'Priya agrees, start');
      await expect(main.getByText('Not sure')).toBeVisible();
      await press(page, 'Mark as reviewed');
      await press(page, 'Save as a request');
    }
    if (name === 'From finished job to invoice') {
      await press(page, 'Build the draft');
      await expect(main.getByRole('row')).toHaveCount(4);
      for (const [item, amount] of [['Labour', '$100.00'], ['Kitchen faucet', '$236.25'], ['Shut-off valve', '$36.26']]) await expect(main.getByRole('row').filter({ hasText: item }).getByText(amount!).last()).toBeVisible();
      await expect(main.getByText('$372.51')).toHaveCount(2); // subtotal and total, because no tax is set up
      await press(page, 'Approve the draft');
      await expect(main.getByText('Nothing was sent, and no payment was taken.')).toBeVisible();
    }
    if (name === 'Marketplace') { await press(page, 'Ask for a visit'); await press(page, 'Accept'); await expect(main.getByText(/^Accepted\. JOB-1044/)).toBeVisible(); }
    if (name === 'How a booking would earn money') for (const sum of ['$350.00', '$332.50', '$17.50']) await expect(main.getByText(sum).first()).toBeVisible();
    if (name === 'Professional Network') { await press(page, 'Send offer'); await press(page, 'Show their answer'); await expect(main.getByText(/chose Summit Plumbing/)).toBeVisible(); await expect(main.getByText('Their customer agreed to be passed on')).toBeVisible(); }
    if (name === 'Business model') {
      for (const [plan, price, credits] of [['free', '$0', '30'], ['starter', '$11', '240'], ['essential', '$28', '1,480'], ['business', '$59', '3,320'], ['enterprise', 'Custom', 'Agreed']]) { const card = main.locator(`[data-plan=${plan}]`); await expect(card.getByText(price!, { exact: true })).toBeVisible(); await expect(card.getByText(new RegExp(`^${credits} AI credits$`))).toBeVisible(); }
      await expect(main.locator('[data-plan=starter]')).toContainText('Without AI Receptionist');
      await expect(main.locator('[data-plan=essential]')).toContainText('With AI Receptionist');
    }
    if (i < FOUNDER.length - 1) await next(page);
  }
  await expect(page.getByRole('button', { name: 'The end' })).toBeDisabled();
  await press(page, 'What is real today?');
  const real = page.getByRole('dialog', { name: 'What is real today?' });
  await expect(real.getByText('Real AI, telephony and live customer video')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(real).toHaveCount(0);
  expect([...seen.calls].sort()).toEqual(['GET /api/v1/auth/session', 'GET /api/v1/catalog']);
  expect([...seen.elsewhere]).toEqual([]);
  expect(seen.errors).toEqual([]);
});

test('doing something twice never makes a second record, and starting over clears everything', async ({ page }) => {
  const main = page.getByRole('main');
  await page.goto('/demo?mode=full&stop=5');
  await expect(title(page)).toHaveText('From request to job');
  await press(page, 'Approve and create job');
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowRight');
  await expect(main.getByRole('button', { name: 'Approve and create job' })).toHaveCount(0);
  await next(page);
  await expect(main.getByText('Dripping kitchen faucet')).toHaveCount(1);
  await page.getByRole('button', { name: 'Start over' }).click();
  await expect(title(page)).toHaveText('One place for a trade business');
  await page.goto('/demo?mode=full&stop=5');
  await expect(main.getByRole('button', { name: 'Approve and create job' })).toBeVisible();
});

test('every stop of every length opens directly and after a reload, and a wrong address still shows a stop', async ({ page }) => {
  const seen = watch(page);
  for (const [mode, count] of [['quick', 8], ['founder', 14], ['full', 17]] as const) for (let stop = 1; stop <= count; stop++) {
    await page.goto(`/demo?mode=${mode}&stop=${stop}`);
    await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuemax', String(count));
    await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', String(stop));
    await expect(title(page)).toHaveCount(1);
    expect((await page.locator('.stage-view').innerText()).length, `${mode} ${stop}`).toBeGreaterThan(60);
  }
  await page.reload();
  await expect(title(page)).toHaveText('Manage. Connect. Grow.');
  for (const [address, n] of [['stop=0', 1], ['stop=-4', 1], ['stop=abc', 1], ['stop=', 1], ['stop=2.9', 2], ['stop=999', 14], ['stop=NaN&mode=toString', 1], ['stop=3&mode=nothing', 3]] as const) {
    await page.goto(`/demo?${address}`);
    await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', String(n));
    await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '14');
  }
  // A later stop opened on its own is complete: the job is there, and the photos and the sums with it.
  await page.goto('/demo?stop=9');
  await press(page, 'Build the draft');
  await expect(page.getByText('$372.51')).toHaveCount(2);
  for (const screen of ['dashboard', 'calendar', 'job', 'photos', 'request', 'marketplace', 'network', 'nonsense']) { await page.goto(`/demo?screen=${screen}`); await expect(title(page)).toHaveText('A day at Summit Plumbing'); }
  expect(seen.errors).toEqual([]);
});

test('the keys move the demo, but never while typing, and nobody gets stuck', async ({ page }) => {
  await page.goto('/demo?stop=5');
  await expect(title(page)).toHaveText('Everything about the job');
  await page.keyboard.press('ArrowRight');
  await expect(title(page)).toHaveText('Material Finder');
  const need = page.getByLabel(/What do you need/);
  await need.fill('pex'); await need.press('ArrowLeft'); await need.press('Home');
  await expect(title(page)).toHaveText('Material Finder');
  await next(page);
  await press(page, 'Fill in all three');
  const slider = page.getByRole('slider');
  const before = await slider.inputValue();
  await slider.press('ArrowRight');
  await expect(title(page)).toHaveText('TradeGrid Camera');
  expect(await slider.inputValue()).not.toBe(before);
  await page.getByRole('button', { name: /choose a stop/ }).press('Enter');
  const list = page.getByRole('dialog', { name: 'Go to a stop' });
  await page.keyboard.press('ArrowRight');
  await expect(title(page)).toHaveText('TradeGrid Camera');
  await page.keyboard.press('Escape');
  await expect(list).toHaveCount(0);
  await page.keyboard.press('Home');
  await expect(title(page)).toHaveText('One place for a trade business');
  await page.keyboard.press('ArrowLeft');
  await expect(title(page)).toHaveText('One place for a trade business');
  await page.getByRole('button', { name: /choose a stop/ }).click();
  await list.getByRole('link', { name: /Professional Network/ }).click();
  await expect(title(page)).toHaveText('Professional Network');
  await page.getByRole('button', { name: /choose a stop/ }).click();
  await list.getByRole('link', { name: /Quick pitch/ }).click();
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '8');
  await expect(title(page)).toHaveText('Professional Network'); // the same topic, in the shorter version
  await page.getByRole('link', { name: 'Exit' }).click();
  await expect(title(page)).toHaveText('A day at Summit Plumbing');
});

test('presenter notes stay closed until they are asked for', async ({ page }) => {
  await page.goto('/demo?stop=3');
  const notes = page.getByRole('complementary', { name: 'Presenter notes' });
  await expect(title(page)).toBeVisible();
  await expect(notes).toHaveCount(0);
  await page.getByRole('button', { name: 'Notes' }).click();
  for (const part of ['Say', 'Click', 'They should remember', 'Be honest about']) await expect(notes.getByRole('heading', { name: part })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(notes.getByText('Press Approve and create job.')).toBeVisible();
  await page.getByRole('button', { name: 'Notes' }).click();
  await expect(notes).toHaveCount(0);
});

test('Material Finder understands a request, compares suppliers honestly and never swaps in the wrong part', async ({ page }) => {
  const seen = watch(page);
  await page.goto('/demo?screen=materials');
  const main = page.getByRole('main');
  const suppliers = main.getByRole('list', { name: 'Suppliers' }).getByRole('listitem');
  const basket = main.getByRole('region', { name: 'Basket' });
  const ask = async (text: string) => { await main.getByLabel(/What do you need/).fill(text); await press(page, 'Find'); };
  await press(page, 'Dictate');
  await expect(main.getByText('Simulated dictation. The microphone was not used.')).toBeVisible();
  await expect(main.getByText('Illustrative prices and stock, in CAD before tax')).toBeVisible();
  await expect(suppliers).toHaveCount(4);
  await expect(suppliers.first()).toContainText('Example Plumbing Wholesale');
  await expect(basket).toContainText('$218.00'); // $189.00 and 2 at $14.50
  await expect(basket).toContainText('$36.80 less than Sampleton Hardware'); // which asks $254.80
  const wrong = suppliers.filter({ hasText: 'Fictional Trade Depot' }); // the cheapest faucet, but only a different valve
  await expect(wrong).toContainText('A different size, so it is not offered');
  await expect(wrong.getByRole('button')).toHaveCount(0);
  await press(page, 'Nearest');
  await expect(suppliers.first()).toContainText('Sampleton Hardware');
  await press(page, 'Lowest item price');
  await expect(suppliers.first()).toContainText('Fictional Trade Depot');
  await press(page, 'Choose Placeholder Building Supply');
  await expect(basket).toContainText('$232.00');
  await press(page, 'Confirm specifications and add');
  await expect(basket).toContainText('Added to JOB-1043.');
  await expect(basket).toContainText('$140.51'); // $372.51 for the customer, less the materials
  await ask('20 ft of 1/2 inch PEX');
  await expect(basket).toContainText('$15.80'); // 20 at $0.79
  await ask('two 3/4 inch shut-off valves');
  await expect(main.getByRole('alert')).toContainText('does not replace it with something else');
  await expect(suppliers).toHaveCount(0);
  await ask('a 3-hole faucet');
  await expect(main.getByRole('alert')).toContainText('a 3-hole faucet');
  await ask('a new roof');
  await expect(main.getByRole('alert')).toContainText('Nothing recognized');
  await main.getByLabel('Near').fill('9 Sample Lane, Old Mill');
  await ask('drain trap kit');
  await expect(suppliers.filter({ hasText: 'Example Plumbing Wholesale' })).toContainText('3.1 km');
  expect([...seen.calls]).toEqual(['GET /api/v1/auth/session']);
  expect([...seen.elsewhere]).toEqual([]);
});

test('exploring on your own works without a login, and a reload forgets everything', async ({ page }) => {
  const seen = watch(page);
  await page.goto('/demo');
  const demo = page.getByRole('navigation', { name: 'Demo screens' });
  await demo.getByRole('link', { name: 'AI request' }).click();
  for (let line = 2; line <= 9; line++) await press(page, 'Next line');
  await press(page, 'Approve and create job');
  await demo.getByRole('link', { name: 'Calendar' }).click();
  await press(page, /Dripping kitchen faucet/);
  await press(page, 'Start job');
  await press(page, 'Mark completed');
  await press(page, 'Preview invoice');
  await press(page, 'Build the draft');
  await expect(page.getByText('$372.51')).toHaveCount(2);
  await demo.getByRole('link', { name: 'Camera' }).click();
  await press(page, 'Take photo: Before');
  await press(page, 'See company photos');
  await press(page, 'Before');
  await expect(page.getByRole('main').getByRole('listitem').filter({ hasText: 'Dripping kitchen faucet' })).toHaveCount(1);
  await demo.getByRole('link', { name: 'Employee app' }).click();
  await expect(page.getByRole('main').getByText(/\$\d/)).toHaveCount(0);
  await demo.getByRole('link', { name: 'Marketplace' }).click();
  await press(page, 'Ask for a visit'); await press(page, 'Accept');
  await demo.getByRole('link', { name: 'Calendar' }).click();
  await expect(page.getByRole('button', { name: /Drain camera inspection/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: /Kitchen drain repair/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Dripping kitchen faucet|Drain camera inspection/ })).toHaveCount(0);
  expect([...seen.calls]).toEqual(['GET /api/v1/auth/session']);
  expect(seen.errors).toEqual([]);
});

test('the demo fits a projector, a laptop and a phone, and stays still for people who ask for less motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const wide: string[] = [];
  for (let stop = 1; stop <= 17; stop++) {
    await page.goto(`/demo?mode=full&stop=${stop}`);
    await expect(title(page)).toBeVisible();
    for (const [width, height] of [[360, 640], [390, 844], [768, 1024], [1280, 720], [1366, 768], [1920, 1080]] as const) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction(w => innerWidth === w, width);
      const over = await page.evaluate(() => { const main = document.querySelector('.stage [role=region]')!, nav = document.querySelector('.stage nav')!.getBoundingClientRect(); return [main.scrollWidth - main.clientWidth, document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight, Math.round(nav.bottom) - innerHeight]; });
      if (over.some(o => o > 0)) wide.push(`stop ${stop} at ${width}: ${over}`);
    }
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  }
  expect(wide).toEqual([]);
});

test('once it is open, the demo needs no internet', async ({ page, context }) => {
  const priced = page.waitForResponse('**/api/v1/catalog');
  await page.goto('/demo?stop=1');
  await (await priced).finished();
  await page.waitForLoadState('networkidle');
  await context.setOffline(true);
  const wanted: string[] = []; // a file that is fetched only now would be missing on stage
  page.on('request', r => { wanted.push(r.url()); });
  for (const name of FOUNDER) {
    await expect(title(page)).toHaveText(name);
    if (name === 'Business model') await expect(page.locator('[data-plan=essential]').getByText('$28', { exact: true })).toBeVisible();
    if (name !== FOUNDER.at(-1)) await next(page);
  }
  expect(wanted).toEqual([]);
});
