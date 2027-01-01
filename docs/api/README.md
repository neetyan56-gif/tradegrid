# API

Base path `/api/v1`. JSON in and out; errors are `{ "error": "message" }`. Requests over 512 kB get 413, except pictures, which have their own limits. State-changing requests must send an `Origin` equal to `APP_ORIGIN`, otherwise 403.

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
| GET `/team` | Manager | Active people: names, roles and workload; never emails or wages |
| PUT `/settings` | Owner | Business details, checked against the plan |
| PUT `/features/:featureId` | Owner | `{ enabled }`. 422 when the plan does not include it. Uses no credits |
| GET `/notifications`, POST `/notifications/read` | Member | The person's own notices |
| GET, POST, DELETE `/sample-data` | Owner, staging and localhost only | Fictional records. 404 everywhere else |

### Team and invitations (Mission 03.06)

Below `/workspaces/:id`, except the last two, which are directly below `/api/v1` because the person is not a member yet.

| Method and path | Access | Purpose |
|---|---|---|
| GET `/my-day` | Member | The caller's own jobs: open, upcoming, completed today. An owner gets only the jobs they are assigned to |
| GET `/team/directory` | Manager | Everyone, with availability and seats. Emails and open invitations for the owner only |
| GET `/team/:memberId` | Manager | One person and their jobs. `wages` for the owner only |
| PUT `/team/:memberId` | Owner | `{ role?, jobTitle, phone }`. The owner's own role is fixed |
| POST `/team/:memberId/active` | Owner | `{ active }`. Reactivating needs a free seat |
| PUT `/team/:memberId/wage` | Owner | `{ from, hourlyCents }`. `null` removes the rate that starts that day |
| POST `/team/invitations` | Owner | `{ name, email, role, jobTitle, phone }`. Returns `link` once. Replaces an earlier invitation for the same address. 422 without a free seat |
| DELETE `/team/invitations/:invitationId` | Owner | Cancel |
| POST `/invitations/lookup` | Signed in | `{ token }`. Business, name and role, for the invited address only |
| POST `/invitations/accept` | Signed in | `{ token, name }`. 403 other address, 409 already a member, 410 used, cancelled or expired, 422 no free seat |

`GET /jobs/:jobId` adds `labour` for the owner: the wage cost, or why it is not known. It is null for everyone else.

### Invoices, expenses and profit (Mission 03.07)

Below `/workspaces/:id`. Every row is for the owner only; anyone else gets 403. Money is whole cents, and rates are thousandths of a percent (13000 is 13%).

| Method and path | Purpose |
|---|---|
| GET `/invoices` | `q`, `state` (`draft`, `sent`, `partially_paid`, `paid`, `overdue`, `cancelled`, or `open` for everything still owed), `job`, `page`. 25 a page |
| GET `/exports/invoices`, `/exports/expenses` | The same filters as a CSV file, up to 5,000 rows |
| GET, PUT `/billing` | What is printed on invoices, the customer rate per hour, usual taxes, days until due, notes, logo |
| GET `/jobs/:jobId/invoice-draft` | An invoice suggested from the job. Saves nothing. A price nobody decided is null |
| POST `/invoices` | `{ jobId, another, work, notes, issueDate, dueDate, items, discountCents, discountRate, taxes }`. The server works out every total. 409 with field `another` when the job already has an invoice |
| GET, PUT `/invoices/:invoiceId` | PUT needs the `version` that was read, and works on drafts only |
| POST `/invoices/:invoiceId/sent`, `/cancel` | `{ version }`. Sent is a record; nothing is delivered. Cancelling is refused while payments exist |
| POST `/invoices/:invoiceId/payments` | `{ amountCents, date, method, note }`. Writes down money already received. 409 above the balance |
| DELETE `/invoices/:invoiceId/payments/:paymentId` | Takes back a payment that was written down by hand |
| GET `/jobs/:jobId/profit` | Revenue, cash, costs, and the profit or the reasons it cannot be worked out |
| GET, POST `/expenses`, PUT, DELETE `/expenses/:expenseId` | `q`, `category`, `job`, `from`, `to`, `page`. POST returns 409 with field `duplicate` for a purchase that looks recorded already; `confirmed: true` adds it anyway |
| GET, PUT `/expenses/:expenseId/receipt` | The receipt picture (JPEG). 503 without storage |
| GET `/receipts/setup`, POST `/receipts/read` | The receipt demonstration: fictional receipts and prepared answers. Uses no credits. 404 on production |

