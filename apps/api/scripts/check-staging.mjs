// Tests the live sign-in path up to the point where a person types a password. Changes nothing and prints no secrets.
// Usage: pnpm staging:check   (asks for the shared site password, or reads SITE_PASSWORD)
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';

const APP = 'https://tradegrid-staging.pages.dev';
const SITE = process.env.CHECK_URL ?? APP; // tests point this at a local copy
const PROVIDER = process.env.CHECK_ISSUER ?? 'https://tradegrid-staging.ca.auth0.com/';

let failed = false;
const pass = text => console.log(`  ok    ${text}`);
const fail = (text, fix) => { failed = true; console.log(`  FAIL  ${text}\n        Fix: ${fix}`); };
const check = (good, text, fix) => { if (good) pass(text); else fail(text, fix); return good; };
const done = () => { console.log(failed ? '\nSomething needs fixing. Start with the first FAIL.' : '\nEverything up to the password page works.'); process.exit(failed ? 1 : 0); };

function askPassword() {
  if (process.env.SITE_PASSWORD) return process.env.SITE_PASSWORD;
  process.stdout.write('Staging site password (hidden while you type): ');
  const rl = createInterface({ input: process.stdin, output: new Writable({ write: (_c, _e, cb) => cb() }), terminal: true });
  return new Promise(resolve => rl.question('', answer => { rl.close(); console.log(); resolve(answer.trim()); }));
}
const authorization = `Basic ${Buffer.from(`tradegrid:${await askPassword()}`).toString('base64')}`;
const visit = (path, headers = {}) => fetch(SITE + path, { redirect: 'manual', headers });
const errorIn = location => { const url = new URL(location, APP); return url.pathname === '/login' ? url.searchParams.get('error') : null; };
const CLIENT_FIX = 'in Auth0 open the TradeGrid application, copy Client ID and Client Secret from the same page, and set OIDC_CLIENT_ID and OIDC_CLIENT_SECRET again. Under Credentials, the method must be Client Secret (Post).';

console.log(`\nChecking ${SITE}\n`);
check((await visit('/api/v1/health')).status === 401, 'the site is closed without the password', 'the password gate is not working. Take staging offline and investigate before anything else.');
const health = await visit('/api/v1/health', { authorization });
if (!check(health.status === 200, `the site password opens the API (HTTP ${health.status})`, health.status === 401 ? 'use the staging password, not the Auth0 one.' : 'redeploy, then check the API service binding of the Pages project.')) done();
const session = await (await visit('/api/v1/auth/session', { authorization })).json().catch(() => null);
check(session?.mode === 'oidc', `sign-in mode is "${session?.mode}"`, 'one of OIDC_ISSUER, OIDC_CLIENT_ID or OIDC_CLIENT_SECRET is empty. Set it with wrangler secret put … --env staging.');

const start = await visit('/api/v1/auth/login', { authorization });
const location = start.headers.get('location') ?? '';
if (!check(start.status === 302 && !errorIn(location), `TradeGrid starts a login (HTTP ${start.status}${errorIn(location) ? `, ${errorIn(location)}` : ''})`, 'OIDC_ISSUER must be exactly https://tradegrid-staging.ca.auth0.com/')) done();
const target = new URL(location);
const q = target.searchParams;
check(target.origin === new URL(PROVIDER).origin, `it uses the expected Auth0 tenant (${target.host})`, 'OIDC_ISSUER points at another tenant.');
check(q.get('redirect_uri') === `${APP}/api/v1/auth/callback`, 'it asks Auth0 to return to the right address', 'APP_ORIGIN in wrangler.jsonc is wrong for staging.');
check(q.get('response_type') === 'code' && q.get('code_challenge_method') === 'S256' && q.get('nonce') && q.get('scope') === 'openid email profile', 'the request carries PKCE, nonce and the right scopes', 'the deployed version is out of date. Redeploy.');
const setCookie = start.headers.getSetCookie().find(c => c.startsWith('__Host-tg_oidc_')) ?? '';
check(/HttpOnly/i.test(setCookie) && /Secure/i.test(setCookie) && /SameSite=Lax/i.test(setCookie), 'the sign-in cookie reaches the browser with its protections', 'the gateway is dropping or changing cookies.');

// Follow Auth0's own redirects to see whether it shows a login page or an error.
let page = target, res, body = '';
const jar = new Map();
for (let hop = 0; hop < 6; hop++) {
  res = await fetch(page, { redirect: 'manual', headers: { accept: 'text/html', cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } });
  for (const c of res.headers.getSetCookie()) { const [pair] = c.split(';'); const at = pair.indexOf('='); jar.set(pair.slice(0, at), pair.slice(at + 1)); }
  const next = res.headers.get('location');
  if (!next) { body = await res.text(); break; }
  page = new URL(next, page);
  if (page.origin !== target.origin) break;
}
const said = /(Unknown client|Callback URL mismatch|no connections enabled|unauthorized_client|invalid_request|access_denied)[^<\n]{0,60}/i.exec(body.replace(q.get('client_id'), '(client id)'))?.[0]?.trim() ?? page.searchParams.get('error');
check(res.status === 200 && page.origin === target.origin, `Auth0 shows its login page to this application (HTTP ${res.status}${said && res.status !== 200 ? `, ${said}` : ''})`,
  /unknown client/i.test(said ?? '') ? 'OIDC_CLIENT_ID is wrong. Copy it again from the TradeGrid application in Auth0.'
    : /callback/i.test(said ?? '') ? `add ${APP}/api/v1/auth/callback to Allowed Callback URLs of the TradeGrid application.`
      : /connection/i.test(said ?? '') ? 'open the TradeGrid application in Auth0, Connections tab, and switch on the database. "Try Connection" works without this.'
        : 'look up this attempt in Auth0 under Monitoring > Logs.');

// A made-up code: Auth0 checks the application's ID and secret before it looks at the code, so the kind of refusal tells us which is wrong.
const cookie = setCookie.split(';')[0];
const back = await visit(`/api/v1/auth/callback?code=made-up-code&state=${q.get('state')}`, { authorization, cookie });
const outcome = errorIn(back.headers.get('location') ?? '');
if (['client_invalid', 'misconfigured'].includes(outcome)) fail('Auth0 rejects the client ID or secret stored in Cloudflare', CLIENT_FIX);
else check(['token_exchange', 'failed'].includes(outcome), `Auth0 accepts the stored client ID and secret (${outcome})`, 'watch the log with wrangler tail while running this again.');
const replay = errorIn((await visit(`/api/v1/auth/callback?code=made-up-code&state=${q.get('state')}`, { authorization })).headers.get('location') ?? '');
check(['state_missing', 'expired'].includes(replay), 'a callback without its cookie is refused', 'the deployed version is out of date. Redeploy.');
done();
