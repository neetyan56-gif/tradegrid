import type { Page } from '@playwright/test';
import { addSampleData, expect, heading, logIn, newBusiness, newEmail, onboard, test } from './helpers';

// The full browser, still without a window: the lighter one the other tests use cannot ask for the camera.
test.use({ channel: 'chromium' });

const JOB = /Kitchen faucet replacement/;
const BOBS_HOUSE = { latitude: 43.7731, longitude: -79.2571, accuracy: 20 }; // the sample job's made-up place
const shutter = (page: Page) => page.getByRole('button', { name: 'Take photo' });
const library = (page: Page) => page.getByRole('main').getByRole('list').last();
/** Counts what the server holds, not what the page says. */
const onServer = (page: Page) => page.evaluate(async () => {
  const session = await (await fetch('/api/v1/auth/session')).json() as { workspaces: { id: string }[] };
  const { items } = await (await fetch(`/api/v1/workspaces/${session.workspaces[0]!.id}/photos`)).json() as { items: { sample: number; caption: string | null; job_title: string; category: string }[] };
  return items.filter(p => !p.sample).map(p => [p.caption, p.job_title, p.category]);
});
async function openCamera(page: Page) {
  await page.context().grantPermissions(['camera']);
  await page.goto('/app/camera');
  await expect(shutter(page)).toBeEnabled();
}
async function chooseJob(page: Page) {
  const dialog = page.getByRole('dialog', { name: 'Choose the job' });
  await dialog.getByLabel('Search your jobs').fill('faucet');
  await expect(dialog.getByRole('region', { name: 'All jobs' }).getByRole('button')).toHaveCount(1);
  await dialog.getByRole('button', { name: JOB }).click();
}
async function snap(page: Page, category: string, caption: string) {
  await shutter(page).click();
  await page.getByRole('button', { name: category, exact: true }).click();
  await page.getByLabel('Description').fill(caption);
  await page.getByRole('button', { name: 'Save photo' }).click();
}
/** Acts as staging does today: no bucket is connected. */
const withoutStorage = (page: Page) => page.addInitScript(() => {
  const real = window.fetch;
  window.fetch = async (...request) => { const res = await real(...request); return String(request[0]).endsWith('/photos/setup') && res.ok ? Response.json({ ...await res.json() as object, storage: 'none' }) : res; };
});

