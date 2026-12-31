# Development report

Work done on `feature/staging-deployment` while the founder is away. Updated after every mission. Nothing here is deployed or merged until the founder approves it.

**Live on staging:** `2d2936c`, deployed 2026-12-31 18:54 UTC (checked read-only). **Waiting for approval:** everything after it.

## Missions

| Mission | Commit | Tests |
| --- | --- | --- |
| 03.03 Owner dashboard, design system and core operations | `cdab7e4`, `13db147`, `2d2936c` | 108 API, 32 browser |
| Audit fixes 1 to 4 | `ebf1abf` | 111 API, 33 browser |

For each mission: TypeScript check, all API tests, all browser tests on a local copy of staging, production and staging website builds, and a dry run of both server builds. No test was skipped or weakened.

### Audit fixes 1 to 4

- **Saving a job at the same moment:** the second person is now asked to reload. Before, both saw "Job saved" and one change was lost.
- **Reading less from the database:** showing the dashboard, a job or the customer list no longer reads every history row. A test counts the rows, so it cannot creep back.
- **Currencies:** each price keeps the currency it was entered in. Different currencies get separate totals, and CAD or USD is written out whenever they differ.
- **Pickers** for customers and jobs wait until typing stops before searching.
- **Phone layout:** Edit and Remove for a material were partly off the screen. They now fit, and a test checks it.

## Pending database migrations

| Migration | What it does | Risk |
| --- | --- | --- |
| `0007_read_indexes.sql` | Adds four indexes (lookup lists). Changes no table and no saved data | Low. The app also works without it, but reads more rows |

## Screenshots

Synthetic data only. All are in [docs/screenshots/audit-fixes](screenshots/audit-fixes).

| | Desktop | Phone |
| --- | --- | --- |
| Dashboard | [view](screenshots/audit-fixes/dashboard-desktop.png) | [view](screenshots/audit-fixes/dashboard-mobile.png) |
| Materials, two currencies | [view](screenshots/audit-fixes/materials-desktop.png) | [view](screenshots/audit-fixes/materials-mobile.png) |
| Job costs | [view](screenshots/audit-fixes/costs-desktop.png) | [view](screenshots/audit-fixes/costs-mobile.png) |
| Expenses | [view](screenshots/audit-fixes/expenses-desktop.png) | [view](screenshots/audit-fixes/expenses-mobile.png) |
| Edit material | | [view](screenshots/audit-fixes/edit-mobile.png) |

## Known bugs

Numbers are from the audit.

- **5.** A job assigned to a removed team member cannot be edited. Not reachable yet: the app cannot remove people.
- **6.** Two people editing the same customer: the last save wins.
- **7.** Server error logs do not say which page failed.
- **8.** Login and logout can hang if Auth0 accepts a request but never answers.
- **9.** An unused owner-only address, `/financials`, still returns wages.
- **10.** An unsaved note can appear on another job after pressing Back.
- **11.** Today's schedule on the dashboard stops at 10 jobs without saying so.

Limits that are decisions, not bugs, are in [Mission 03.03](missions/03.03.md).

## Functional and simulated

| Works on real records | Simulated or preview only |
| --- | --- |
| Sign-in, onboarding, business settings | Plans and credits: every plan is a demo, nothing is charged or used |
| Dashboard, jobs, customers, calendar, team list | Company Photos and job photos |
| Materials, expenses, search, in-app notices | Inbox, Marketplace, Network |
| Invoice list | Creating or sending invoices, taking payments |
| AI feature on/off switches | AI Receptionist, Live Vision and every other AI action |
| Sample data (staging and localhost only) | Job-site positions, shown for sample records only |

## Manual checks when the founder returns

1. On the live site: complete a real Auth0 login, refresh, finish onboarding, log out, and log in to the same business. Automated tests use a stand-in for Auth0.
2. Approve the deploy. Apply migration 0007 (`pnpm db:migrate:staging`), then `pnpm deploy:staging`, then `pnpm staging:check`.
3. Open one job in two browser windows, save both, and see the second asked to reload.
4. On a real phone, edit a material and check that the buttons are easy to reach.
