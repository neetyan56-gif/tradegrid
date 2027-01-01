import type { Page } from '@playwright/test';
import { alert, expect, heading, newBusiness, test } from './helpers';

// The full browser, still without a window: the lighter one cannot ask for the camera.
test.use({ channel: 'chromium' });

const main = (page: Page) => page.getByRole('main');
const turnOn = async (page: Page, feature: string) => { await main(page).getByRole('switch', { name: feature }).click(); await expect(page.getByText('This is a demonstration.')).toBeVisible(); };
const credits = async (page: Page) => page.evaluate(async () => { const s = await (await fetch('/api/v1/auth/session')).json(); return (await (await fetch(`/api/v1/workspaces/${s.workspaces[0].id}/dashboard`)).json()).credits; });

test('a 2 a.m. call becomes a request, and the owner makes it a job', async ({ page }) => {
  await newBusiness(page, 'Summit Plumbing');
  const before = await credits(page);
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'AI Receptionist' }).click();
  await heading(page, 'AI Receptionist');
  await expect(page.getByText('No phone rings and no number is connected.')).toBeVisible();
  await expect(page.getByLabel('Time of the call')).toHaveValue('02:00');
  await page.getByRole('button', { name: 'Start simulated call' }).click();
  const call = page.getByRole('region', { name: 'Simulated call' });
  await expect(call.getByText('On the call')).toBeVisible();
  await expect(call.getByText('Simulation', { exact: true })).toBeVisible();
  await expect(call.getByText(/automated assistant/)).toBeVisible();
  await expect(main(page).getByText('Jordan Pell')).toHaveCount(0); // not said yet
  await call.getByRole('button', { name: 'Skip to the end' }).click();
  await expect(call.getByText('Call ended')).toBeVisible();
  await expect(call.getByText('Free in your calendar:')).toBeVisible();
  await expect(main(page).getByText(/^0 credits used/)).toBeVisible();
  await page.getByRole('link', { name: 'Review and create job' }).click();
  await heading(page, 'New job');
  await expect(page.getByLabel('Job title')).toHaveValue('Burst pipes and leaks');
  await expect(page.getByLabel('Customer name')).toHaveValue('Jordan Pell');
  await expect(page.getByLabel('Street address')).toHaveValue('18 Invented Avenue');
  await expect(page.getByLabel('Priority')).toHaveValue('urgent');
  await page.getByLabel('Job title').fill('Burst pipe under sink');
  await page.getByRole('button', { name: 'Create job' }).click();
  await heading(page, 'Burst pipe under sink');
  await expect(main(page).getByText('Sample', { exact: true }).first()).toBeVisible();
  await page.goto('/app/receptionist?tab=queue');
  await expect(page.getByText('No requests are waiting')).toBeVisible();
  await page.getByRole('button', { name: 'Show decided too' }).click();
  await expect(page.getByRole('link', { name: 'Open job' })).toBeVisible();
  expect(await credits(page)).toEqual(before);
});

test('a dangerous call goes to emergency services, and settings decide who is answered', async ({ page }) => {
  await newBusiness(page);
  await page.goto('/app/receptionist');
  await page.getByRole('radio', { name: /A dangerous situation/ }).check({ force: true });
  await page.getByRole('button', { name: 'Start simulated call' }).click();
  await page.getByRole('button', { name: 'Skip to the end' }).click();
  await expect(page.getByText(/call 911 or your gas company/).first()).toBeVisible();
  await expect(main(page).getByText('Not agreed')).toBeVisible();
  await page.getByRole('link', { name: 'Review and create job' }).click();
  await expect(page.getByText(/Make sure everyone is safe/)).toBeVisible();

  await page.goto('/app/receptionist?tab=settings');
  await page.getByRole('radio', { name: /^Working mode/ }).check({ force: true });
  await expect(page.getByRole('img', { name: 'Monday: answers 9 hours' })).toBeVisible();
  await page.getByRole('button', { name: 'Add a special time' }).click();
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(main(page).getByText('Name this time window').first()).toBeVisible();
  await page.getByLabel('Name', { exact: true }).fill('Lunch');
  await page.getByLabel('Services you offer').fill('Drains\nWater heaters');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByText('Receptionist settings saved')).toBeVisible();
  await page.getByRole('button', { name: 'Try a call' }).click();
  await page.getByRole('button', { name: 'Start simulated call' }).click();
  await expect(page.getByText('The receptionist would not answer this call')).toBeVisible();
  await page.getByRole('button', { name: 'Past calls' }).click();
  await page.getByRole('button', { name: 'Read the call' }).click();
  await expect(page.getByRole('region', { name: 'Simulated call' }).getByText('I can smell gas near my furnace')).toBeVisible();
});