test('photos are taken, filed under a job, found, compared, edited, downloaded and deleted', async ({ page }) => {
  await newBusiness(page);
  await addSampleData(page);
  await openCamera(page);
  await expect(page.getByRole('button', { name: 'Flash light' })).toHaveCount(0); // this camera has none
  await page.getByRole('button', { name: 'Use the front camera' }).click();
  await expect(page.getByRole('button', { name: 'Use the back camera' })).toBeEnabled();
  await page.getByRole('button', { name: 'Use the back camera' }).click();

  await shutter(page).click();
  await expect(page.getByRole('img', { name: 'The photo you just took' })).toBeVisible();
  await page.getByRole('button', { name: 'Retake' }).click();
  await snap(page, 'Issue', 'Drip under the basin');
  await chooseJob(page); // nothing is saved until a job is chosen
  await expect(page.getByText('Filing under JOB-')).toBeVisible();
  await snap(page, 'After', 'New tap fitted');
  await expect.poll(() => onServer(page)).toHaveLength(2);
  expect((await onServer(page)).every(([, job]) => JOB.test(job!))).toBe(true);

  await page.goto('/app/photos');
  await heading(page, 'Company Photos');
  await expect(page.getByText('14 photos')).toBeVisible();
  const thumb = library(page).getByRole('button', { name: 'Drip under the basin' }).locator('img');
  await expect.poll(() => thumb.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(100);
  await page.getByLabel('Search photos').fill('basin');
  await expect(page.getByText('1 photo', { exact: false }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await page.getByLabel('Category').selectOption('issue');
  await expect(page.getByText('2 photos')).toBeVisible();
  await page.getByRole('button', { name: 'List view' }).click();
  await library(page).getByRole('button', { name: 'Drip under the basin' }).click();

  const viewer = page.getByRole('dialog', { name: 'Photo viewer' });
  await expect(viewer.getByText('1 of 2')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(viewer.getByText('2 of 2')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  const download = page.waitForEvent('download');
  await viewer.getByRole('link', { name: 'Download' }).click();
  expect((await download).suggestedFilename()).toMatch(/^JOB-\d{4}-issue-\d{4}-\d\d-\d\d\.jpg$/);
  await viewer.getByRole('button', { name: 'Edit' }).click();
  await page.getByLabel('Description').fill('Drip fixed');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(viewer.getByText('Drip fixed')).toBeVisible();
  await viewer.getByRole('button', { name: 'Compare' }).click();
  const compare = page.getByRole('dialog', { name: 'Before and after' });
  await expect(compare.getByRole('img', { name: /^Before: / })).toBeVisible();
  await expect(compare.getByRole('img', { name: 'After: New tap fitted' })).toBeVisible();
  await compare.getByRole('slider').fill('20');
  await compare.getByRole('button', { name: 'Close' }).click();

  await library(page).getByRole('button', { name: 'Drip fixed' }).click();
  await viewer.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Delete photo' }).click();
  await expect(viewer).toHaveCount(0);
  await expect.poll(() => onServer(page)).toEqual([['New tap fitted', expect.stringMatching(JOB), 'after']]);
});

test('the camera explains a blocked or missing camera and starts once it is allowed', async ({ page, context }) => {
  await newBusiness(page);
  await page.goto('/app/camera');
  await expect(page.getByRole('heading', { name: 'Camera access is blocked' })).toBeVisible();
  await expect(shutter(page)).toBeDisabled();
  await context.grantPermissions(['camera']);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(shutter(page)).toBeEnabled();
  await page.addInitScript(() => { Object.defineProperty(navigator, 'mediaDevices', { value: undefined }); });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'This browser has no live camera' })).toBeVisible();
  await expect(page.getByLabel('Use the phone’s camera app')).toBeAttached();
  await page.getByRole('button', { name: 'Choose a job' }).click();
  await expect(page.getByText('You have no open jobs.')).toBeVisible();
});

test('location is read only when asked, only suggests, and stays on the device', async ({ page, context }) => {
  await newBusiness(page);
  await addSampleData(page);
  await page.addInitScript(() => {
    const calls: string[] = [];
    Object.assign(window, { locationCalls: calls });
    for (const name of ['getCurrentPosition', 'watchPosition'] as const) { const real = Geolocation.prototype[name] as (...a: unknown[]) => number; Object.assign(Geolocation.prototype, { [name](this: Geolocation, ...a: unknown[]) { calls.push(name); return real.apply(this, a); } }); }
  });
  const calls = () => page.evaluate(() => (window as unknown as { locationCalls: string[] }).locationCalls);
  const sent: string[] = [];
  page.on('request', r => { sent.push(`${r.url()} ${r.postData() ?? ''}`); });
  await openCamera(page);
  const pick = page.getByRole('dialog', { name: 'Choose the job' });
  await page.getByRole('button', { name: 'Choose a job' }).click();
  expect(await calls()).toEqual([]);
  await pick.getByRole('button', { name: 'Suggest jobs near me' }).click();
  await expect(pick.getByText('Location is blocked for TradeGrid')).toBeVisible();

  await context.grantPermissions(['camera', 'geolocation']);
  await context.setGeolocation(BOBS_HOUSE);
  await pick.getByRole('button', { name: 'Suggest jobs near me' }).click();
  const suggested = pick.getByRole('region', { name: 'Suggested jobs' });
  await expect(suggested.getByRole('button').first()).toHaveText(JOB);
  await expect(page.getByText('No job chosen')).toBeVisible(); // still only a suggestion
  await context.setGeolocation({ ...BOBS_HOUSE, accuracy: 5000 });
  await pick.getByRole('button', { name: 'Suggest jobs near me' }).click();
  await expect(pick.getByText('too unsure of where it is')).toBeVisible();
  await expect(suggested).toHaveCount(0);
  await context.setGeolocation({ latitude: 10, longitude: 10, accuracy: 20 });
  await pick.getByRole('button', { name: 'Suggest jobs near me' }).click();
  await expect(suggested).toHaveCount(0);
  await expect(pick.getByText('None of your open jobs is close to here')).toBeVisible();
  expect(new Set(await calls())).toEqual(new Set(['getCurrentPosition']));
  expect(sent.filter(s => /43\.773|79\.257/.test(s))).toEqual([]);
  await chooseJob(page);
  await expect(page.getByText('Filing under JOB-')).toBeVisible();
});

test('photos taken without a connection wait, survive a reload, and arrive once', async ({ page, context }) => {
  await newBusiness(page);
  await addSampleData(page);
  await openCamera(page);
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Choose a job' }).click();
  await expect(page.getByText('No connection. These are the jobs')).toBeVisible();
  await chooseJob(page);
  await snap(page, 'Progress', 'No signal in the basement');
  await expect(page.getByRole('button', { name: 'Offline, 1 waiting' })).toBeVisible();
  await context.setOffline(false);
  // The first two tries fail on the server's side; the photo stays queued and is retried by itself.
  let tries = 0;
  await page.route('**/photos/*-*-*-*-*', async route => { if (route.request().method() === 'PUT' && ++tries <= 2) await route.fulfill({ status: 503, json: { error: 'Try later' } }); else await route.continue(); });
  await page.reload();
  await page.getByRole('button', { name: 'Photos on this device: 1' }).click();
  await expect(page.getByRole('dialog').getByText('Try later')).toBeVisible();
  await expect.poll(() => onServer(page), { timeout: 40_000 }).toEqual([['No signal in the basement', expect.stringMatching(JOB), 'progress']]);
  await expect(page.getByText('Everything is uploaded.')).toBeVisible();
  expect(tries).toBeGreaterThanOrEqual(3);
  await page.reload();
  await expect(shutter(page)).toBeEnabled();
  expect(await onServer(page)).toHaveLength(1);
});

test('a refused photo is kept, says why, and can be sent to another job or deleted', async ({ page }) => {
  await newBusiness(page);
  await addSampleData(page);
  await page.route('**/photos/*-*-*-*-*', route => (route.request().method() === 'PUT' && route.request().postDataBuffer()!.includes('Wrong place') && !allowed ? route.fulfill({ status: 404, json: { error: 'You no longer have access to this job' } }) : route.continue()));
  let allowed = false;
  await openCamera(page);
  await snap(page, 'Other', 'Wrong place');
  await chooseJob(page);
  await page.getByRole('button', { name: '1 need attention' }).click();
  const list = page.getByRole('dialog', { name: 'Photos on this device' });
  await expect(list.getByText('Not uploaded. You no longer have access to this job')).toBeVisible();
  allowed = true;
  await list.getByRole('button', { name: 'Choose another job' }).click();
  const pick = page.getByRole('dialog', { name: 'Choose the job' });
  await pick.getByLabel('Search your jobs').fill('drain');
  await pick.getByRole('button', { name: /Drain inspection/ }).first().click();
  await expect.poll(() => onServer(page)).toEqual([['Wrong place', expect.stringMatching(/Drain inspection/), 'other']]);
});

test('where no storage is connected, photos stay locked on this device and the next person cannot reach them', async ({ page }) => {
  await withoutStorage(page);
  const first = await newBusiness(page);
  await addSampleData(page);
  await openCamera(page);
  await expect(page.getByText('photos stay on this device only and are not backed up')).toBeVisible();
  await snap(page, 'Before', 'Secret basement photo');
  await chooseJob(page);
  await expect(page.getByRole('button', { name: '1 on this device' })).toBeVisible();
  await page.goto('/app/photos');
  await expect(page.getByText('Demonstration storage.')).toBeVisible();
  await page.getByRole('button', { name: 'Open before photo' }).click();
  await expect(page.getByRole('dialog').getByRole('img', { name: 'Secret basement photo' })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  expect(await onServer(page)).toEqual([]);

  // What is on disk is unreadable without the key: no words, and no JPEG.
  const raw = await page.evaluate(() => new Promise<{ count: number; readable: boolean }>((resolve, reject) => {
    const request = indexedDB.open('tradegrid-photos');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const tx = request.result.transaction(['photos', 'files']);
      const [photos, files] = [tx.objectStore('photos').getAll(), tx.objectStore('files').getAll()];
      tx.oncomplete = () => {
        const parts = [...photos.result.flatMap((p: { details: { data: ArrayBuffer }; thumb: { data: ArrayBuffer } }) => [p.details.data, p.thumb.data]), ...files.result.map((f: { data: ArrayBuffer }) => f.data)];
        request.result.close();
        resolve({ count: parts.length, readable: parts.some(p => { const b = new Uint8Array(p); return (b[0] === 0xff && b[1] === 0xd8) || new TextDecoder('latin1').decode(b).includes('Secret'); }) });
      };
    };
  }));
  expect(raw).toEqual({ count: 3, readable: false });

  const signOut = async () => { await page.getByRole('button', { name: /^Account: / }).click(); await page.getByRole('button', { name: 'Log out' }).last().click(); await page.waitForURL(url => !url.pathname.startsWith('/app')); };
  await signOut();
  await logIn(page, newEmail('other'));
  await onboard(page, { trade: 'Plumbing', name: 'Someone Else', plan: 'Essential' });
  await page.getByRole('button', { name: 'Create workspace' }).click();
  await heading(page, 'Someone Else');
  await page.goto('/app/photos');
  await expect(page.getByText('No photos yet')).toBeVisible();
  await expect(page.getByText('On this device (')).toHaveCount(0);
  await signOut();
  await logIn(page, first);
  await page.goto('/app/photos');
  await expect(page.getByText('On this device (1)')).toBeVisible();
});

test('a walkthrough turns photos and spoken notes into a report the person checks and approves', async ({ page, context }) => {
  await context.grantPermissions(['camera', 'microphone', 'clipboard-read', 'clipboard-write']);
  await newBusiness(page);
  await addSampleData(page);
  await page.goto('/app/jobs?q=faucet');
  await page.getByRole('link', { name: JOB }).first().click();
  await page.getByRole('tab', { name: 'Photos' }).click();
  await page.getByRole('link', { name: 'Start walkthrough' }).click();
  await expect(page.getByText('Simulated AI.')).toBeVisible();
  await page.getByRole('button', { name: 'Start walkthrough' }).click();
  await shutter(page).click();
  await page.getByRole('button', { name: 'Issue', exact: true }).click();
  await page.getByRole('button', { name: 'Record what you see' }).click();
  await expect(page.getByText('Recording. Speak now.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Keep it' })).toBeDisabled();
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: 'Stop recording' }).click();
  await expect(page.getByLabel('Your recording')).toBeVisible();
  await expect(page.getByText('Automatic transcription is simulated')).toBeVisible();
  await expect(page.getByLabel('Transcription')).toHaveValue(''); // nothing is invented
  await page.getByLabel('Transcription').fill('Rust on the shut-off valve');
  await page.getByRole('button', { name: 'Keep it' }).click();
  await page.getByRole('button', { name: 'Note only' }).click();
  await page.getByLabel('Transcription').fill('Order a new valve');
  await page.getByLabel('Goes under').selectOption('Next steps');
  await page.getByRole('button', { name: 'Keep it' }).click();
  await page.getByRole('button', { name: 'Finish' }).click();
  await expect(page.getByRole('heading', { name: 'Review what you said' })).toBeVisible();
  await page.getByRole('region', { name: 'Observation 1' }).getByLabel('Transcription').fill('Rust on the main shut-off valve');
  await page.getByRole('button', { name: 'Create report' }).click();
  await expect(page.getByLabel('Observed issues')).toHaveValue('- Rust on the main shut-off valve');
  await expect(page.getByLabel('Next steps')).toHaveValue('- Order a new valve');
  await expect(page.getByLabel('Completed work')).toHaveValue('');
  await page.getByLabel('Completed work').fill('Old tap removed');
  await expect(page.getByRole('button', { name: 'Approve report' })).toBeDisabled();
  await page.getByRole('checkbox').check();
  await expect.poll(() => onServer(page)).toHaveLength(1);
  await page.getByRole('button', { name: 'Approve report' }).click();
  await expect(page.getByRole('heading', { name: 'Report approved' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Attached photograph 1' })).toBeVisible();
  await expect(page.getByText('This is not a certified or professional inspection.')).toBeVisible();
  await page.getByRole('button', { name: 'Copy text' }).click();
  await expect(page.getByText('Report text copied.')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('Completed work\nOld tap removed');
  await page.getByRole('link', { name: 'Back to the job' }).click();
  await page.getByRole('button', { name: /Approved by/ }).click();
  const report = page.getByRole('dialog', { name: 'Walkthrough report' });
  await expect(report.getByText('Old tap removed')).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(report.getByText('Old tap removed')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Photos' })).toBeHidden();
  await expect(report.getByRole('button', { name: 'Print or save as PDF' })).toBeHidden();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 667 } });
  test('the camera, its review and the viewer keep their controls in reach', async ({ page }) => {
    await newBusiness(page);
    await addSampleData(page);
    await openCamera(page);
    const fits = async (name: string) => expect(await page.evaluate(() => document.documentElement.scrollWidth), name).toBeLessThanOrEqual(375);
    await expect(shutter(page)).toBeInViewport({ ratio: 1 });
    await fits('camera');
    await shutter(page).click();
    await expect(page.getByRole('button', { name: 'Save photo' })).toBeInViewport({ ratio: 1 });
    await fits('review');
    await page.getByRole('button', { name: 'Save photo' }).click();
    // Dialogs open over a dark screen here, and must not take its white text.
    const title = page.getByRole('heading', { name: 'Choose the job' });
    await expect(title).toHaveCSS('color', 'rgb(16, 30, 45)');
    await page.goto('/app/photos');
    await library(page).getByRole('button').first().click();
    const viewer = page.getByRole('dialog', { name: 'Photo viewer' });
    for (const name of ['Next photo', 'Compare', 'Delete']) await expect(viewer.getByRole('button', { name })).toBeInViewport({ ratio: 1 });
    await viewer.getByRole('button', { name: 'Compare' }).click();
    await fits('compare');
  });
});
