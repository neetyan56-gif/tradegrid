# Staging deployment

```
browser ── https://tradegrid-staging.pages.dev ── password ──┬── web app files
                                                             └── /api ── private binding ── tradegrid-api-staging ── D1 tradegrid-staging
```

The browser sees one address, so there is no CORS and the session cookie stays first-party. The API Worker has no public address.

| | Local | Staging | Production (prepared, do not deploy) |
|---|---|---|---|
| Web | Vite, `localhost:5173` | Pages `tradegrid-staging` | Pages `tradegrid-production` |
| API | `wrangler dev`, port 8787 | Worker `tradegrid-api-staging` | Worker `tradegrid-api-production` |
| Database | `tradegrid-local` | D1 `tradegrid-staging` | D1 `tradegrid-production` |
| Sign-in | Demo | Auth0 | Auth0, separate application |
| Settings | top level of `apps/api/wrangler.jsonc` | `env.staging`, `apps/web/deploy/staging` | `env.production`, `apps/web/deploy/production` |

## Safeguards

- **Password on everything.** `apps/web/deploy/gateway.ts` runs before every page, file and API call, including older deployment addresses. Without `SITE_PASSWORD` (24+ characters) the site answers 503.
- **No demo sign-in.** Deployed environments use `AUTH_MODE=oidc`. Demo mode also requires a localhost `APP_ORIGIN` and request. Until Auth0 is connected, sign-in is simply off.
- **No shared data.** Each environment has its own database and rate limiter. `apps/api/tests/deploy.test.ts` checks all of this in CI.
- **Made-up data only.** Migrations contain no customers. Staging shows a reminder on every page. Never copy real records into it.

## First deployment

Run from the repository root on your own computer, after `pnpm install`. Do not select a paid plan at any step.

1. Sign in, and check that the account shown is the right one.

   ```bash
   pnpm -C apps/api exec wrangler login
   ```
   ```bash
   pnpm -C apps/api exec wrangler whoami
   ```

2. Create the database. If asked to add it to your config, answer **no**.

   ```bash
   pnpm -C apps/api exec wrangler d1 create tradegrid-staging --location enam
   ```

   In `apps/api/wrangler.jsonc`, replace `REPLACE_WITH_STAGING_DATABASE_ID` with the printed `database_id`. It is not a secret, so commit it.

3. Apply the migrations. Expect 0001, 0003, 0004 and 0005 (only the ones not yet applied); 0002 does not exist.

   ```bash
   pnpm db:migrate:staging
   ```

4. Create the Pages project. The address must be exactly `tradegrid-staging.pages.dev`. If Cloudflare adds a suffix, put the real address in `env.staging.vars.APP_ORIGIN` and in `apps/api/tests/deploy.test.ts`.

   ```bash
   pnpm -C apps/web exec wrangler pages project create tradegrid-staging --production-branch staging
   ```

5. Generate a password, keep it in a password manager, and paste it when the second command asks.

   ```bash
   node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"
   ```
   ```bash
   pnpm -C apps/web exec wrangler pages secret put SITE_PASSWORD --project-name tradegrid-staging
   ```

6. Deploy. This runs the type checks and tests, then publishes the API, then the web app.

   ```bash
   pnpm deploy:staging
   ```

   Wrangler ends by printing an address like `https://abc12345.tradegrid-staging.pages.dev`. Ignore it and always open `https://tradegrid-staging.pages.dev`. The site moves you there anyway, because sign-in only works on the main address.

7. In the Cloudflare dashboard open **Workers & Pages > tradegrid-staging > Settings > Runtime** and set **Fail open / closed** to **Fail closed**. Otherwise the web app files (never the API or data) are served without the password once the daily free allowance runs out.

8. Check it. The first command must print 401. The second asks for the password and must print `{"status":"ok",...}`. On Windows PowerShell, type `curl.exe` instead of `curl`.

   ```bash
   curl -s -o /dev/null -w "%{http_code}" https://tradegrid-staging.pages.dev/api/v1/health
   ```
   ```bash
   curl -u tradegrid https://tradegrid-staging.pages.dev/api/v1/health
   ```

   In a browser the username is `tradegrid`. The login page should say sign-in is not set up yet.

