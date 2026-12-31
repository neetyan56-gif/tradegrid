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

### Operations (Mission 03.03)

All below `/workspaces/:id`. "Member" means any active member; employees then see only the jobs they are assigned to.

| Method and path | Access | Purpose |
|---|---|---|
| GET `/overview?period=today\|7d\|30d\|month` | Member | Dashboard figures. `money` is null for everyone but the owner; `team` and customer activity are for managers and up |
| GET `/search?q=` | Member | Jobs; customers too for managers and owners |
| GET `/jobs` | Member | `q`, `status` (`open` or one status), `from`, `to` (local days), `worker`, `sort` (`schedule`, `newest`, `title`, `customer`, `priority`), `archived=1`, `page`. 20 a page, or 200 when both `from` and `to` are given |
| POST `/jobs` | Manager | Create a job, optionally with a new customer |
| GET `/jobs/:jobId` | Member | Detail, team, notes, materials, history. Prices and costs for the owner only |
| PUT `/jobs/:jobId` | Manager | Edit or reschedule. Needs the `version` that was read; 409 if someone saved in between |
| POST `/jobs/:jobId/status` | Member | `{ status }`. Employees: in progress, on hold, completed |
| POST `/jobs/:jobId/archive` | Manager | `{ archived }`. Jobs are never deleted |
| POST `/jobs/:jobId/notes` | Member | `{ body }` |
| POST, PUT `/jobs/:jobId/materials[/:materialId]` | Member | `{ name, quantity, unitCents? }`. Only the owner may send `unitCents` |
| DELETE `/jobs/:jobId/materials/:materialId` | Manager | Priced materials: owner only |
| GET, POST `/customers`, GET, PUT `/customers/:customerId` | Manager | Customer list and details. 25 a page |
| GET `/invoices` | Owner | Existing invoices, read only |
| GET, POST `/expenses`, DELETE `/expenses/:expenseId` | Owner | Job costs |
| GET `/team` | Manager | Names, roles and workload; never emails or wages |
| PUT `/settings` | Owner | Business details, checked against the plan |
| PUT `/features/:featureId` | Owner | `{ enabled }`. 422 when the plan does not include it. Uses no credits |
| GET `/notifications`, POST `/notifications/read` | Member | The person's own notices |
| GET, POST, DELETE `/sample-data` | Owner, staging and localhost only | Fictional records. 404 everywhere else |

### Photos and walkthroughs (Mission 03.05)

Below `/workspaces/:id`. Employees reach only photos of jobs they are assigned to; anything else is 404.

| Method and path | Access | Purpose |
|---|---|---|
| GET `/photos/setup` | Member | `storage` (`cloud`, `local`, `none`) and the member's own key for photos waiting on a device |
| GET `/photos/jobs` | Member | Jobs a photo can be filed under. `q`; `located=1` for open jobs with coordinates. The caller's position is never sent |
| GET `/photos/filters` | Member | Jobs and people that have photos |
| GET `/photos` | Member | `q`, `job`, `category`, `uploader`, `from`, `to`, `page`. 24 a page |
| GET `/photos/:photoId/content` | Member | The picture. `size=thumb`, `download=1` |
| PUT `/photos/:photoId` | Member | Multipart: `photo`, `thumb` (JPEG), `jobId`, `category`, `caption`, `takenAt`. The client chooses the UUID, so repeating a request is safe. 413 over 10 MB, 503 without storage |
| PATCH, DELETE `/photos/:photoId` | Uploader, manager, owner | `{ category, caption }`; delete removes the files too |
| GET, POST `/jobs/:jobId/reports` | Member | Approved walkthrough reports. POST needs `checked: true` |

Validation errors add `field`, the name of the input to fix.

Revenue, wages and profit are strictly owner-only. Any future route that returns them, or job costs that reveal profit, must use `requireOwner`. Queries that read jobs must use `visibleJobs`.

Status codes: 400 invalid input, 401 not signed in, 403 wrong role or origin, 404 not a member (or no such workspace), 409 already owns a business or an outdated `version`, 422 the plan does not allow the team size or a feature.
