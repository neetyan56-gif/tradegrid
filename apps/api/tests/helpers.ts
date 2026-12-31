import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { getPlatformProxy } from 'wrangler';
import app from '../src/index';
import type { Env } from '../src/env';

export const ORIGIN = 'http://localhost:5173';
type Bindings = Env['Bindings'];
// Run through Node: Windows cannot spawn pnpm or wrangler, which are .cmd launchers there.
export const WRANGLER = join(dirname(createRequire(import.meta.url).resolve('wrangler/package.json')), 'bin', 'wrangler.js');

/** Real local D1 in a throwaway folder, migrated by the same command developers run. */
export async function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'tradegrid-'));
  // Windows releases the database files a moment after the runtime stops, hence the retries.
  const removeDir = () => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  try {
    execFileSync(process.execPath, [WRANGLER, 'd1', 'migrations', 'apply', 'DB', '--local', '--persist-to', dir], { env: { ...process.env, CI: 'true' }, stdio: 'pipe' });
    const proxy = await getPlatformProxy<{ DB: D1Database; PHOTOS: R2Bucket; AUTH_LIMITER: RateLimit }>({ persist: { path: join(dir, 'v3') } });
    const env: Bindings = { DB: proxy.env.DB, PHOTOS: proxy.env.PHOTOS, APP_ORIGIN: ORIGIN, AUTH_MODE: 'demo' };
    return { env, limiter: proxy.env.AUTH_LIMITER, close: async () => { await proxy.dispose(); removeDir(); } };
  } catch (error) {
    removeDir();
    throw error;
  }
}
export const cookieOf = (res: Response) => (res.headers as unknown as { getSetCookie(): string[] }).getSetCookie().map(c => c.split(';')[0]).join('; ');
export const send = (env: Bindings, path: string, opts: { cookie?: string; body?: unknown; method?: string; origin?: string } = {}) =>
  app.request(`/api/v1${path}`, {
    method: opts.method ?? (opts.body === undefined ? 'GET' : 'POST'),
    headers: { 'Content-Type': 'application/json', Origin: opts.origin ?? ORIGIN, ...(opts.cookie ? { Cookie: opts.cookie } : {}) },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  }, env);
export async function register(env: Bindings, displayName: string) {
  const res = await send(env, '/auth/demo/register', { body: { displayName } });
  const cookie = cookieOf(res);
  const { user } = await (await send(env, '/auth/session', { cookie })).json() as { user: { id: string } };
  return { cookie, id: user.id };
}
export const business = { name: 'Sample Plumbing Co', tradeId: 'plumbing', serviceArea: 'Toronto', timezone: 'America/Toronto', currency: 'CAD', teamSize: 3, monthlyJobs: 5, planId: 'free', featureIds: ['invoice', 'receipt'] };
export async function createWorkspace(env: Bindings, cookie: string, overrides: Partial<typeof business> = {}) {
  const res = await send(env, '/workspaces', { cookie, body: { ...business, ...overrides } });
  return (await res.json() as { workspaceId: string }).workspaceId;
}

const MONEY_FIELD = /cents|price|cost|revenue|profit|wage|hourly|salary|expense|invoice|payment|money/i;
const MONEY_TEXT = /cents|price|cost|revenue|profit|wage|hourly|salary|expense/i;
// Generated ids and times contain any digits by chance, so they are never read as amounts.
const GENERATED = /[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}|\d{4}-\d\d-\d\d([T ]\d\d:\d\d:\d\d(\.\d+)?Z?)?/gi;
/**
 * Lists every place in a parsed API answer that gives away private money: a money field, a private amount, or text about money.
 * `money` and `costs` may be present only as null, which is how the API says "not for you".
 */
export function financialLeaks(value: unknown, amounts: number[], path = '$'): string[] {
  if (typeof value === 'number') return amounts.includes(value) ? [`${path} is a private amount`] : [];
  if (typeof value === 'string') {
    const text = value.replace(GENERATED, ' ');
    const numbers = (text.replace(/(?<=\d),(?=\d{3})/g, '').match(/\d+(\.\d+)?/g) ?? []).map(Number);
    return [...(numbers.some(n => amounts.includes(n)) ? [`${path} contains a private amount`] : []), ...(MONEY_TEXT.test(text) ? [`${path} mentions money`] : [])];
  }
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([key, child]) => [
    ...(MONEY_FIELD.test(key) && !(child === null && ['money', 'costs'].includes(key)) ? [`${path}.${key} is a money field`] : []),
    ...financialLeaks(child, amounts, `${path}.${key}`),
  ]);
}