## Connect Auth0 (free plan)

1. Create a **Regular Web Application** just for staging.
2. Allowed callback URL: `https://tradegrid-staging.pages.dev/api/v1/auth/callback`. Allowed logout URL: `https://tradegrid-staging.pages.dev/login`.
3. Turn off Google and other social connections, and turn off sign-ups on the database connection, so nobody arrives with a real identity.
4. Create test users with made-up names and `@example.com` addresses. For each, edit the email and choose **Set email as verified**; TradeGrid refuses unverified emails.
5. Set the three values. The issuer is `https://YOUR-TENANT.REGION.auth0.com/`, with the final slash. Each command takes effect immediately.

   ```bash
   pnpm -C apps/api exec wrangler secret put OIDC_ISSUER --env staging
   ```
   ```bash
   pnpm -C apps/api exec wrangler secret put OIDC_CLIENT_ID --env staging
   ```
   ```bash
   pnpm -C apps/api exec wrangler secret put OIDC_CLIENT_SECRET --env staging
   ```

6. Sign in as a test user, complete onboarding, reload, log out, and log in again.

## When sign-in fails

There are two separate logins. The browser's pop-up wants the username `tradegrid` and the shared site password. The Auth0 page wants the test user's email and password. A wrong password on the Auth0 page is reported by Auth0 and never reaches TradeGrid.

Watch the API while you try. Opening the login page alone should already show a `GET /api/v1/auth/session` line. If nothing appears, the browser has not got past the site password, or the command is watching the wrong Worker; `--env staging` is required.

```bash
pnpm -C apps/api exec wrangler tail --env staging
```

| Login page address ends with | Log says `Sign-in failed:` | What to do |
|---|---|---|
| `error=misconfigured` | `OIDC_ISSUER differs…` or `not a full https:// address` | Set `OIDC_ISSUER` again: `https://`, the tenant's address, final slash |
| `error=misconfigured` | `token exchange returned 401 invalid_client` (or `access_denied`, `unauthorized_client`) | Set `OIDC_CLIENT_ID` and `OIDC_CLIENT_SECRET` again, both from the same Auth0 application |
| `error=unavailable` | `provider discovery returned …` | Check the tenant address in `OIDC_ISSUER`, then Auth0's status |
| `error=refused` | `provider answered …` | See Auth0's **Monitoring > Logs** for the reason |
| `error=expired` | `sign-in cookie missing` or `state does not match…` | Start again from the login page in one tab |
| `error=no_session` | nothing | The browser blocked the session cookie; allow cookies for the site |
| `error=unverified` | nothing | Mark the test user's email as verified in Auth0 |

An error on Auth0's own page, such as a callback URL mismatch, also never reaches TradeGrid. The log never contains passwords, codes, tokens or email addresses.

## Later deployments

If there are new migrations run `pnpm db:migrate:staging` first, then `pnpm deploy:staging`.

To undo a release, use **Rollback** on the Pages deployment list, and for the API:

```bash
pnpm -C apps/api exec wrangler rollback --env staging
```

Neither reverts the database, so keep migrations additive.

To change the password, repeat step 5, run `pnpm deploy:staging`, then delete older deployments in the dashboard: each one keeps the password it was published with.

To take staging offline, delete the Pages project. The API then has no way in, and the database is kept:

```bash
pnpm -C apps/web exec wrangler pages project delete tradegrid-staging
```

## Cost

Everything here runs on the Workers Free plan: $0. Every page file and API call uses the shared allowance of 100,000 requests a day. The private link between Pages and the Worker adds none. D1 has its own daily limits. Past a limit, requests fail until midnight UTC; nothing is charged.

**Cloudflare Access** would replace the shared password with per-person logins. It is free for up to 50 users, but Cloudflare asks for payment details to start it, so it is not used here. It can be added in front later without code changes.

## Before production

Production is configured but has no deploy command on purpose. It also sits behind the password, and going public means deliberately changing the gateway. Still needed: its own database, Auth0 application and password, the security/privacy migration, billing in place of `demo` subscriptions, and founder approval.
