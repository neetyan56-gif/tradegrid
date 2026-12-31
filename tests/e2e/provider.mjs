// A stand-in for Auth0 that enforces the same rules: known client, exact addresses, PKCE, one-time codes, remembered logins.
// What it does depends on the start of the email typed in, for example "unverified-1@example.com".
import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { createServer } from 'node:http';

export const ISSUER = 'http://127.0.0.1:9100/';
export const CLIENT = { id: 'e2e-client', secret: 'e2e-secret' };
const APP = 'https://tradegrid-staging.pages.dev';
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const subject = email => `auth0|${createHash('sha256').update(email).digest('hex').slice(0, 24)}`;

export function startProvider() {
  const status = { ready: false };
  const codes = new Map();
  createServer(async (req, res) => {
    const url = new URL(req.url, ISSUER);
    const q = url.searchParams;
    const json = (body, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    const html = (body, code = 200) => { res.writeHead(code, { 'Content-Type': 'text/html' }); res.end(`<!doctype html><title>Mock provider</title><h1>Mock provider</h1>${body}`); };
    const go = (to, cookie) => { res.writeHead(302, { Location: String(to), ...(cookie !== undefined && { 'Set-Cookie': `sso=${cookie}; Path=/; HttpOnly` }) }); res.end(); };
    const answer = (email, cookie) => {
      const back = new URL(q.get('redirect_uri'));
      back.searchParams.set('state', q.get('state'));
      back.searchParams.set('iss', ISSUER);
      if (email.startsWith('refused')) back.searchParams.set('error', 'access_denied');
      else {
        const code = randomUUID();
        codes.set(code, { email, nonce: q.get('nonce'), challenge: q.get('code_challenge'), redirect: q.get('redirect_uri') });
        back.searchParams.set('code', code);
      }
      go(back, cookie);
    };
    switch (url.pathname) {
      case '/ready': return json(status, status.ready ? 200 : 503);
      case '/.well-known/openid-configuration': return json({ issuer: ISSUER, authorization_endpoint: `${ISSUER}authorize`, token_endpoint: `${ISSUER}oauth/token`, jwks_uri: `${ISSUER}jwks`, end_session_endpoint: `${ISSUER}oidc/logout` });
      case '/jwks': return json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1', use: 'sig', alg: 'RS256' }] });
      case '/authorize': {
        if (q.get('client_id') !== CLIENT.id) return html('invalid_request: Unknown client', 400);
        if (q.get('redirect_uri') !== `${APP}/api/v1/auth/callback`) return html('Callback URL mismatch', 403);
        if (q.get('response_type') !== 'code' || q.get('code_challenge_method') !== 'S256' || !q.get('state') || !q.get('nonce')) return html('invalid_request', 400);
        const remembered = /sso=([^;]+)/.exec(req.headers.cookie ?? '')?.[1];
        if (remembered && q.get('prompt') !== 'login') return answer(decodeURIComponent(remembered));
        const hidden = [...q].filter(([k]) => k !== 'prompt').map(([k, v]) => `<input type="hidden" name="${k}" value="${v}">`).join('');
        return html(`<form action="/submit">${hidden}<label>Email <input name="email" type="email"></label><button>Sign in</button></form>`);
      }
      case '/submit': return answer(q.get('email'), encodeURIComponent(q.get('email')));
      case '/oauth/token': {
        let body = '';
        for await (const chunk of req) body += chunk;
        const p = new URLSearchParams(body);
        const grant = codes.get(p.get('code'));
        if (p.get('client_id') !== CLIENT.id || p.get('client_secret') !== CLIENT.secret || grant?.email.startsWith('badclient')) return json({ error: 'access_denied', error_description: 'Unauthorized' }, 401);
        codes.delete(p.get('code'));
        const challenge = createHash('sha256').update(p.get('code_verifier') ?? '').digest('base64url');
        if (!grant || challenge !== grant.challenge || p.get('redirect_uri') !== grant.redirect) return json({ error: 'invalid_grant' }, 403);
        const now = Math.floor(Date.now() / 1000);
        const data = `${encode({ alg: 'RS256', typ: 'JWT', kid: 'k1' })}.${encode({ iss: ISSUER, aud: CLIENT.id, sub: subject(grant.email), nonce: grant.nonce, email: grant.email, email_verified: !grant.email.startsWith('unverified'), name: grant.email.split('@')[0], iat: now, exp: now + 600 })}`;
        return json({ id_token: `${data}.${sign('RSA-SHA256', Buffer.from(data), privateKey).toString('base64url')}`, token_type: 'Bearer' });
      }
      case '/oidc/logout': return q.get('client_id') === CLIENT.id && q.get('post_logout_redirect_uri') === `${APP}/login` ? go(`${APP}/login`, '; Max-Age=0') : html('invalid logout address', 400);
      default: return json({}, 404);
    }
  }).listen(9100, '127.0.0.1');
  return status;
}