### AI features (Mission 03.08)

Below `/workspaces/:id`. Managers may read; every change is for the owner only. Nothing here uses credits while everything is simulated. 404 for the demonstrations on production.

| Method and path | Purpose |
|---|---|
| GET `/intelligence` | What is simulated or not connected, requests waiting, recent activity |
| GET `/intelligence/credits` | Credit months and the last entries of the credit history |
| GET, PUT `/receptionist` | Settings, callers and past calls. 422 when the plan does not include it |
| POST `/receptionist/calls` | `{ callId, scenarioId, time, problem }`. A simulated call. The client chooses the UUID, so repeating it is safe |
| GET `/requests`, `/requests/:requestId` | Requests from calls, messages and sessions |
| POST `/requests/:requestId/convert` | The same body as POST `/jobs`. 409 when it was already decided |
| POST `/requests/:requestId/status` | `{ status }`: `rejected` or `needs_review` |
| GET `/inbox`, POST `/inbox/sync` | Messages, and reading new ones. Each message is added once |
| POST `/inbox/:messageId/status`, `/request` | Move a message, or make a request from it |
| PUT `/inbox/:messageId/reply` | `{ reply }`. Saves the approved wording. Nothing is sent |
| GET `/vision`, POST `/vision/observe` | Scenes, past sessions, and prepared observations for a drawn scene |
| POST `/vision/sessions` | Needs `consent: true` and `checked: true`. 422 with field `outcome` when there is danger and the next step is not `emergency` |
| POST `/jobs/:jobId/invoice-assist` | `{ key }`. A draft with the record behind each line and what is missing. Saves nothing |

AI faults: 429 too many requests in a minute, 502 an answer that could not be trusted, 503 the service did not answer. No credits are used in any of these.

### Marketplace and Network (Missions 03.09 and 03.10)

Below `/workspaces/:id`. 404 on production. Managers and the owner may read; changes are for the owner unless marked. `?as=<business id>` acts for one of the owner's own fictional businesses. Business ids are public profile ids.

| Method and path | Purpose |
|---|---|
| GET, PUT `/marketplace/profile` | The public profile. PUT `{ profile, published, showLogo }` |
| GET `/marketplace/businesses`, `/businesses/:id` | `q`, `trade`, `area`, `availability`, `saved`, `page`. 12 a page |
| PUT `/marketplace/businesses/:id/saved` | `{ saved }`. Managers too |
| GET `/marketplace/services`, `/services/:id` | `q`, `trade`, `service`, `area`, `pricing`, `page`. 12 a page |
| GET, POST `/marketplace/listings`; GET, PUT `/listings/:id` | The business's own services. A new one is a draft |
| POST `/marketplace/listings/:id/status` | `draft`, `active`, `inactive` or `archived`. 422 without a public profile |
| POST `/marketplace/services/:id/request` | A request from an invented customer. 409 when one is already open |
| GET `/marketplace/requests` | `{ received, sent }`. Agreed prices and commission for the owner only |
| POST `/marketplace/requests/:id/answer`, `/withdraw` | `{ status, amountCents }`: `accepted` or `declined`. 409 when already decided |
| GET `/marketplace/growth` | Owner only. Counts of saved records and commission totals |
| GET `/network` | Connections, suggestions, blocked businesses, what is waiting |
| POST `/network/connections`, `/connections/:id` | Ask; then `accept`, `decline`, `withdraw` or `remove` |
| GET, POST `/network/opportunities`; POST `/opportunities/:id/close`, `/interest` | Work for other businesses |
| POST `/network/interests/:id` | `chosen`, `declined` or `withdrawn`. Choosing creates a request for that business |
| GET, POST `/network/referrals` | Managers may prepare one. Needs `customerAgreed: true` |
| POST `/network/referrals/:id` | `send`, `accept`, `decline` or `withdraw`. Accepting creates a request |
| GET `/network/conversations`, `/conversations/:id`; POST `/conversations/:id/read` | Messages between two businesses |
| POST `/network/messages` | 403 unless the two are connected or working together |
| PUT `/network/blocks/:businessId`, POST `/network/reports` | Block or unblock; report |

422 with a `field` when a public text holds a phone number, email address, link, street address or postal code.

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

Status codes: 400 invalid input, 401 not signed in, 403 wrong role or origin, 404 not a member (or no such workspace), 409 already owns a business or an outdated `version`, 410 an invitation that no longer works, 422 the plan does not allow the team size or a feature.
