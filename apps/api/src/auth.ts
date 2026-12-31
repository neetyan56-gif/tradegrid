import { Hono, type Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { verifyWithJwks } from 'hono/jwt';
import { drizzle } from 'drizzle-orm/d1';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { AuthMode, DemoAccount, SessionInfo } from '@tradegrid/shared';
import type { Env } from './env';
import { batch } from './batch';

const DEMO_ISSUER = 'tradegrid-demo';
const SESSION_DAYS = 7;
type C = Context<Env>;

const isLocal = (url: string) => ['localhost', '127.0.0.1'].includes(new URL(url).hostname);
/**
 * Demo needs the setting, a localhost app and a localhost request, so a mis-deployed config stays closed.
 * The managed provider needs all its values, the rate limiter, and HTTPS anywhere but localhost.
 */
export function authMode(c: C): AuthMode {
  const { APP_ORIGIN, AUTH_LIMITER, AUTH_MODE, OIDC_ISSUER, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET } = c.env;
  if (AUTH_MODE === 'oidc' && OIDC_ISSUER && OIDC_CLIENT_ID && OIDC_CLIENT_SECRET && AUTH_LIMITER && (secure(c) || isLocal(APP_ORIGIN))) return 'oidc';
  if (AUTH_MODE === 'demo' && isLocal(APP_ORIGIN) && isLocal(c.req.url)) return 'demo';
  return 'unconfigured';
}
const issuerFor = (c: C) => ({ demo: DEMO_ISSUER, oidc: c.env.OIDC_ISSUER!, unconfigured: '' })[authMode(c)];

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const randomToken = () => base64url(crypto.getRandomValues(new Uint8Array(32)));
const sha256 = async (value: string) => base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))));

// Browsers only accept the __Host- prefix with Secure, which plain-http localhost cannot rely on.
const secure = (c: C) => c.env.APP_ORIGIN.startsWith('https://');
const cookieName = (c: C, name: string) => (secure(c) ? `__Host-${name}` : name);
const cookieOptions = (c: C, maxAge: number) => ({ httpOnly: true, secure: secure(c), sameSite: 'Lax', path: '/', maxAge }) as const;
const SESSION = 'tg_session';
const FLOW = 'tg_oidc_flow';

async function startSession(c: C, userId: string) {
  const token = randomToken();
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000).toISOString();
  await drizzle(c.env.DB).run(sql`INSERT INTO sessions(id, user_id, token_hash, expires_at) VALUES (${crypto.randomUUID()}, ${userId}, ${await sha256(token)}, ${expires})`);
  setCookie(c, cookieName(c, SESSION), token, cookieOptions(c, SESSION_DAYS * 86_400));
}

async function createUser(c: C, user: { email: string; name: string; issuer: string; subject: string }) {
  const id = crypto.randomUUID();
  await batch(c.env.DB, [
    sql`INSERT INTO users(id, email_normalized, display_name) VALUES (${id}, ${user.email}, ${user.name})`,
    sql`INSERT INTO auth_identities(id, user_id, issuer, subject) VALUES (${crypto.randomUUID()}, ${id}, ${user.issuer}, ${user.subject})`,
  ]);
  return id;
}

/** The identity's issuer must match the active mode, so demo sessions never work in production and vice versa. */
async function currentUser(c: C) {
  const token = getCookie(c, cookieName(c, SESSION));
  if (!token) return null;
  const user = await drizzle(c.env.DB).get<{ id: string; displayName: string; email: string } | undefined>(sql`
    SELECT u.id, u.display_name AS displayName, u.email_normalized AS email FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ${await sha256(token)} AND s.revoked_at IS NULL AND s.expires_at > ${new Date().toISOString()} AND u.disabled_at IS NULL
      AND EXISTS (SELECT 1 FROM auth_identities a WHERE a.user_id = u.id AND a.issuer = ${issuerFor(c)})`);
  return user ?? null;
}

export const requireUser = createMiddleware<Env>(async (c, next) => {
  const user = await currentUser(c);
  if (!user) return c.json({ error: 'Sign in required' }, 401);
  c.set('user', user);
  await next();
});

/** CSRF guard: every state-changing request must come from our own web origin. */
export const requireSameOrigin = createMiddleware<Env>(async (c, next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method) && c.req.header('Origin') !== c.env?.APP_ORIGIN) return c.json({ error: 'Cross-origin request refused' }, 403);
  await next();
});

