# Authentication

The Worker is an OpenID Connect client (authorization code flow with PKCE). The provider holds passwords, email verification and MFA; TradeGrid never sees a password. No provider SDK is installed.

The protocol steps are in `apps/api/src/oidc.ts`; routes, cookies and sessions are in `apps/api/src/auth.ts`.

After sign-in the Worker verifies the ID token (signature, issuer, audience, expiry, nonce), maps `issuer + subject` to `auth_identities`, and starts its own 7-day session. The browser gets a random token in an HttpOnly, SameSite=Lax cookie; `sessions` stores only its SHA-256 hash. Unverified emails are refused, and accounts are never linked by matching email.

| `AUTH_MODE` | Behaviour |
|---|---|
| `demo` | Synthetic accounts, set only by `pnpm dev`. Also needs `APP_ORIGIN` and the request itself to be localhost |
| `oidc` | Managed provider. Needs all three `OIDC_*` values, the `AUTH_LIMITER` binding, and HTTPS except on localhost |
| anything else, or incomplete | Sign-in is off |

Sessions are tied to the mode that created them, so a demo session is never valid in `oidc` mode. In `wrangler.jsonc` the staging and production environments set `oidc`, and the local settings leave `AUTH_MODE` out.

## Invitations

An invitation never logs anyone in. The person signs in with the provider as usual, and the link then adds them to one business.

- The token is 32 random bytes. The database keeps only its SHA-256 hash, and the link is shown once.
- It sits after the `#` in the address, so browsers never send it to a server. The page removes it from the address bar and keeps it in that tab until the person has logged in.
- Accepting needs a session whose verified email is the invited one. Anyone else gets 403 and learns nothing about the business.
- Seats, expiry, cancellation, single use and existing membership are checked inside the database write itself. Two people accepting at the same moment cannot share the last seat; the second is refused and nothing is saved.
- The business and the role come from the invitation, never from the request.

## Rate limiting

- **Password guessing** is the provider's job, because passwords never reach TradeGrid. Auth0 turns on brute-force protection and suspicious IP throttling by default. Leave both on.
- **`/auth/login` and `/auth/callback`** allow 30 requests a minute per IP address (15 sign-ins) through Cloudflare's rate limiting binding. Counts are approximate and kept per Cloudflare location, so this limits abuse but is not an exact quota.
- **Before launch:** Cloudflare's binding page states no price or plan limits. Confirm it on the account's Free plan at the first staging deployment. Limits for signed-in endpoints are not set; onboarding is capped at one business per account.

## Protections

| Risk | What stops it |
|---|---|
| Forged or replayed callback | One cookie per attempt, used once, 10 minutes, holding state, nonce and PKCE verifier; the provider's issuer is checked when sent |
| Session theft by script | `HttpOnly` cookie, and a Content Security Policy that allows only TradeGrid's own files |
| Session theft in transit or from a sibling address | `Secure` and the `__Host-` name prefix, which ties the cookie to one address |
| Session fixation | Every login gets a new random token |
| Cross-site requests | `SameSite=Lax`, and every state-changing request must carry TradeGrid's own `Origin` |
| Fake login frames | `X-Frame-Options: DENY` and `frame-ancestors 'none'` |
| Open redirects | Redirects go only to `APP_ORIGIN` or the provider's published addresses; no return address is read from the URL |
| SQL injection | Every value is a bound parameter |
| Account takeover by email | Accounts are matched on issuer and subject, never on email |
| Seeing another business | Every workspace query is scoped by a membership check; outsiders get 404 |
| Private data in logs | Only fixed codes, table names and a random reference are logged |

## Known gaps, for the security mission

- Old rows in `sessions` are never deleted. They cannot be used after 7 days.
- There is no "log out everywhere", and logging in again does not end the session it replaces.
- Limits for signed-in endpoints are not set. Onboarding is capped at one business per account.
- The app does not require MFA; switch it on in Auth0 if wanted, with no code change.
- Someone who signs up at the provider gets a TradeGrid account at first login. On staging this is prevented by turning off sign-ups in Auth0.

## Connecting Auth0 (conditionally approved, free plan only)

1. Create a free tenant and a **Regular Web Application**.
2. Allowed callback URL: `http://localhost:5173/api/v1/auth/callback`. Allowed logout URL: `http://localhost:5173/login`.
3. Copy `apps/api/.dev.vars.example` to `apps/api/.dev.vars` and fill it in on your own computer.
4. Run `pnpm dev:oidc`. (`pnpm dev` always uses demo sign-in.) For staging, see [staging deployment](../deployment/staging.md).

Any provider with standard OIDC discovery, RS256 tokens and an `email_verified` claim should work the same way. Automated tests use a stand-in provider; a live Auth0 login is still to be confirmed by the founder.
