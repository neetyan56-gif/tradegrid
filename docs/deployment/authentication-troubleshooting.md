# Authentication troubleshooting (staging)

Start with `pnpm staging:check`. It finds most setup mistakes in a few seconds.

## Two separate logins

| | Staging password | TradeGrid account |
|---|---|---|
| Where | Browser pop-up | Auth0's page |
| Who | Username `tradegrid`, one shared password | Each test user's email and password |
| Stored in | Pages secret `SITE_PASSWORD` | Auth0 |

## What happens during a login

| Step | Request | Expected answer |
|---|---|---|
| 1 | Any page without the site password | 401 with a password prompt |
| 2 | `/login` with it | 200 |
| 3 | `GET /api/v1/auth/session` | 200, `"mode":"oidc","user":null` |
| 4 | **Continue to log in** opens `GET /api/v1/auth/login` | 302 to `https://tradegrid-staging.ca.auth0.com/authorize`, sets a `__Host-tg_oidc_…` cookie |
| 5 | Auth0 `/authorize` | 302 to Auth0's login page, or straight to step 6 if Auth0 remembers the person |
| 6 | Auth0 returns to `GET /api/v1/auth/callback?code=…&state=…` | 302 to `/login`, clears the attempt cookie, sets `__Host-tg_session` |
| 7 | `GET /api/v1/auth/session` | 200 with the user |
| 8 | The app moves on by itself | `/onboarding` the first time, `/app` afterwards |

Between 6 and 7 the Worker swaps the code for an ID token, checks it, finds or creates the user, and saves the session. The address shows `error=no_session` for a moment even when everything works; it only stays, with a message, if the browser did not keep the cookie.

Any other pages.dev address of a deployment answers 302 to the main address, because cookies set there would never reach step 6.

## Required settings

**Auth0, on the TradeGrid application itself**

| Setting | Value |
|---|---|
| Application type | Regular Web Application |
| Credentials > Authentication method | Client Secret (Post) |
| Allowed Callback URLs | `https://tradegrid-staging.pages.dev/api/v1/auth/callback` |
| Allowed Logout URLs | `https://tradegrid-staging.pages.dev/login` |
| Connections tab | The database is **on** |
| Advanced > OAuth > JSON Web Token signature algorithm | RS256 |
| Advanced > Grant types | Authorization Code is ticked |

**Auth0, elsewhere**

- The database connection has **Disable Sign Ups** on, and social connections are off.
- Actions > Triggers > post-login is empty, or its Actions do not deny access or remove the email.
- The test user is verified and not blocked.
- Settings > Advanced > **RP-Initiated Logout End-User Confirmation** can be switched off to skip Auth0's "do you want to log out" page.

**Cloudflare**

| Where | Name | Value |
|---|---|---|
| Worker `tradegrid-api-staging`, secrets | `OIDC_ISSUER` | `https://tradegrid-staging.ca.auth0.com/` |
| | `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | Both from the same Auth0 application |
| Worker, `wrangler.jsonc` | `APP_ORIGIN`, `AUTH_MODE` | `https://tradegrid-staging.pages.dev`, `oidc` |
| Worker, bindings | `DB`, `AUTH_LIMITER` | From `wrangler.jsonc` |
| Pages `tradegrid-staging` | `SITE_PASSWORD`, `API` | 24+ characters; service binding to the Worker |

No audience is sent, because TradeGrid needs only the ID token. The user information endpoint is not used. Spaces around the three `OIDC_*` values, and a missing final slash on the issuer, are repaired automatically.

## "Try Connection" works but TradeGrid does not

**Try Connection** in Auth0 proves only that the database accepts the email and password. It does not use the TradeGrid application, its secret, its Connections tab or its callback URL. When it works and TradeGrid fails, the password is fine; check those four. The Auth0 log entry of the failed attempt names the application used.

## Error codes

The login page shows `Support code: <code> · <reference>`. The same reference is in the Worker log.

| Code | Meaning | What to do |
|---|---|---|
| `unconfigured` | A setting is missing; the log names it | Set it |
| `issuer_invalid` | `OIDC_ISSUER` is not the tenant's address | Set it to the value above |
| `provider_unavailable` | Auth0 did not answer | Check the tenant address, then Auth0's status page |
| `rate_limited` | More than about 15 logins a minute from one address | Wait a minute |
| `refused` | Auth0 said no; the log has its short code | Auth0 > Monitoring > Logs |
| `state_missing` | The attempt expired (10 minutes), was already used, or cookies are blocked | Start again from the login page |
| `state_mismatch` | The answer belongs to another attempt or issuer | Start again; if it repeats, investigate |
| `code_missing` | Auth0 returned without a code | Auth0 > Monitoring > Logs |
| `client_invalid` | Auth0 rejected the client ID or secret | Copy both again from the same application; check the method is Client Secret (Post) |
| `token_exchange` | Auth0 rejected the code | Try once more; then check the callback URL |
| `token_invalid` | The ID token failed a check; the log says which | `JwtSymmetricAlgorithmNotAllowed`: set RS256. Missing `email`: look for an Action that removes it |
| `unverified` | Auth0 says the email is not verified | Verify it on the user's page in Auth0 |
| `disabled` | `users.disabled_at` is set | Expected for a disabled account |
| `email_in_use` | The email belongs to an earlier Auth0 user, usually one that was deleted and created again | See recovery |
| `storage`, `session` | The database refused; the log names the table | `no such table`: run `pnpm db:migrate:staging` |
| `no_session` | The browser did not keep the session cookie | Allow cookies for the site |
| `signed_out` | A page needed a login | Log in |
| `failed` | Something unexpected; the log has the error type | Report the reference |

An error on Auth0's own page never reaches TradeGrid: `Unknown client` means a wrong `OIDC_CLIENT_ID`, `Callback URL mismatch` means the callback is not in the allowed list, and `no connections enabled` means the Connections tab is off.

## Watching the log

```bash
pnpm -C apps/api exec wrangler tail --env staging
```

A good login prints two lines with the same reference:

```
{"event":"sign_in_started","ref":"3f9a1c02"}
{"event":"sign_in_completed","ref":"3f9a1c02"}
```

A failed one ends with `sign_in_failed`, the code and a reason. If only `started` appears, the person never came back from Auth0, so look in Auth0's log. If nothing appears, the browser did not get past the site password, or the command is missing `--env staging`. Logs never contain passwords, secrets, codes, tokens, cookies or email addresses.

To list which secrets exist, without their values:

```bash
pnpm -C apps/api exec wrangler secret list --env staging
```

## Verification checklist

1. `pnpm staging:check` prints only `ok`.
2. A new private window at `https://tradegrid-staging.pages.dev/login` asks for the site password once.
3. **Continue to log in** opens Auth0; the test user lands on "What's your trade?" or the dashboard.
4. Refreshing keeps them logged in.
5. After onboarding, logging out and in again opens the same business.
6. After logging out, `/app` asks for a login.

## Recovery

- **Wrong secret:** `pnpm -C apps/api exec wrangler secret put OIDC_CLIENT_SECRET --env staging`. It takes effect immediately; no deploy is needed.
- **Secret exposed:** rotate it in Auth0 (Settings > Rotate), then set the new one as above.
- **Test user recreated in Auth0 (`email_in_use`):** create the Auth0 user with a different made-up `@example.com` address. Do not edit identities in the database by hand.
- **Bad release:** see rollback in [staging deployment](staging.md).