/** A sign-in failure: `code` picks the message people see, `reason` goes to the log. Neither may hold tokens, codes, secrets or emails. */
class SignInError extends Error {
  constructor(readonly code: 'unavailable' | 'misconfigured' | 'expired' | 'refused' | 'failed', readonly reason: string) { super(reason); }
}
/** Provider error codes look like "invalid_client". Anything else is untrusted text and is not logged. */
const providerCode = (value: unknown) => (typeof value === 'string' && /^[a-z_]{1,40}$/.test(value) ? value : 'unknown');
function signInFailed(c: C, error: unknown) {
  const known = error instanceof SignInError;
  console.error('Sign-in failed:', known ? error.reason : (error as Error).name);
  return loginError(c, known ? error.code : 'failed');
}

type Discovery = { issuer: string; authorization_endpoint: string; token_endpoint: string; jwks_uri: string; end_session_endpoint?: string };
async function discover(c: C) {
  const issuer = c.env.OIDC_ISSUER!;
  if (!/^https?:\/\/[^/]/.test(issuer)) throw new SignInError('misconfigured', 'OIDC_ISSUER is not a full https:// address');
  const res = await fetch(`${issuer.replace(/\/$/, '')}/.well-known/openid-configuration`).catch(() => null);
  if (!res?.ok) throw new SignInError('unavailable', `provider discovery returned ${res?.status ?? 'no response'}`);
  const doc = await res.json<Discovery>();
  if (doc.issuer !== issuer) throw new SignInError('misconfigured', 'OIDC_ISSUER differs from the provider\'s issuer; check the final slash');
  return doc;
}
const callbackUrl = (c: C) => `${c.env.APP_ORIGIN}/api/v1/auth/callback`;
const loginError = (c: C, code: string) => c.redirect(`${c.env.APP_ORIGIN}/login?error=${code}`);

const auth = new Hono<Env>();

// Per-IP because nobody is signed in yet; loose enough for a crew behind one address. The provider limits password guessing.
const limitSignIn = createMiddleware<Env>(async (c, next) => {
  if (authMode(c) !== 'oidc') return loginError(c, 'unconfigured');
  const { success } = await c.env.AUTH_LIMITER!.limit({ key: c.req.header('CF-Connecting-IP') ?? 'local' });
  return success ? next() : loginError(c, 'rate_limited');
});

auth.get('/session', async c => {
  const user = await currentUser(c);
  const workspaces = user ? await drizzle(c.env.DB).all<SessionInfo['workspaces'][number]>(sql`
    SELECT w.id, w.name, m.role FROM memberships m JOIN workspaces w ON w.id = m.workspace_id
    WHERE m.user_id = ${user.id} AND m.status = 'active' AND w.archived_at IS NULL ORDER BY m.created_at`) : [];
  c.header('Cache-Control', 'no-store');
  return c.json<SessionInfo>({ mode: authMode(c), user, workspaces });
});

auth.post('/logout', async c => {
  const token = getCookie(c, cookieName(c, SESSION));
  if (token) await drizzle(c.env.DB).run(sql`UPDATE sessions SET revoked_at = CURRENT_TIMESTAMP WHERE token_hash = ${await sha256(token)} AND revoked_at IS NULL`);
  deleteCookie(c, cookieName(c, SESSION), cookieOptions(c, 0));
  let redirectTo = '/login';
  if (authMode(c) === 'oidc') {
    // Also end the provider's session, or the next person on a shared device is signed straight back in.
    const end = await discover(c).then(d => d.end_session_endpoint, () => undefined);
    if (end) redirectTo = `${end}?${new URLSearchParams({ client_id: c.env.OIDC_CLIENT_ID!, post_logout_redirect_uri: `${c.env.APP_ORIGIN}/login` })}`;
  }
  return c.json({ redirectTo });
});

// Managed provider: OpenID Connect authorization code flow with PKCE.
auth.get('/login', limitSignIn, async c => {
  let provider: Discovery;
  try { provider = await discover(c); } catch (error) { return signInFailed(c, error); }
  const flow = { state: randomToken(), nonce: randomToken(), verifier: randomToken() };
  setCookie(c, cookieName(c, FLOW), JSON.stringify(flow), cookieOptions(c, 600));
  const params = new URLSearchParams({
    response_type: 'code', client_id: c.env.OIDC_CLIENT_ID!, redirect_uri: callbackUrl(c), scope: 'openid email profile',
    state: flow.state, nonce: flow.nonce, code_challenge: await sha256(flow.verifier), code_challenge_method: 'S256',
  });
  if (c.req.query('signup')) params.set('screen_hint', 'signup'); // Auth0's hint; other providers ignore it
  return c.redirect(`${provider.authorization_endpoint}?${params}`);
});

const flowSchema = z.object({ state: z.string(), nonce: z.string(), verifier: z.string() });
const claimsSchema = z.object({ sub: z.string().min(1), nonce: z.string(), azp: z.string().optional(), email: z.string().email(), email_verified: z.boolean(), name: z.string().optional() });

