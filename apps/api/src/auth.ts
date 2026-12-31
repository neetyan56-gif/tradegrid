import { Hono, type Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { drizzle } from 'drizzle-orm/d1';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { AuthMode, DemoAccount, SessionInfo, SignInErrorCode } from '@tradegrid/shared';
import type { Env } from './env';
import { batch } from './batch';
import { discover, exchangeCode, PROVIDER_KEYS, providerCode, providerFrom, sameIssuer, SignInError, verifyIdToken, type Claims } from './oidc';

const DEMO_ISSUER = 'tradegrid-demo';
const SESSION_DAYS = 7;
type C = Context<Env>;

const isLocal = (url: string) => ['localhost', '127.0.0.1'].includes(new URL(url).hostname);
/**
 * Demo needs the setting, a localhost app and a localhost request, so a mis-deployed config stays closed.
 * The managed provider needs all its values, the rate limiter, and HTTPS anywhere but localhost.
 */
export function authMode(c: C): AuthMode {
  const { APP_ORIGIN, AUTH_LIMITER, AUTH_MODE } = c.env;
  if (AUTH_MODE === 'oidc' && providerFrom(c.env) && AUTH_LIMITER && (secure(c) || isLocal(APP_ORIGIN))) return 'oidc';
  if (AUTH_MODE === 'demo' && isLocal(APP_ORIGIN) && isLocal(c.req.url)) return 'demo';
  return 'unconfigured';
}
const issuerFor = (c: C) => ({ demo: DEMO_ISSUER, oidc: providerFrom(c.env)?.issuer ?? '', unconfigured: '' })[authMode(c)];

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const randomToken = () => base64url(crypto.getRandomValues(new Uint8Array(32)));
export const sha256 = async (value: string) => base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))));

// Browsers only accept the __Host- prefix with Secure, which plain-http localhost cannot rely on.
const secure = (c: C) => c.env.APP_ORIGIN.startsWith('https://');
const cookieName = (c: C, name: string) => (secure(c) ? `__Host-${name}` : name);
const cookieOptions = (c: C, maxAge: number) => ({ httpOnly: true, secure: secure(c), sameSite: 'Lax', path: '/', maxAge }) as const;
const SESSION = 'tg_session';
// One short-lived cookie per attempt, named after its state, so a double click or a second tab cannot break the first.
const FLOW = 'tg_oidc_';
const flowCookie = (c: C, state: string) => cookieName(c, FLOW + state.slice(0, 12));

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

const callbackUrl = (c: C) => `${c.env.APP_ORIGIN}/api/v1/auth/callback`;
/** Ties the lines of one sign-in together in the log and to what the person sees. Random, so it reveals nothing. */
const newRef = () => crypto.randomUUID().slice(0, 8);
const logSignIn = (event: 'started' | 'completed' | 'failed', ref: string, detail = {}) =>
  console[event === 'failed' ? 'error' : 'log'](JSON.stringify({ event: `sign_in_${event}`, ref, ...detail }));
const toLogin = (c: C, code: SignInErrorCode, ref?: string) => c.redirect(`${c.env.APP_ORIGIN}/login?error=${code}${ref ? `&ref=${ref}` : ''}`);
function signInFailed(c: C, error: unknown, ref = newRef()) {
  const { code, reason } = error instanceof SignInError ? error : new SignInError('failed', (error as Error).name);
  logSignIn('failed', ref, { code, reason });
  return toLogin(c, code, ref);
}
/** Database errors can quote emails, so only the parts naming a table or constraint are kept. */
async function save<T>(code: 'storage' | 'session', run: () => Promise<T>) {
  try { return await run(); }
  catch (error) {
    if (error instanceof SignInError) throw error;
    const { message, cause } = error as Error;
    const known = /no such (?:table|column): [\w.]+|(?:UNIQUE|FOREIGN KEY|NOT NULL|CHECK) constraint failed(?:: [\w.]+)?/.exec(`${message} ${(cause as Error | undefined)?.message ?? ''}`)?.[0];
    throw new SignInError(code, `database: ${known ?? (error as Error).name}`);
  }
}

const auth = new Hono<Env>();

// Per-IP because nobody is signed in yet; loose enough for a crew behind one address. The provider limits password guessing.
const limitSignIn = createMiddleware<Env>(async (c, next) => {
  c.header('Cache-Control', 'no-store');
  if (authMode(c) !== 'oidc') {
    const missing = [...PROVIDER_KEYS, 'AUTH_LIMITER' as const].filter(key => { const value = c.env[key]; return typeof value === 'string' ? !value.trim() : !value; });
    return signInFailed(c, new SignInError('unconfigured', missing.length ? `not set: ${missing.join(', ')}` : 'AUTH_MODE is not oidc, or APP_ORIGIN is not https'));
  }
  const { success } = await c.env.AUTH_LIMITER!.limit({ key: c.req.header('CF-Connecting-IP') ?? 'local' });
  return success ? next() : toLogin(c, 'rate_limited');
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
    const provider = providerFrom(c.env)!;
    const end = await discover(provider).then(d => d.end_session_endpoint, () => undefined);
    if (end) redirectTo = `${end}?${new URLSearchParams({ client_id: provider.clientId, post_logout_redirect_uri: `${c.env.APP_ORIGIN}/login` })}`;
  }
  return c.json({ redirectTo });
});

