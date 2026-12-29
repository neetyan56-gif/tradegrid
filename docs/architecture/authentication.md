# Authentication

The Worker is an OpenID Connect client (authorization code flow with PKCE). The provider holds passwords, email verification and MFA; TradeGrid never sees a password. No provider SDK is installed.

After sign-in the Worker verifies the ID token (signature, issuer, audience, expiry, nonce), maps `issuer + subject` to `auth_identities`, and starts its own 7-day session. The browser gets a random token in an HttpOnly, SameSite=Lax cookie; `sessions` stores only its SHA-256 hash. Unverified emails are refused, and accounts are never linked by matching email.

| `AUTH_MODE` | Behaviour |
|---|---|
| `demo` | Synthetic accounts, set only by `pnpm dev`. Also needs `APP_ORIGIN` and the request itself to be localhost |
| `oidc` | Managed provider. Needs all three `OIDC_*` values, the `AUTH_LIMITER` binding, and HTTPS except on localhost |
| anything else, or incomplete | Sign-in is off |

Sessions are tied to the mode that created them, so a demo session is never valid in `oidc` mode. In `wrangler.jsonc` the staging and production environments set `oidc`, and the local settings leave `AUTH_MODE` out.

## Rate limiting

- **Password guessing** is the provider's job, because passwords never reach TradeGrid. Auth0 turns on brute-force protection and suspicious IP throttling by default. Leave both on.
- **`/auth/login` and `/auth/callback`** allow 30 requests a minute per IP address (15 sign-ins) through Cloudflare's rate limiting binding. Counts are approximate and kept per Cloudflare location, so this limits abuse but is not an exact quota.
- **Before launch:** Cloudflare's binding page states no price or plan limits. Confirm it on the account's Free plan at the first staging deployment. Limits for signed-in endpoints are not set; onboarding is capped at one business per account.

## Connecting Auth0 (conditionally approved, free plan only)

1. Create a free tenant and a **Regular Web Application**.
2. Allowed callback URL: `http://localhost:5173/api/v1/auth/callback`. Allowed logout URL: `http://localhost:5173/login`.
3. Copy `apps/api/.dev.vars.example` to `apps/api/.dev.vars` and fill it in on your own computer.
4. Run `pnpm dev:oidc`. (`pnpm dev` always uses demo sign-in.) For staging, see [staging deployment](../deployment/staging.md).

Any provider with standard OIDC discovery, RS256 tokens and an `email_verified` claim should work the same way. Sign-in with a live provider has not been tested yet.
