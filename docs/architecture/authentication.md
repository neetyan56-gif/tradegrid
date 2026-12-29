# Authentication

The Worker is an OpenID Connect client (authorization code flow with PKCE). The provider holds passwords, email verification and MFA; TradeGrid never sees a password. No provider SDK is installed.

After sign-in the Worker verifies the ID token (signature, issuer, audience, expiry, nonce), maps `issuer + subject` to `auth_identities`, and starts its own 7-day session. The browser gets a random token in an HttpOnly, SameSite=Lax cookie; `sessions` stores only its SHA-256 hash. Unverified emails are refused, and accounts are never linked by matching email.

| `AUTH_MODE` | Behaviour |
|---|---|
| `demo` | Synthetic accounts. Works only when the request itself is to localhost |
| `oidc` | Managed provider. Needs all three `OIDC_*` values |
| anything else, or incomplete | Sign-in is off |

Sessions are tied to the mode that created them, so a demo session is never valid in `oidc` mode.

## Connecting Auth0 (recommended, not yet approved)

1. Create a free tenant and a **Regular Web Application**.
2. Allowed callback URL: `http://localhost:5173/api/v1/auth/callback`. Allowed logout URL: `http://localhost:5173/login`.
3. Copy `apps/api/.dev.vars.example` to `apps/api/.dev.vars` and fill it in on your own computer.
4. Run `pnpm dev`. For production, set the secret with `wrangler secret put OIDC_CLIENT_SECRET`.

Any provider with standard OIDC discovery, RS256 tokens and an `email_verified` claim should work the same way. Sign-in with a live provider has not been tested yet.