// Managed provider: OpenID Connect authorization code flow with PKCE.
auth.get('/login', limitSignIn, async c => {
  const ref = newRef();
  try {
    const provider = providerFrom(c.env)!;
    const { authorization_endpoint } = await discover(provider);
    const flow = { state: randomToken(), nonce: randomToken(), verifier: randomToken(), ref };
    // Browsers send older cookies first. Keeping the last few stops abandoned attempts piling up.
    for (const old of Object.keys(getCookie(c)).filter(name => name.startsWith(cookieName(c, FLOW))).slice(0, -3)) deleteCookie(c, old, cookieOptions(c, 0));
    setCookie(c, flowCookie(c, flow.state), JSON.stringify(flow), cookieOptions(c, 600));
    const params = new URLSearchParams({
      response_type: 'code', client_id: provider.clientId, redirect_uri: callbackUrl(c), scope: 'openid email profile',
      state: flow.state, nonce: flow.nonce, code_challenge: await sha256(flow.verifier), code_challenge_method: 'S256',
    });
    if (c.req.query('signup')) params.set('screen_hint', 'signup'); // Auth0's hint; other providers ignore it
    // After a failure the provider still remembers the last person and would bounce straight back. This makes it ask again.
    if (c.req.query('retry')) params.set('prompt', 'login');
    logSignIn('started', ref);
    return c.redirect(`${authorization_endpoint}?${params}`);
  } catch (error) { return signInFailed(c, error, ref); }
});

const flowSchema = z.object({ state: z.string(), nonce: z.string(), verifier: z.string(), ref: z.string() });
function readFlow(cookie: string | undefined) {
  try { return flowSchema.parse(JSON.parse(cookie ?? '')); } catch { return null; }
}

/** Finds the person by provider identity, or adds them. Two callbacks at once must end with one user. */
async function findOrCreateUser(c: C, claims: Claims, issuer: string) {
  const db = drizzle(c.env.DB);
  const find = () => db.get<{ id: string; disabled_at: string | null } | undefined>(sql`
    SELECT u.id, u.disabled_at FROM auth_identities a JOIN users u ON u.id = a.user_id WHERE a.issuer = ${issuer} AND a.subject = ${claims.sub}`);
  let known = await find();
  if (!known) {
    const email = claims.email.toLowerCase();
    try { return await createUser(c, { email, name: claims.name || email.split('@')[0]!, issuer, subject: claims.sub }); }
    catch (error) {
      known = await find();
      // Never link accounts on a matching email: that would let one identity take over another.
      if (!known && await db.get(sql`SELECT 1 FROM users WHERE email_normalized = ${email}`)) throw new SignInError('email_in_use', 'a different sign-in identity already uses this email');
      if (!known) throw error;
    }
  }
  if (known.disabled_at) throw new SignInError('disabled', 'account is disabled');
  return known.id;
}

auth.get('/callback', limitSignIn, async c => {
  const { state = '', code, error: refusal, iss } = c.req.query();
  const cookie = /^[\w-]{43}$/.test(state) ? flowCookie(c, state) : null;
  const flow = cookie ? readFlow(getCookie(c, cookie)) : null;
  if (cookie) deleteCookie(c, cookie, cookieOptions(c, 0)); // each attempt is used once
  const ref = flow?.ref ?? newRef();
  try {
    const provider = providerFrom(c.env)!;
    if (refusal) throw new SignInError('refused', `provider answered ${providerCode(refusal)}`);
    if (!flow) throw new SignInError('state_missing', 'no sign-in cookie for this attempt: expired, already used, or cookies blocked');
    if (state !== flow.state) throw new SignInError('state_mismatch', 'state does not match the sign-in cookie');
    if (iss && !sameIssuer(iss, provider.issuer)) throw new SignInError('state_mismatch', 'answer came from a different issuer');
    if (!code) throw new SignInError('code_missing', 'callback had no code');
    const doc = await discover(provider);
    const idToken = await exchangeCode(provider, doc, { code, verifier: flow.verifier, redirectUri: callbackUrl(c) });
    const claims = await verifyIdToken(provider, doc, idToken, flow.nonce);
    if (!claims.email_verified) throw new SignInError('unverified', 'email is not verified at the provider');
    const userId = await save('storage', () => findOrCreateUser(c, claims, provider.issuer));
    await save('session', () => startSession(c, userId));
  } catch (error) { return signInFailed(c, error, ref); }
  logSignIn('completed', ref);
  // The login page sends a signed-in person straight on, so this message only appears if the browser dropped the session cookie.
  return toLogin(c, 'no_session', ref);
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
