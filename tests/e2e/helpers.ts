import { randomUUID } from 'node:crypto';
import { expect, test as base, type Page } from '@playwright/test';

export const SITE = { username: 'tradegrid', password: 'made-up-site-password-for-tests' };
export const DEPLOYMENT = 'https://abc12345.tradegrid-staging.pages.dev';
/** Every test is a different visitor, so the sign-in limit per address does not mix them up. */
export const test = base.extend({
  httpCredentials: SITE,
  extraHTTPHeaders: async ({}, use) => { await use({ 'CF-Connecting-IP': `2001:db8::${randomUUID().slice(0, 4)}:${randomUUID().slice(0, 4)}` }); },
});
export { expect };

export const newEmail = (kind = 'owner') => `${kind}-${randomUUID().slice(0, 8)}@example.com`;
export const alert = (page: Page) => page.getByRole('alert');
/** Types the email on the stand-in provider's page. */
export async function provider(page: Page, email: string) {
  await expect(page.getByRole('heading', { name: 'Mock provider' })).toBeVisible();
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Sign in' }).click();
}
export async function logIn(page: Page, email: string) {
  await page.goto('/login');
  await page.getByRole('link', { name: 'Continue to log in' }).click();
  await provider(page, email);
}
export async function newBusiness(page: Page, name = 'Sample Pipes') {
  const email = newEmail();
  await logIn(page, email);
  await onboard(page, { trade: 'Plumbing', name, features: ['AI Receptionist'], plan: 'Essential' });
  await page.getByRole('button', { name: 'Create workspace' }).click();
  await heading(page, name);
  return email;
}
export async function addSampleData(page: Page) {
  await page.goto('/app/settings?section=sample');
  await page.getByRole('button', { name: 'Add sample data' }).click();
  await page.getByRole('button', { name: 'Add it' }).click();
  await expect(page.getByText('10 sample jobs in this business')).toBeVisible();
}
export const next = (page: Page) => page.getByRole('button', { name: 'Continue' }).click();
export const heading = (page: Page, name: string) => expect(page.getByRole('heading', { level: 1, name })).toBeVisible();

export async function onboard(page: Page, o: { trade: string; name: string; team?: number; features?: string[]; plan?: string }) {
  await page.getByText(o.trade, { exact: true }).click();
  await next(page);
  await page.getByLabel('Business name').fill(o.name);
  await next(page);
  if (o.team) await page.getByLabel('People who need access').fill(String(o.team));
  await next(page);
  for (const feature of o.features ?? []) await page.getByRole('checkbox', { name: feature }).check();
  await next(page);
  if (o.plan) await page.getByRole('radio', { name: o.plan }).check({ force: true });
  await next(page);
  await heading(page, 'Ready to create your workspace');
}

/** The owner's side of an invitation. Returns the link they would copy. */
export async function invite(owner: Page, name: string, email: string, role = 'Employee') {
  await owner.goto('/app/team');
  await owner.getByRole('button', { name: 'Invite employee' }).click();
  const dialog = owner.getByRole('dialog');
  await dialog.getByLabel('Full name').fill(name);
  await dialog.getByLabel('Email').fill(email);
  await dialog.getByLabel('Role').selectOption(role);
  await dialog.getByRole('button', { name: /Create link/ }).click();
  const link = await dialog.getByLabel('Invitation link').inputValue();
  await dialog.getByRole('button', { name: 'Done' }).click();
  return link;
}
/** The invited person's side, in their own browser: open the link, log in, accept. */
export async function join(page: Page, link: string, email: string) {
  await page.goto(link);
  await page.getByRole('link', { name: 'Log in to continue' }).click();
  await page.getByRole('link', { name: 'Continue to log in' }).click();
  await provider(page, email);
  await page.getByRole('button', { name: 'Join the team' }).click();
}