auth.get('/callback', limitSignIn, async c => {
  const stored = getCookie(c, cookieName(c, FLOW));
  deleteCookie(c, cookieName(c, FLOW), cookieOptions(c, 0));
  const code = c.req.query('code');
  let claims: z.infer<typeof claimsSchema>;
  try {
    if (c.req.query('error')) throw new SignInError('refused', `provider answered ${providerCode(c.req.query('error'))}`);
    if (!stored) throw new SignInError('expired', 'sign-in cookie missing');
    const flow = flowSchema.parse(JSON.parse(stored));
    if (c.req.query('state') !== flow.state) throw new SignInError('expired', 'state does not match the sign-in cookie');
    if (!code) throw new SignInError('failed', 'callback had no code');
    const { token_endpoint, jwks_uri } = await discover(c);
    const res = await fetch(token_endpoint, {
      method: 'POST',
      body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: callbackUrl(c), client_id: c.env.OIDC_CLIENT_ID!, client_secret: c.env.OIDC_CLIENT_SECRET!, code_verifier: flow.verifier }),
    });
    if (!res.ok) {
      const reason = providerCode((await res.json<{ error?: unknown } | null>().catch(() => null))?.error);
      throw new SignInError(['invalid_client', 'unauthorized_client', 'access_denied'].includes(reason) ? 'misconfigured' : 'failed', `token exchange returned ${res.status} ${reason}`);
    }
    const { id_token } = z.object({ id_token: z.string() }).parse(await res.json());
    claims = claimsSchema.parse(await verifyWithJwks(id_token, { jwks_uri, allowedAlgorithms: ['RS256'], verification: { iss: c.env.OIDC_ISSUER!, aud: c.env.OIDC_CLIENT_ID!, iat: false } }));
    if (claims.nonce !== flow.nonce || (claims.azp && claims.azp !== c.env.OIDC_CLIENT_ID)) throw new SignInError('failed', 'token not issued for this sign-in');
  } catch (error) {
    return signInFailed(c, error);
  }
  if (!claims.email_verified) return loginError(c, 'unverified');
  const issuer = c.env.OIDC_ISSUER!;
  const known = await drizzle(c.env.DB).get<{ id: string; disabled_at: string | null } | undefined>(sql`
    SELECT u.id, u.disabled_at FROM auth_identities a JOIN users u ON u.id = a.user_id WHERE a.issuer = ${issuer} AND a.subject = ${claims.sub}`);
  if (known?.disabled_at) return loginError(c, 'disabled');
  let userId = known?.id;
  if (!userId) {
    const email = claims.email.toLowerCase();
    // Never link accounts on a matching email: that would let one identity take over another.
    if (await drizzle(c.env.DB).get(sql`SELECT 1 FROM users WHERE email_normalized = ${email}`)) return loginError(c, 'email_in_use');
    userId = await createUser(c, { email, name: claims.name || email.split('@')[0]!, issuer, subject: claims.sub });
  }
  await startSession(c, userId);
  // The login page sends a signed-in person straight on, so this message only appears if the browser dropped the session cookie.
  return loginError(c, 'no_session');
});

// Synthetic demo: localhost only, no email, no password.
const demo = new Hono<Env>();
demo.use(async (c, next) => (authMode(c) === 'demo' ? next() : c.json({ error: 'Not found' }, 404)));
demo.get('/accounts', async c => c.json(await drizzle(c.env.DB).all<DemoAccount>(sql`
  SELECT u.id, u.display_name FROM users u JOIN auth_identities a ON a.user_id = u.id WHERE a.issuer = ${DEMO_ISSUER} AND u.disabled_at IS NULL ORDER BY u.created_at DESC LIMIT 20`)));
demo.post('/register', async c => {
  const body = z.object({ displayName: z.string().trim().min(1).max(80) }).safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: 'Enter a demo name of 1 to 80 characters' }, 400);
  const subject = crypto.randomUUID();
  await startSession(c, await createUser(c, { email: `demo-${subject}@example.invalid`, name: body.data.displayName, issuer: DEMO_ISSUER, subject }));
  return c.json({ ok: true }, 201);
});
demo.post('/login', async c => {
  const body = z.object({ userId: z.string() }).safeParse(await c.req.json().catch(() => null));
  const user = body.success && await drizzle(c.env.DB).get<{ id: string }>(sql`
    SELECT u.id FROM users u JOIN auth_identities a ON a.user_id = u.id WHERE u.id = ${body.data.userId} AND a.issuer = ${DEMO_ISSUER} AND u.disabled_at IS NULL`);
  if (!user) return c.json({ error: 'Demo account not found' }, 404);
  await startSession(c, user.id);
  return c.json({ ok: true });
});
auth.route('/demo', demo);

export default auth;
