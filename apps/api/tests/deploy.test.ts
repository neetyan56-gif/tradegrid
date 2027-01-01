import { describe, expect, it, vi } from 'vitest';
import { unstable_readConfig } from 'wrangler';
import { onRequest } from '../../web/deploy/gateway';

const PASSWORD = 'a-long-made-up-test-password';
const basic = (password: string, username = 'tradegrid') => ({ Authorization: `Basic ${btoa(`${username}:${password}`)}` });

async function visit(path: string, headers: Record<string, string> = {}, SITE_PASSWORD: string | undefined = PASSWORD, host = 'tradegrid-staging.pages.dev') {
  const api = vi.fn(async (_request: Request) => { const res = new Response(null, { status: 302, headers: { Location: 'https://idp.example/' } }); for (const c of ['a=b; HttpOnly', 'c=; Max-Age=0']) res.headers.append('Set-Cookie', c); return res; });
  const next = vi.fn(async () => new Response('page'));
  const res = await onRequest({ request: new Request(`https://${host}${path}`, { headers }), env: { API: { fetch: api }, SITE_PASSWORD }, next } as unknown as Parameters<typeof onRequest>[0]);
  return { res, api, next };
}

describe('site gateway', () => {
  it('stays closed when the password is missing or short', async () => {
    for (const [password, sent] of [['', ''], ['short', 'short']] as const) {
      const { res, api, next } = await visit('/api/v1/health', basic(sent), password);
      expect(res.status).toBe(503);
      expect(api).not.toHaveBeenCalled();
      expect(next).not.toHaveBeenCalled();
    }
  });
  it('asks for the password before any page, file or API call', async () => {
    for (const path of ['/', '/assets/index.js', '/api/v1/health']) for (const headers of [{}, basic('wrong'), basic(''), basic(PASSWORD, 'admin'), basic(PASSWORD.toUpperCase()), { Authorization: 'Basic %' }, { Authorization: `Bearer ${PASSWORD}` }]) {
      const { res, api, next } = await visit(path, headers);
      expect(res.status).toBe(401);
      expect(res.headers.get('WWW-Authenticate')).toContain('Basic');
      expect(api).not.toHaveBeenCalled();
      expect(next).not.toHaveBeenCalled();
    }
  });
  it('accepts a pasted space or a capitalised username instead of asking again', async () => {
    for (const headers of [basic(PASSWORD), basic(` ${PASSWORD} `), basic(PASSWORD, 'TradeGrid ')]) expect((await visit('/login', headers)).res.status).toBe(200);
    expect((await visit('/login', basic(PASSWORD), `${PASSWORD}\n`)).res.status).toBe(200);
  });
  it('refuses framing and injected scripts on every page', async () => {
    const { headers } = (await visit('/login', basic(PASSWORD))).res;
    expect(headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
    expect(headers.get('X-Frame-Options')).toBe('DENY');
  });
  it('keeps the test site out of search engines', async () => {
    expect((await visit('/', basic(PASSWORD))).res.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
  });
  it('keeps camera, microphone and location to its own pages', async () => {
    const { headers } = (await visit('/app/photos', basic(PASSWORD))).res;
    expect(headers.get('Permissions-Policy')).toBe('camera=(self), microphone=(self), geolocation=(self)');
    expect(headers.get('Content-Security-Policy')).toMatch(/img-src 'self' data: blob:;/);
  });
  it('moves a deployment address to the main one, where sign-in works, before asking for a password', async () => {
    const { res, api, next } = await visit('/login?error=failed', {}, PASSWORD, 'abc12345.tradegrid-staging.pages.dev');
    expect([res.status, res.headers.get('Location'), res.headers.get('WWW-Authenticate')]).toEqual([302, 'https://tradegrid-staging.pages.dev/login?error=failed', null]);
    expect(api).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });
  it('sends only /api to the Worker, without the password, and passes redirects and cookies back', async () => {
    const { res, api, next } = await visit('/api/v1/auth/login?signup=1', { ...basic(PASSWORD), Cookie: 'c=d', 'CF-Connecting-IP': '192.0.2.1' });
    const sent = api.mock.calls[0]![0];
    expect(sent.url).toBe('https://tradegrid-staging.pages.dev/api/v1/auth/login?signup=1');
    expect(sent.redirect).toBe('manual');
    expect(Object.fromEntries(sent.headers)).toEqual({ cookie: 'c=d', 'cf-connecting-ip': '192.0.2.1' });
    expect([res.status, res.headers.get('Location'), (res.headers as unknown as { getSetCookie(): string[] }).getSetCookie()]).toEqual([302, 'https://idp.example/', ['a=b; HttpOnly', 'c=; Max-Age=0']]);
    expect(next).not.toHaveBeenCalled();
    expect(await (await visit('/apiary', basic(PASSWORD))).res.text()).toBe('page');
  });
});

describe('deployment config', () => {
  const read = (env?: string) => unstable_readConfig({ config: 'wrangler.jsonc', env });
  it('never enables demo sign-in or a public API address', () => {
    expect(read().vars).not.toHaveProperty('AUTH_MODE');
    for (const env of ['staging', 'production']) {
      const config = read(env);
      expect(config).toMatchObject({ name: `tradegrid-api-${env}`, workers_dev: false, preview_urls: false, vars: { APP_ORIGIN: `https://tradegrid-${env}.pages.dev`, AUTH_MODE: 'oidc' } });
      expect(config.routes ?? []).toEqual([]);
      const site = unstable_readConfig({ config: `../web/deploy/${env}/wrangler.jsonc` });
      expect(site).toMatchObject({ name: `tradegrid-${env}`, services: [{ binding: 'API', service: config.name }] });
    }
  });
  it('has photo storage only on a developer’s computer until the founder approves a bucket', () => {
    expect(read().r2_buckets.map(b => b.bucket_name)).toEqual(['tradegrid-photos-local']);
    for (const env of ['staging', 'production']) expect(read(env).r2_buckets).toEqual([]);
  });
  it('gives every environment its own database and rate limiter', () => {
    const all = [read(), read('staging'), read('production')];
    expect(new Set(all.map(c => c.d1_databases[0]!.database_id)).size).toBe(3);
    expect(new Set(all.map(c => c.ratelimits[0]!.namespace_id)).size).toBe(3);
  });
});