test('the inbox sorts messages, and the owner decides about each one', async ({ page }) => {
  await newBusiness(page);
  await page.goto('/app/inbox');
  await turnOn(page, 'AI Inbox');
  await page.getByRole('button', { name: 'Load example messages' }).click();
  const list = page.getByRole('list', { name: 'Messages' });
  await expect(list.getByRole('button')).toHaveCount(5);
  await expect(list.getByRole('button').first()).toContainText('Emergency');
  await list.getByRole('button', { name: /Robin Notreal/ }).click();
  await expect(alert(page)).toContainText('Possible electrical danger');
  await list.getByRole('button', { name: /Dana Placeholder/ }).click();
  await page.getByLabel('Reply').fill('We can be there at nine.');
  await page.getByRole('button', { name: 'Approve reply' }).click();
  await expect(page.getByText('You approved this wording. TradeGrid does not send it.')).toBeVisible();
  await page.getByRole('link', { name: 'Review and create job' }).click();
  await expect(page.getByLabel('Customer name')).toHaveValue('Dana Placeholder');
  await page.getByRole('button', { name: 'Create job' }).click();
  await heading(page, 'Burst pipes and leaks');
  await page.goto('/app/inbox');
  await page.getByRole('button', { name: 'Done (1)' }).click();
  await list.getByRole('button', { name: /Dana Placeholder/ }).click();
  await expect(page.getByRole('link', { name: 'Open job' })).toBeVisible();
  await page.getByRole('button', { name: 'Spam (1)' }).click();
  await list.getByRole('button', { name: /Rank Rocket/ }).click();
  await page.getByRole('button', { name: 'Not spam' }).click();
  await expect(page.getByRole('button', { name: 'Spam (0)' })).toBeVisible();
  await page.getByRole('button', { name: 'Check for new messages' }).click();
  await expect(page.getByText('No new messages')).toBeVisible();
});

test('Live Vision needs consent and a check, and its camera mode keeps pictures on the device', async ({ page, context }) => {
  await newBusiness(page);
  await page.goto('/app/vision');
  await turnOn(page, 'Live Vision');
  await page.getByText('Dark mark on a breaker panel').click();
  const start = page.getByRole('button', { name: 'Start demonstration' });
  await expect(start).toBeDisabled();
  await page.getByRole('checkbox', { name: /The customer agrees/ }).check();
  await start.click();
  await expect(page.getByText('Drawing, not a real video')).toBeVisible();
  await page.getByRole('button', { name: 'Describe what is visible' }).click();
  await expect(alert(page)).toContainText('call 911');
  await expect(page.getByLabel('Observation 1', { exact: true })).toHaveValue(/darker than the rest/);
  await page.getByRole('button', { name: 'Remove observation 3' }).click();
  await page.getByRole('radio', { name: /Book a visit/ }).check({ force: true });
  await expect(page.getByRole('button', { name: 'Save session' })).toBeDisabled();
  await page.getByRole('checkbox', { name: 'I checked the observations myself.' }).check();
  await page.getByRole('button', { name: 'Save session' }).click();
  await expect(main(page).getByText(/Choose emergency services as the next step/)).toBeVisible();
  await page.getByRole('radio', { name: /Send them to emergency services/ }).check({ force: true });
  await page.getByRole('button', { name: 'Save session' }).click();
  await expect(main(page).getByText(/This is not a safety inspection or a diagnosis\./)).toBeVisible();
  await page.getByRole('button', { name: 'Back to Live Vision' }).click();

  // The same screen with a real (here: test) camera. Permission is refused first.
  const sent: string[] = [];
  page.on('request', r => { if (r.method() !== 'GET') sent.push(`${r.url()} ${(r.postData() ?? '').length}`); });
  const own = async () => { await page.getByText('Your own camera').click(); await page.getByLabel('Customer', { exact: true }).fill('Test Person'); await page.getByLabel('The customer says').fill('The tap is loose.'); await page.getByRole('checkbox', { name: /The customer agrees/ }).check(); await start.click(); };
  await own();
  await expect(page.getByRole('heading', { name: 'Camera access is blocked' })).toBeVisible();
  await context.grantPermissions(['camera']);
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.getByRole('button', { name: 'Take photo' }).click();
  await expect(page.getByRole('img', { name: 'Still picture 1' })).toBeVisible();
  await expect(page.getByText('They are not analysed, uploaded or saved.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Describe what is visible' })).toHaveCount(0);
  expect(sent).toEqual([]);
  await page.getByRole('button', { name: 'End session' }).click();
  await expect(page.getByText('The camera is off')).toBeVisible();
});

