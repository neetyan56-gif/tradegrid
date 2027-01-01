import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { sign } from 'hono/jwt';
import app from '../src/index';
import { cookieOf, ORIGIN, register, send, setup } from './helpers';

let t: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => { t = await setup(); });
afterAll(() => t?.close()); // t is unset when setup fails; its own error is the one to show

describe('demo sessions', () => {
  it('registers, stores only a token hash, and revokes on logout', async () => {
    const { cookie } = await register(t.env, 'Demo Owner');
    const token = cookie.split('=')[1]!;
    const { results } = await t.env.DB.prepare('SELECT token_hash FROM sessions').all<{ token_hash: string }>();
    expect(results.every(r => r.token_hash !== token)).toBe(true);
    expect((await send(t.env, '/auth/logout', { cookie, method: 'POST' })).status).toBe(200);
    expect(await (await send(t.env, '/auth/session', { cookie })).json()).toMatchObject({ user: null, workspaces: [] });
    expect((await send(t.env, '/workspaces', { cookie, body: {} })).status).toBe(401);
  });
  it('sets an HttpOnly SameSite cookie', async () => {
    const res = await send(t.env, '/auth/demo/register', { body: { displayName: 'Demo' } });
    expect(res.headers.get('set-cookie')).toMatch(/HttpOnly.*SameSite=Lax/);
  });
  it('rejects expired sessions and disabled users', async () => {
    const a = await register(t.env, 'Expired');
    await t.env.DB.prepare("UPDATE sessions SET expires_at = '2020-01-01T00:00:00.000Z' WHERE user_id = ?").bind(a.id).run();
    expect((await send(t.env, '/workspaces', { ...a, body: {} })).status).toBe(401);
    const b = await register(t.env, 'Disabled');
    await t.env.DB.prepare('UPDATE users SET disabled_at = CURRENT_TIMESTAMP WHERE id = ?').bind(b.id).run();
    expect((await send(t.env, '/workspaces', { ...b, body: {} })).status).toBe(401);
  });
  it('cannot run in production, even when AUTH_MODE is demo', async () => {
    const { cookie, id } = await register(t.env, 'Leaked demo');
    const prod = 'https://app.example.com';
    const cases = [
      { host: prod, env: t.env }, // deployed with the local config
      { host: prod, env: { ...t.env, APP_ORIGIN: prod } }, // deployed with only the origin fixed
      { host: 'http://localhost', env: { ...t.env, APP_ORIGIN: prod } }, // forged Host header
      { host: 'http://localhost', env: { ...t.env, AUTH_MODE: undefined } }, // the committed config
    ];
    for (const { host, env } of cases) {
      const call = (path: string, body?: object) => app.request(`${host}/api/v1/auth${path}`, { method: body ? 'POST' : 'GET', headers: { Origin: env.APP_ORIGIN, Cookie: cookie, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }, env);
      expect((await call('/demo/accounts')).status).toBe(404);
      expect((await call('/demo/register', { displayName: 'x' })).status).toBe(404);
      expect((await call('/demo/login', { userId: id })).status).toBe(404);
      expect(await (await call('/session')).json()).toMatchObject({ mode: 'unconfigured', user: null });
    }
  });
  it('refuses cross-origin state changes', async () => {
    expect((await send(t.env, '/auth/demo/register', { body: { displayName: 'x' }, origin: 'https://evil.example' })).status).toBe(403);
  });
});

describe('managed provider (OpenID Connect)', () => {
  const issuer = 'https://idp.example/';
  const oidc = (overrides = {}) => ({ ...t.env, AUTH_MODE: 'oidc', OIDC_ISSUER: issuer, OIDC_CLIENT_ID: 'client', OIDC_CLIENT_SECRET: 'test-only', AUTH_LIMITER: { limit: async () => ({ success: true }) }, ...overrides });
  beforeEach(() => { for (const method of ['error', 'log'] as const) vi.spyOn(console, method).mockImplementation(() => {}); });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  type Tamper = { state?: string; foreignKey?: boolean; tokenError?: object; iss?: string; env?: object };
  /** Starts a sign-in and returns a function that finishes it, so tests can overlap or repeat attempts. */
  async function begin(claims: Record<string, unknown> = {}, tamper: Tamper = {}) {
    const env = oidc(tamper.env);
    const newKey = () => crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']) as Promise<CryptoKeyPair>;
    const key = await newKey();
    const jwk = async (k: CryptoKey) => ({ ...(await crypto.subtle.exportKey('jwk', k) as JsonWebKey), kid: 'k1', alg: 'RS256' });
    const signingKey = await jwk((tamper.foreignKey ? await newKey() : key).privateKey);
    let nonce = '';
    vi.stubGlobal('fetch', async (url: string | URL | Request) => {
      const path = new URL(String(url)).pathname;
      if (path.endsWith('openid-configuration')) return Response.json({ issuer, authorization_endpoint: `${issuer}authorize`, token_endpoint: `${issuer}token`, jwks_uri: `${issuer}jwks`, end_session_endpoint: `${issuer}logout` });
      if (path === '/jwks') return Response.json({ keys: [await jwk(key.publicKey)] });
      if (tamper.tokenError) return Response.json(tamper.tokenError, { status: 401 });
      const now = Math.floor(Date.now() / 1000);
      return Response.json({ id_token: await sign({ iss: issuer, aud: 'client', sub: 'user-1', email: 'Owner@Example.invalid', email_verified: true, name: 'Owner', nonce, iat: now, exp: now + 60, ...claims }, signingKey as never, 'RS256') });
    });
    const start = await send(env, '/auth/login');
    const params = new URL(start.headers.get('location')!).searchParams;
    nonce = params.get('nonce')!;
    const query = new URLSearchParams({ code: 'abc', state: tamper.state ?? params.get('state')!, ...(tamper.iss && { iss: tamper.iss }) });
    return { params, cookie: cookieOf(start), finish: (cookie = cookieOf(start)) => send(env, `/auth/callback?${query}`, { cookie }) };
  }
  const signIn = async (claims?: Record<string, unknown>, tamper?: Tamper) => (await begin(claims, tamper)).finish();
  const errorOf = (res: Response) => new URL(res.headers.get('location')!).searchParams.get('error');
  const logged = () => vi.mocked(console.error).mock.calls.map(([line]) => JSON.parse(line as string) as { event: string; ref: string; code: string; reason: string });
  const reasons = () => logged().map(l => l.reason);
  const sessionUser = async (res: Response) => (await (await send(oidc(), '/auth/session', { cookie: cookieOf(res) })).json() as { user: { id: string; email: string } | null }).user;
  const succeeded = 'no_session'; // the page forwards anyone who has a session, so this only shows if the cookie was lost

  it('asks the provider for exactly the approved request', async () => {
    const { params, cookie } = await begin();
    const flow = JSON.parse(decodeURIComponent(cookie.slice(cookie.indexOf('=') + 1))) as { verifier: string; state: string };
    const challenge = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(flow.verifier))).toString('base64url');
    expect(Object.fromEntries(params)).toEqual({ response_type: 'code', client_id: 'client', redirect_uri: `${ORIGIN}/api/v1/auth/callback`, scope: 'openid email profile', state: flow.state, nonce: expect.any(String), code_challenge: challenge, code_challenge_method: 'S256' });
    expect(cookie).not.toContain(challenge);
    const other = await begin();
    for (const key of ['state', 'nonce', 'code_challenge']) expect(other.params.get(key)).not.toBe(params.get(key));
  });
  it('signs in, reuses the same user on return, and logs out at the provider too', async () => {
    const first = await signIn();
    expect(errorOf(first)).toBe(succeeded);
    const user = (await sessionUser(first))!;
    expect(user.email).toBe('owner@example.invalid');
    const again = await signIn();
    expect((await sessionUser(again))!.id).toBe(user.id);
    expect(cookieOf(again)).not.toBe(cookieOf(first)); // a fresh session every time
    const out = await send(oidc(), '/auth/logout', { cookie: cookieOf(again), method: 'POST' });
    expect((await out.json() as { redirectTo: string }).redirectTo).toContain(`${issuer}logout?client_id=client`);
    expect(await sessionUser(again)).toBeNull();
  });
  it('uses locked-down cookies on the deployed site', async () => {
    const env = { APP_ORIGIN: 'https://app.example' };
    const start = await begin({ sub: 'secure', email: 'secure@example.invalid' }, { env });
    expect(start.cookie).toMatch(/^__Host-tg_oidc_/);
    const done = await start.finish();
    const cookies = (done.headers as unknown as { getSetCookie(): string[] }).getSetCookie();
    expect(cookies).toHaveLength(2); // the attempt is cleared and the session is set
    expect(cookies[0]).toMatch(/^__Host-tg_oidc_[\w-]{12}=; Max-Age=0; Path=\/; HttpOnly; Secure; SameSite=Lax$/);
    expect(cookies[1]).toMatch(/^__Host-tg_session=[\w-]{43}; Max-Age=604800; Path=\/; HttpOnly; Secure; SameSite=Lax$/);
  });
  it('repairs pasted spaces and a missing final slash in the settings', async () => {
    const env = { OIDC_ISSUER: ` ${issuer.slice(0, -1)}\r\n`, OIDC_CLIENT_ID: 'client\n', OIDC_CLIENT_SECRET: ' test-only ' };
    const res = await signIn({ sub: 'user-1' }, { env });
    expect(errorOf(res)).toBe(succeeded);
    expect((await sessionUser(res))!.email).toBe('owner@example.invalid'); // same person as with the exact settings
  });
  it('keeps two attempts in one browser apart', async () => {
    const first = await begin();
    const second = await begin();
    const both = `${first.cookie}; ${second.cookie}`;
    expect(errorOf(await second.finish(both))).toBe(succeeded);
    // The first uses the second's stubbed provider, so its nonce is refused, but its own cookie is still found.
    expect(errorOf(await first.finish(both))).toBe('token_invalid');
  });
  it('clears old attempts instead of letting cookies pile up', async () => {
    await begin();
    const cookie = ['a', 'b', 'c', 'd', 'e'].map(n => `tg_oidc_${n}=1`).join('; ');
    const cleared = (await send(oidc(), '/auth/login', { cookie })).headers as unknown as { getSetCookie(): string[] };
    expect(cleared.getSetCookie().filter(c => c.includes('Max-Age=0')).map(c => c.split('=')[0])).toEqual(['tg_oidc_a', 'tg_oidc_b']);
  });
  it('makes the provider ask again when retrying after a failure', async () => {
    await begin();
    const prompt = async (path: string) => new URL((await send(oidc(), path)).headers.get('location')!).searchParams.get('prompt');
    expect(await prompt('/auth/login?retry=1')).toBe('login');
    expect(await prompt('/auth/login')).toBeNull();
  });
  it('creates one user when the first two callbacks arrive together', async () => {
    const claims = { sub: 'racer', email: 'racer@example.invalid' };
    const attempt = await begin(claims);
    const results = await Promise.all([attempt.finish(), attempt.finish()]);
    expect(results.map(errorOf)).toEqual([succeeded, succeeded]);
    const { n } = (await t.env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE email_normalized = 'racer@example.invalid'").first<{ n: number }>())!;
    expect(n).toBe(1);
  });
  it('refuses a callback that is repeated without its one-time cookie', async () => {
    const attempt = await begin();
    const done = await attempt.finish();
    expect(errorOf(await attempt.finish(cookieOf(done)))).toBe('state_missing');
  });
  it('rejects bad state, nonce, audience, issuer, expiry and signature', async () => {
    expect(errorOf(await signIn({}, { state: 'wrong' }))).toBe('state_missing');
    const { params, cookie } = await begin();
    const forged = params.get('state')!.slice(0, 12) + 'x'.repeat(31); // finds the cookie, but is not the state inside it
    expect(errorOf(await send(oidc(), `/auth/callback?code=abc&state=${forged}`, { cookie }))).toBe('state_mismatch');
    expect(errorOf(await signIn({}, { iss: 'https://evil.example/' }))).toBe('state_mismatch');
    for (const claims of [{ nonce: 'x' }, { aud: 'other' }, { iss: 'https://evil.example/' }, { exp: 1 }, { exp: undefined }, { azp: 'other' }]) expect(errorOf(await signIn(claims)), JSON.stringify(claims)).toBe('token_invalid');
    expect(errorOf(await signIn({}, { foreignKey: true }))).toBe('token_invalid');
  });
  it('names a missing claim without logging its value', async () => {
    expect(errorOf(await signIn({ email: 'not-an-email', email_verified: undefined }))).toBe('token_invalid');
    expect(reasons()).toEqual(['ID token claims missing or wrong: email, email_verified']);
  });
  it('rejects unverified email, disabled users, and never links identities by email', async () => {
    expect(errorOf(await signIn({ sub: 'user-2', email_verified: false }))).toBe('unverified');
    expect(errorOf(await signIn({ sub: 'user-3' }))).toBe('email_in_use');
    expect(errorOf(await signIn({ sub: 'user-4', email: 'off@example.invalid' }))).toBe(succeeded);
    await t.env.DB.prepare("UPDATE users SET disabled_at = CURRENT_TIMESTAMP WHERE email_normalized = 'off@example.invalid'").run();
    expect(errorOf(await signIn({ sub: 'user-4', email: 'off@example.invalid' }))).toBe('disabled');
  });
  it('does not accept demo sessions or demo routes', async () => {
    const { cookie } = await register(t.env, 'Demo');
    expect(await (await send(oidc(), '/auth/session', { cookie })).json()).toMatchObject({ mode: 'oidc', user: null });
    expect((await send(oidc(), '/auth/demo/accounts')).status).toBe(404);
  });
  it('fails closed when the provider is not configured, and logs which setting is missing', async () => {
    for (const missing of [{ OIDC_CLIENT_SECRET: undefined }, { OIDC_CLIENT_ID: '  ' }, { AUTH_LIMITER: undefined }, { APP_ORIGIN: 'http://app.example.com' }]) {
      const env = oidc(missing);
      expect(errorOf(await send(env, '/auth/login'))).toBe('unconfigured');
      expect(await (await send(env, '/auth/session')).json()).toMatchObject({ mode: 'unconfigured' });
    }
    expect(reasons()).toEqual(['not set: OIDC_CLIENT_SECRET', 'not set: OIDC_CLIENT_ID', 'not set: AUTH_LIMITER', 'AUTH_MODE is not oidc, or APP_ORIGIN is not https']);
  });
  it('returns to the login page when the provider is unreachable', async () => {
    vi.stubGlobal('fetch', async () => { throw new Error('offline'); });
    expect(errorOf(await send(oidc(), '/auth/login'))).toBe('provider_unavailable');
    expect(reasons()).toEqual(['provider discovery returned no response']);
  });
  it('gives up on a provider that never answers', async () => {
    const limit = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => AbortSignal.abort(new DOMException('too slow', 'TimeoutError')));
    vi.stubGlobal('fetch', (_: string, init?: RequestInit) => new Promise((_, reject) => { if (init?.signal?.aborted) reject(init.signal.reason as Error); }));
    expect(errorOf(await send(oidc(), '/auth/login'))).toBe('provider_unavailable');
    expect(limit).toHaveBeenCalledWith(10_000);
    limit.mockRestore();
  });
  it('says so when the issuer is wrong, instead of blaming the password', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ issuer: 'https://other.example/', authorization_endpoint: `${issuer}a`, token_endpoint: `${issuer}t`, jwks_uri: `${issuer}j` }));
    for (const OIDC_ISSUER of [issuer, 'idp.example', 'http://idp.example/']) expect(errorOf(await send(oidc({ OIDC_ISSUER }), '/auth/login'))).toBe('issuer_invalid');
    vi.stubGlobal('fetch', async () => new Response('<html>'));
    expect(errorOf(await send(oidc(), '/auth/login'))).toBe('issuer_invalid');
  });
  it('blames a wrong client ID or secret on the setup, as Auth0 reports it', async () => {
    // Auth0's real answer to a wrong client, checked against the staging tenant.
    expect(errorOf(await signIn({}, { tokenError: { error: 'access_denied', error_description: 'Unauthorized' } }))).toBe('client_invalid');
    expect(errorOf(await signIn({}, { tokenError: { error: 'invalid_grant' } }))).toBe('token_exchange');
    expect(errorOf(await signIn({}, { tokenError: { error: 'Owner@Example.invalid abc' } }))).toBe('token_exchange');
    expect(reasons()).toEqual(['token exchange returned 401 access_denied', 'token exchange returned 401 invalid_grant', 'token exchange returned 401 unknown']);
  });
  it('reports a refusal by the provider and a missing code', async () => {
    const { cookie, params } = await begin();
    const state = params.get('state');
    expect(errorOf(await send(oidc(), `/auth/callback?error=access_denied&error_description=private&state=${state}`, { cookie }))).toBe('refused');
    expect(errorOf(await send(oidc(), `/auth/callback?state=${state}`, { cookie }))).toBe('code_missing');
    expect(reasons()).toEqual(['provider answered access_denied', 'callback had no code']);
  });
  it('sends people back to login when the database fails, naming only the table', async () => {
    const broken = (pattern: RegExp) => ({ prepare: (query: string) => { if (pattern.test(query)) throw new Error("D1_ERROR: no such table: thing at offset 5, params: owner@example.invalid"); return t.env.DB.prepare(query); }, batch: t.env.DB.batch.bind(t.env.DB) });
    expect(errorOf(await signIn({}, { env: { DB: broken(/auth_identities/) } }))).toBe('storage');
    expect(errorOf(await signIn({}, { env: { DB: broken(/INTO sessions/) } }))).toBe('session');
    expect(reasons()).toEqual(['database: no such table: thing', 'database: no such table: thing']);
  });
  it('ties one attempt together with a reference and never logs anything private', async () => {
    const attempt = await begin({}, { tokenError: { error: 'invalid_grant', error_description: 'test-only' } });
    const ref = new URL((await attempt.finish()).headers.get('location')!).searchParams.get('ref');
    expect(ref).toMatch(/^[0-9a-f]{8}$/);
    const lines = [...vi.mocked(console.log).mock.calls, ...vi.mocked(console.error).mock.calls].map(call => call.join(' '));
    expect(lines.map(l => (JSON.parse(l) as { event: string; ref: string })).map(l => [l.event, l.ref])).toEqual([['sign_in_started', ref], ['sign_in_failed', ref]]);
    await signIn();
    const logged = [...vi.mocked(console.log).mock.calls, ...vi.mocked(console.error).mock.calls].map(call => JSON.parse(call.join(' ')) as { ref: string });
    for (const line of logged) expect(line.ref).toMatch(/^[0-9a-f]{8}$/);
    // The reference is random hex, which can spell "abc" by chance.
    const all = JSON.stringify(logged.map(line => ({ ...line, ref: '' })));
    for (const secret of ['test-only', 'abc', 'client"', attempt.params.get('state')!, attempt.params.get('nonce')!, '@']) expect(all.toLowerCase()).not.toContain(secret.toLowerCase());
  });
  it('limits sign-in attempts per address using the configured limiter', async () => {
    const env = oidc({ AUTH_LIMITER: t.limiter });
    const attempt = async (ip: string) => errorOf(await app.request('/api/v1/auth/callback', { headers: { 'CF-Connecting-IP': ip } }, env));
    // 62 attempts: even if the 60-second window rolls over midway, one window sees more than 30.
    const results: (string | null)[] = [];
    for (let i = 0; i < 62; i++) results.push(await attempt('192.0.2.1'));
    expect(results.slice(0, 30)).not.toContain('rate_limited');
    expect(results).toContain('rate_limited');
    expect(await attempt('192.0.2.2')).toBe('state_missing');
  });
});
