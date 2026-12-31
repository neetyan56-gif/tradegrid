import type { Page } from '@playwright/test';
import { addSampleData, alert, expect, heading, newBusiness, test } from './helpers';

const main = (page: Page) => page.getByRole('main');
const total = (page: Page, list: string, label: string) => page.getByLabel(list, { exact: true }).locator('div').filter({ hasText: label }).locator('dd');
const metric = (page: Page, label: string) => main(page).locator('dl > div').filter({ has: page.locator('dt', { hasText: new RegExp(`^${label}$`) }) }).locator('dd').first();

/** A job with two hours of work and one material that has a cost and a customer price. */
async function workDone(page: Page) {
  await page.goto('/app/jobs/new');
  await page.getByLabel('Job title').fill('Replace the tap');
  await page.getByRole('button', { name: 'New customer' }).click();
  await page.getByLabel('Customer name').fill('Pat Example');
  await page.getByLabel(/^Actual/).fill('2');
  await page.getByRole('button', { name: 'Create job' }).click();
  await heading(page, 'Replace the tap');
  await page.getByRole('tab', { name: 'Materials' }).click();
  await page.getByRole('button', { name: 'Add material' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Material').fill('Kitchen tap');
  await dialog.getByLabel(/^Unit cost/).fill('80');
  await dialog.getByLabel(/^Customer price/).fill('120');
  await dialog.getByRole('button', { name: 'Add material' }).click();
  await expect(main(page).getByText('Customer pays $120 each')).toBeVisible();
}

const pdfPages = async (page: Page) => (await page.pdf({ format: 'Letter' })).toString('latin1').match(/\/Type\s*\/Page\b/g)?.length;

test('an invoice goes from the job to paid, and every figure follows', async ({ page }) => {
  await newBusiness(page, 'Maple Pipes');
  await page.goto('/app/settings?section=billing');
  // A picture drawn on the spot stands in for a logo.
  const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 1200; c.height = 400; const x = c.getContext('2d')!; x.fillStyle = '#101E2D'; x.font = 'bold 200px sans-serif'; x.fillText('MAPLE', 20, 270); return c.toDataURL('image/png').split(',')[1]!; });
  await page.locator('input[type=file]').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await page.getByLabel('Email on invoices').fill('office@example.com'); // while the picture is still being prepared
  await expect(page.getByRole('img', { name: 'Your logo' })).toBeVisible();
  await expect(page.getByLabel('Email on invoices')).toHaveValue('office@example.com');
  await page.getByLabel(/^Customer rate per hour/).fill('95');
  await expect(page.getByLabel('Tax name')).toHaveCount(0); // no tax is assumed
  await page.getByRole('button', { name: 'Add a tax' }).click();
  await page.getByLabel('Tax name').fill('HST');
  await page.getByLabel('Rate (%)').fill('thirteen');
  await page.getByRole('button', { name: 'Save invoice details' }).click();
  await expect(main(page).getByText('Enter the tax rate').first()).toBeVisible();
  await page.getByLabel('Rate (%)').fill('13');
  await page.getByRole('button', { name: 'Save invoice details' }).click();
  await expect(page.getByText('Invoice details saved')).toBeVisible();

  await workDone(page);
  await page.getByRole('link', { name: 'Create invoice' }).click();
  await heading(page, 'New invoice');
  await expect(page.getByLabel('Rate per hour')).toHaveValue('95.00');
  await expect(page.getByLabel('Customer price')).toHaveValue('120.00'); // not the 80 it cost
  await expect(total(page, 'Totals', 'Total (CAD)')).toHaveText('$350.30');
  await page.getByRole('button', { name: 'Add charge' }).click();
  await page.getByLabel('Charge', { exact: true }).fill('Disposal');
  await expect(page.getByText('One line has no price yet.')).toBeVisible();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(alert(page)).toContainText('Enter an amount');
  await page.getByLabel('Amount', { exact: true }).fill('40');
  await page.getByLabel('Discount').selectOption('Percentage');
  await page.getByLabel('Percent off').fill('10');
  await expect(total(page, 'Totals', 'Total (CAD)')).toHaveText('$355.95'); // (190 + 120 + 40) - 10% + 13%
  await page.getByRole('button', { name: 'Save draft' }).click();

  await heading(page, 'INV-0001');
  const paper = page.getByRole('article', { name: 'Invoice INV-0001' });
  await expect(paper).toContainText('Draft, not yet issued');
  await expect(paper.getByRole('img', { name: 'Maple Pipes logo' })).toBeVisible();
  for (const text of ['office@example.com', 'Pat Example', 'Kitchen tap', 'Disposal', '−$35.00', '$315.00', '$40.95', '$355.95']) await expect(paper).toContainText(text);
  await page.getByRole('link', { name: 'Edit', exact: true }).click();
  await page.getByLabel('Notes and payment instructions').fill('Thank you for your business.');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(paper).toContainText('Thank you for your business.');

  await page.goto('/app');
  await expect(metric(page, 'Outstanding invoices')).toHaveText('$0'); // a draft is not owed
  await page.goBack();
  await page.getByRole('button', { name: 'Mark as sent' }).click();
  await expect(page.getByRole('dialog')).toContainText('TradeGrid does not deliver it for you.');
  await page.getByRole('dialog').getByRole('button', { name: 'Mark as sent' }).click();
  await expect(page.getByRole('link', { name: 'Edit', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Record payment' }).click();
  await page.getByRole('dialog').getByLabel(/^Amount/).fill('400');
  await page.getByRole('dialog').getByRole('button', { name: 'Record payment' }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('more than is still owed');
  await page.getByRole('dialog').getByLabel(/^Amount/).fill('100');
  await page.getByRole('dialog').getByRole('button', { name: 'Record payment' }).click();
  await expect(total(page, 'Invoice totals', 'Still owed')).toHaveText('$255.95');
  await expect(paper).toContainText('Partially paid');
  expect(await pdfPages(page)).toBe(1); // logo, addresses, items, totals, payment and notes together
  await page.goto('/app');
  await expect(metric(page, 'Outstanding invoices')).toHaveText('$255.95');
  await expect(metric(page, 'Revenue received')).toHaveText('$100');
  await expect(metric(page, 'Recorded expenses')).toHaveText('$80');

  await page.goto('/app/jobs');
  await page.getByRole('link', { name: /Replace the tap/ }).first().click();
  await page.getByRole('link', { name: 'Create invoice' }).click();
  await expect(page.getByText('This job already has an invoice')).toBeVisible();
  await page.goBack();
  await page.getByRole('tab', { name: 'Costs' }).click();
  await expect(main(page).getByText('Cannot be worked out yet')).toBeVisible();
  await expect(main(page).getByText('Nobody is assigned, so the labour cost is unknown.')).toBeVisible();
  await page.getByRole('link', { name: 'Add expense' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Category').selectOption('Labour');
  await dialog.getByLabel(/^Amount/).fill('60');
  await dialog.getByRole('button', { name: 'Add expense' }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole('link', { name: 'Replace the tap' }).first().click();
  // 315 before tax, less 80 for the tap and 60 for labour
  await expect(main(page).getByText('$175.00', { exact: true })).toBeVisible();
  await expect(main(page).getByText('55.6% of revenue')).toBeVisible();
});

test('a printed invoice is one clean page without the application around it', async ({ page }) => {
  await newBusiness(page);
  await addSampleData(page);
  await page.goto('/app/invoices?state=overdue');
  await page.getByRole('link', { name: /^SAMPLE-/ }).click();
  const paper = page.getByRole('article');
  await expect(paper).toContainText('Sample with made-up details. Not a real bill.');
  await expect(page).toHaveTitle(/^SAMPLE-\d+ \| TradeGrid$/);
  await page.emulateMedia({ media: 'print' });
  await expect(paper).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Payments' })).toBeHidden();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Print or save as PDF' })).toBeHidden();
  expect(await pdfPages(page)).toBe(1);
});

test('expenses are searched, corrected, exported and never counted twice', async ({ page }) => {
  await newBusiness(page);
  await workDone(page);
  const dialog = page.getByRole('dialog');
  await page.goto('/app/expenses?add=1');
  await dialog.getByLabel('Job', { exact: true }).selectOption({ index: 1 });
  await dialog.getByLabel('Supplier').fill('Corner Gas');
  await dialog.getByLabel(/^Amount/).fill('45.10');
  await dialog.getByLabel('Tax included').fill('5.19');
  await dialog.getByRole('button', { name: 'Add expense' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(main(page).getByText('2 expenses, $125.10 in total')).toBeVisible();

  await page.getByRole('button', { name: 'Add expense' }).click();
  await dialog.getByLabel('Job', { exact: true }).selectOption({ index: 1 });
  await dialog.getByLabel('Category').selectOption('Materials');
  await dialog.getByLabel(/^Amount/).fill('80');
  await dialog.getByRole('button', { name: 'Add expense' }).click();
  await expect(dialog.getByRole('alert')).toContainText('already recorded (Kitchen tap)');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Edit Fuel' }).click();
  await dialog.getByLabel(/^Amount/).fill('50');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(main(page).getByText('$130 in total')).toBeVisible();
  await page.getByLabel('Search expenses').fill('corner');
  await expect(main(page).getByText('1 expense, $50 in total')).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Export' }).click();
  expect((await download).suggestedFilename()).toMatch(/^expenses-\d{4}-\d\d-\d\d\.csv$/);
});

test('a receipt picture is sent as a plain JPEG, and trying again does not add the expense twice', async ({ page }) => {
  await newBusiness(page);
  await workDone(page);
  const sent: string[] = [];
  await page.route('**/expenses/*/receipt', route => { sent.push(route.request().postDataBuffer()!.subarray(0, 2).toString('hex')); return sent.length === 1 ? route.fulfill({ status: 503, json: { error: 'The receipt could not be stored.' } }) : route.continue(); }, { times: 2 });
  await page.goto('/app/expenses?add=1');
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Job', { exact: true }).selectOption({ index: 1 });
  await dialog.getByLabel(/^Amount/).fill('12');
  await dialog.getByLabel(/^Receipt picture/).setInputFiles({ name: 'receipt.png', mimeType: 'image/png', buffer: await page.screenshot() });
  await dialog.getByRole('button', { name: 'Add expense' }).click();
  await expect(dialog.getByRole('alert')).toContainText('could not be stored');
  await dialog.getByRole('button', { name: 'Try the picture again' }).click();
  await expect(dialog).toHaveCount(0);
  expect(sent).toEqual(['ffd8', 'ffd8']);
  await expect(main(page).getByText('2 expenses, $92 in total')).toBeVisible();
  const link = await page.getByRole('link', { name: 'Receipt', exact: true }).getAttribute('href');
  expect(await page.evaluate(url => fetch(url).then(async r => [r.status, r.headers.get('content-type'), (await createImageBitmap(await r.blob())).width > 0]), link!)).toEqual([200, 'image/jpeg', true]);
});

test('the receipt demonstration says so, and the owner corrects it before anything is saved', async ({ page }) => {
  await newBusiness(page);
  await workDone(page);
  await page.goto('/app/expenses/scan');
  await expect(page.getByText('This is a demonstration.')).toBeVisible();
  await page.getByRole('button', { name: 'Read faded tool rental' }).click();
  await expect(page.getByText('Hard to read. Check this against the receipt.')).toBeVisible();
  await expect(page.getByText('The items and tax add up to $96.05')).toBeVisible();
  await page.getByLabel(/^Amount/).fill('96.05');
  await expect(page.getByText('The items and tax add up to')).toHaveCount(0);
  await page.getByLabel('Job', { exact: true }).selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Add expense' }).click();
  await heading(page, 'Expenses');
  const row = page.getByRole('row', { name: /Drain camera/ });
  await expect(row).toContainText('$96.05');
  await expect(row).toContainText('Sample');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 740 } });
  test('the money pages fit', async ({ page }) => {
    await newBusiness(page);
    await addSampleData(page);
    const { id } = await page.evaluate(() => fetch('/api/v1/auth/session').then(r => r.json()).then(s => s.workspaces[0]));
    for (const path of ['/invoices/new', `/invoices/new?job=sample-${id}-job-1`, `/invoices/sample-${id}-invoice-9`, `/jobs/sample-${id}-job-9?tab=costs`, '/expenses?add=1', '/expenses/scan', '/settings?section=billing']) {
      await page.goto(`/app${path}`);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForLoadState('networkidle');
      await expect(page.getByRole('alert')).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(375);
    }
    await page.goto('/app/expenses/scan');
    await page.getByRole('button', { name: 'Read fuel' }).click();
    await expect(page.getByLabel('Supplier')).toHaveValue('Made-Up Gas Bar');
    expect(await page.evaluate(() => document.documentElement.scrollWidth), 'reading').toBeLessThanOrEqual(375);
  });
});
