import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { sign } from 'hono/jwt';
import app from '../src/index';
import { cookieOf, ORIGIN, register, send, setup } from './helpers';

let t: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => { t = await setup(); }, 60_000);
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
  const oidc = () => ({ ...t.env, AUTH_MODE: 'oidc', OIDC_ISSUER: issuer, OIDC_CLIENT_ID: 'client', OIDC_CLIENT_SECRET: 'test-only', AUTH_LIMITER: { limit: async () => ({ success: true }) } });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  async function signIn(claims: Record<string, unknown> = {}, tamper: { state?: string; foreignKey?: boolean; tokenError?: object } = {}) {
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
    const start = await send(oidc(), '/auth/login');
    const params = new URL(start.headers.get('location')!).searchParams;
    expect(params.get('code_challenge_method')).toBe('S256');
    nonce = params.get('nonce')!;
    return send(oidc(), `/auth/callback?code=abc&state=${tamper.state ?? params.get('state')}`, { cookie: cookieOf(start) });
  }
  const logged = () => vi.mocked(console.error).mock.calls.map(call => call.join(' '));
  beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); });
  const errorOf = (res: Response) => new URL(res.headers.get('location')!).searchParams.get('error');

  it('signs in and reuses the same user on return', async () => {
    const first = await signIn();
    expect(first.headers.get('location')).toBe(`${ORIGIN}/login?error=no_session`); // the page forwards anyone who has a session
    const session = async (res: Response) => (await send(oidc(), '/auth/session', { cookie: cookieOf(res) })).json() as Promise<{ user: { id: string; email: string } }>;
    const user = (await session(first)).user;
    expect(user.email).toBe('owner@example.invalid');
    const again = await signIn();
    expect((await session(again)).user.id).toBe(user.id);
    const out = await send(oidc(), '/auth/logout', { cookie: cookieOf(again), method: 'POST' });
    expect((await out.json() as { redirectTo: string }).redirectTo).toContain(`${issuer}logout?client_id=client`);
  });
  it('rejects bad state, nonce, audience, issuer, expiry and signature', async () => {
    expect(errorOf(await signIn({}, { state: 'wrong' }))).toBe('expired');
    for (const claims of [{ nonce: 'x' }, { aud: 'other' }, { iss: 'https://evil.example/' }, { exp: 1 }, { azp: 'other' }]) expect(errorOf(await signIn(claims))).toBe('failed');
    expect(errorOf(await signIn({}, { foreignKey: true }))).toBe('failed');
  });
  it('rejects unverified email and never links identities by email', async () => {
    expect(errorOf(await signIn({ sub: 'user-2', email_verified: false }))).toBe('unverified');
    expect(errorOf(await signIn({ sub: 'user-3' }))).toBe('email_in_use');
  });
  it('does not accept demo sessions or demo routes', async () => {
    const { cookie } = await register(t.env, 'Demo');
    expect(await (await send(oidc(), '/auth/session', { cookie })).json()).toMatchObject({ mode: 'oidc', user: null });
    expect((await send(oidc(), '/auth/demo/accounts')).status).toBe(404);
  });
  it('fails closed when the provider is not configured', async () => {
    for (const missing of [{ OIDC_CLIENT_SECRET: undefined }, { AUTH_LIMITER: undefined }, { APP_ORIGIN: 'http://app.example.com' }]) {
      const env = { ...oidc(), ...missing };
      expect(new URL((await send(env, '/auth/login')).headers.get('location')!).searchParams.get('error')).toBe('unconfigured');
      expect(await (await send(env, '/auth/session')).json()).toMatchObject({ mode: 'unconfigured' });
    }
  });
  it('returns to the login page when the provider is unreachable', async () => {
    vi.stubGlobal('fetch', async () => { throw new Error('offline'); });
    expect(errorOf(await send(oidc(), '/auth/login'))).toBe('unavailable');
    expect(logged()).toEqual(['Sign-in failed: provider discovery returned no response']);
  });
  it('says so when the issuer is wrong, instead of blaming the password', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ issuer }));
    for (const OIDC_ISSUER of [issuer.slice(0, -1), 'idp.example']) expect(errorOf(await send({ ...oidc(), OIDC_ISSUER }, '/auth/login'))).toBe('misconfigured');
    expect(logged()[0]).toContain('check the final slash');
    expect(logged()[1]).toContain('not a full https:// address');
  });
  it('reports a wrong client secret without logging anything private', async () => {
    expect(errorOf(await signIn({}, { tokenError: { error: 'invalid_client', error_description: 'secret test-only is wrong' } }))).toBe('misconfigured');
    expect(errorOf(await signIn({}, { tokenError: { error: 'Owner@Example.invalid abc' } }))).toBe('failed');
    expect(logged()).toEqual(['Sign-in failed: token exchange returned 401 invalid_client', 'Sign-in failed: token exchange returned 401 unknown']);
  });
  it('reports a refusal by the provider and a lost sign-in cookie', async () => {
    expect(errorOf(await send(oidc(), '/auth/callback?error=access_denied&error_description=private'))).toBe('refused');
    expect(errorOf(await send(oidc(), '/auth/callback?code=abc&state=x'))).toBe('expired');
    expect(logged()).toEqual(['Sign-in failed: provider answered access_denied', 'Sign-in failed: sign-in cookie missing']);
  });
  it('limits sign-in attempts per address using the configured limiter', async () => {
    const env = { ...oidc(), AUTH_LIMITER: t.limiter };
    const attempt = async (ip: string) => errorOf(await app.request('/api/v1/auth/callback', { headers: { 'CF-Connecting-IP': ip } }, env));
    // 62 attempts: even if the 60-second window rolls over midway, one window sees more than 30.
    const results: (string | null)[] = [];
    for (let i = 0; i < 62; i++) results.push(await attempt('192.0.2.1'));
    expect(results.slice(0, 30)).not.toContain('rate_limited');
    expect(results).toContain('rate_limited');
    expect(await attempt('192.0.2.2')).toBe('expired');
  });
});
