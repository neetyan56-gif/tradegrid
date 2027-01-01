import { verifyWithJwks } from 'hono/jwt';
import { z } from 'zod';
import type { SignInErrorCode } from '@tradegrid/shared';
import type { Env } from './env';

/** A sign-in failure: `code` picks the message people see, `reason` goes to the log. Neither may hold tokens, codes, secrets or emails. */
export class SignInError extends Error {
  constructor(readonly code: SignInErrorCode, readonly reason: string) { super(reason); }
}
const nameOf = (error: unknown) => (error instanceof Error ? error.name : 'unknown error');
/** Provider error codes look like "invalid_client". Anything else is untrusted text and is not logged. */
export const providerCode = (value: unknown) => (typeof value === 'string' && /^[a-z_]{1,40}$/.test(value) ? value : 'unknown');

export interface Provider { issuer: string; clientId: string; clientSecret: string }
export const PROVIDER_KEYS = ['OIDC_ISSUER', 'OIDC_CLIENT_ID', 'OIDC_CLIENT_SECRET'] as const;
/** Null unless all three values are set. Pasted values often gain spaces or lose the issuer's final slash, so both are repaired. */
export function providerFrom(env: Env['Bindings']): Provider | null {
  const [issuer, clientId, clientSecret] = PROVIDER_KEYS.map(key => env[key]?.trim());
  if (!issuer || !clientId || !clientSecret) return null;
  return { issuer: /^https?:\/\/[^/]+$/.test(issuer) ? `${issuer}/` : issuer, clientId, clientSecret };
}
export const sameIssuer = (a: unknown, b: string) => typeof a === 'string' && a.replace(/\/$/, '') === b.replace(/\/$/, '');

/** Auth0 answers in well under a second. Without a limit, a provider that never answers would hold the login page open. */
const WAIT = 10_000;
const discoverySchema = z.object({ issuer: z.string(), authorization_endpoint: z.string().url(), token_endpoint: z.string().url(), jwks_uri: z.string().url(), end_session_endpoint: z.string().url().optional() });
export type Discovery = z.infer<typeof discoverySchema>;
export async function discover({ issuer }: Provider): Promise<Discovery> {
  if (!/^(https:\/\/[^/]|http:\/\/(localhost|127\.0\.0\.1)[:/])/.test(issuer)) throw new SignInError('issuer_invalid', 'OIDC_ISSUER is not a full https:// address');
  const res = await fetch(`${issuer.replace(/\/$/, '')}/.well-known/openid-configuration`, { signal: AbortSignal.timeout(WAIT) }).catch(() => null);
  if (!res?.ok) throw new SignInError('provider_unavailable', `provider discovery returned ${res?.status ?? 'no response'}`);
  const doc = discoverySchema.safeParse(await res.json().catch(() => null));
  if (!doc.success) throw new SignInError('issuer_invalid', 'OIDC_ISSUER did not return a discovery document');
  if (!sameIssuer(doc.data.issuer, issuer)) throw new SignInError('issuer_invalid', 'OIDC_ISSUER differs from the issuer the provider reports');
  return doc.data;
}

/** Swaps the one-time code for an ID token. Auth0 answers "access_denied" here when the client ID or secret is wrong, whatever the user typed. */
export async function exchangeCode(provider: Provider, doc: Discovery, grant: { code: string; verifier: string; redirectUri: string }) {
  const res = await fetch(doc.token_endpoint, {
    method: 'POST', signal: AbortSignal.timeout(WAIT),
    body: new URLSearchParams({ grant_type: 'authorization_code', code: grant.code, redirect_uri: grant.redirectUri, client_id: provider.clientId, client_secret: provider.clientSecret, code_verifier: grant.verifier }),
  }).catch(() => null);
  if (!res) throw new SignInError('provider_unavailable', 'token exchange got no response');
  const body = await res.json<{ error?: unknown; id_token?: unknown } | null>().catch(() => null);
  if (!res.ok) {
    const reason = providerCode(body?.error);
    throw new SignInError(['invalid_client', 'unauthorized_client', 'access_denied'].includes(reason) ? 'client_invalid' : 'token_exchange', `token exchange returned ${res.status} ${reason}`);
  }
  if (typeof body?.id_token !== 'string') throw new SignInError('token_exchange', 'token exchange returned no ID token');
  return body.id_token;
}

const claimsSchema = z.object({ sub: z.string().min(1), nonce: z.string(), azp: z.string().optional(), email: z.string().email(), email_verified: z.boolean(), name: z.string().optional() });
export type Claims = z.infer<typeof claimsSchema>;
export async function verifyIdToken(provider: Provider, doc: Discovery, idToken: string, nonce: string): Promise<Claims> {
  const payload = await verifyWithJwks(idToken, { jwks_uri: doc.jwks_uri, allowedAlgorithms: ['RS256'], verification: { iss: doc.issuer, aud: provider.clientId, iat: false } })
    .catch(error => { throw new SignInError('token_invalid', `ID token rejected: ${nameOf(error)}`); });
  const claims = claimsSchema.safeParse(payload);
  if (!claims.success) throw new SignInError('token_invalid', `ID token claims missing or wrong: ${claims.error.issues.map(i => i.path.join('.')).join(', ')}`);
  if (payload.exp === undefined) throw new SignInError('token_invalid', 'ID token has no expiry');
  if (claims.data.nonce !== nonce || (claims.data.azp && claims.data.azp !== provider.clientId)) throw new SignInError('token_invalid', 'ID token was not issued for this sign-in');
  return claims.data;
}
