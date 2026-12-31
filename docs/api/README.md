# API

Base path `/api/v1`. JSON in and out; errors are `{ "error": "message" }`. State-changing requests must send an `Origin` equal to `APP_ORIGIN`, otherwise 403.

| Method and path | Access | Purpose |
|---|---|---|
| GET `/health` | Public | Service status |
| GET `/catalog` | Public | Trades, plans, features, entitlements, trade defaults, current AI rates |
| GET `/auth/session` | Public | Sign-in mode, current user and their workspaces |
| GET `/auth/login` | Public, `oidc` mode | Redirect to the provider (`?signup=1` for registration, `?retry=1` to make it ask for the login again). Failures return to `/login?error=<code>&ref=<reference>` |
| GET `/auth/callback` | Public, `oidc` mode | Provider return; starts a session |
| POST `/auth/logout` | Public | Revoke the session; returns `redirectTo` |
| GET `/auth/demo/accounts` | `demo` mode on localhost | List synthetic accounts |
| POST `/auth/demo/register` | `demo` mode on localhost | `{ displayName }` |
| POST `/auth/demo/login` | `demo` mode on localhost | `{ userId }` |
| POST `/workspaces` | Signed in | Complete onboarding; one owned business per account |
| GET `/workspaces/:id/dashboard` | Active member | Business, plan, features, credits |
| GET `/workspaces/:id/financials` | Owner | Revenue and private wages |

Revenue, wages and profit are strictly owner-only. Any future route that returns them, or job costs that reveal profit, must use `requireOwner`.

Status codes: 400 invalid input, 401 not signed in, 403 wrong role or origin, 404 not a member (or no such workspace), 409 already owns a business, 422 the plan does not allow the team size or a feature.