test('an assisted invoice shows its sources and waits for a check', async ({ page }) => {
  await newBusiness(page);
  await page.goto('/app/jobs/new');
  await page.getByLabel('Job title').fill('Replace the tap');
  await page.getByRole('button', { name: 'New customer' }).click();
  await page.getByLabel('Customer name').fill('Pat Example');
  await page.getByLabel(/^Actual/).fill('2');
  await page.getByRole('button', { name: 'Create job' }).click();
  await page.getByRole('link', { name: 'Create invoice' }).click();
  await page.getByRole('button', { name: 'Try AI Invoice Builder' }).click();
  await expect(page.getByText('Hours recorded on the job')).toBeVisible();
  await expect(page.getByText('No materials are recorded.')).toBeVisible();
  await page.getByLabel('Rate per hour').fill('90');
  const save = page.getByRole('button', { name: 'Save draft' });
  await expect(save).toBeDisabled();
  await page.getByRole('checkbox', { name: /I checked every line/ }).check();
  await save.click();
  await expect(page.getByText('Draft saved')).toBeVisible();
  await expect(main(page).getByText('$180.00').first()).toBeVisible();
});

test('AI Intelligence tells working, simulated and missing parts apart, and samples can be cleared', async ({ page }) => {
  await newBusiness(page);
  await page.goto('/app/intelligence');
  await heading(page, 'AI Intelligence');
  for (const name of ['AI Receptionist', 'Live Vision', 'AI Inbox', 'AI Invoice Builder', 'Receipt OCR', 'AI Job Documentation']) await expect(main(page).getByRole('heading', { name })).toBeVisible();
  await expect(main(page).getByText('Nothing processed yet')).toBeVisible();
  await expect(main(page).getByText('Not connected', { exact: true })).toHaveCount(2);
  await main(page).getByRole('link', { name: 'Try a call' }).click();
  await page.getByRole('button', { name: 'Start simulated call' }).click();
  await expect(page.getByRole('region', { name: 'Simulated call' })).toBeVisible();
  await page.goto('/app/intelligence');
  await expect(page.getByRole('heading', { name: '1 request is waiting for your decision' })).toBeVisible();
  await expect(main(page).getByText('Call: Urgent call at night')).toBeVisible();
  await page.goto('/app/credits');
  await expect(main(page).getByText('Credits added for the month')).toBeVisible();
  await page.goto('/app/settings?section=sample');
  await page.getByRole('button', { name: 'Remove sample data' }).click();
  await page.getByRole('button', { name: 'Remove it' }).click();
  await expect(page.getByText('No sample data in this business')).toBeVisible();
  await page.goto('/app/intelligence');
  await expect(page.getByRole('heading', { name: 'No requests are waiting' })).toBeVisible();
});
