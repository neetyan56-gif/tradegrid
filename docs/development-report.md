# Development report

Work done on `feature/staging-deployment` while the founder is away. Updated after every mission. Nothing here is deployed or merged until the founder approves it.

**Live on staging:** `2d2936c`, deployed 2026-12-31 18:54 UTC (checked read-only). **Waiting for approval:** everything after it.

## Missions

| Mission | Commit | Tests |
| --- | --- | --- |
| 03.03 Owner dashboard, design system and core operations | `cdab7e4`, `13db147`, `2d2936c` | 108 API, 32 browser |
| Audit fixes 1 to 4 | `ebf1abf` | 111 API, 33 browser |
| [03.05 Camera, photo library and walkthroughs](missions/03.05.md) | `921b592` | 148 API, 41 browser |
| [03.06 Employees, invitations and the field worker app](missions/03.06.md) | The commit titled “Mission 03.06” | 180 API, 44 browser |

For each mission: TypeScript check, all API tests, all browser tests on a local copy of staging, production and staging website builds, and a dry run of both server builds. No test was skipped or weakened.

### Audit fixes 1 to 4

- **Saving a job at the same moment:** the second person is now asked to reload. Before, both saw "Job saved" and one change was lost.
- **Reading less from the database:** showing the dashboard, a job or the customer list no longer reads every history row. A test counts the rows, so it cannot creep back.
- **Currencies:** each price keeps the currency it was entered in. Different currencies get separate totals, and CAD or USD is written out whenever they differ.
- **Pickers** for customers and jobs wait until typing stops before searching.
- **Phone layout:** Edit and Remove for a material were partly off the screen. They now fit, and a test checks it.

### Mission 03.05

A work camera, a company photo library, uploads that survive a lost connection, and walkthrough reports. Details, limits and the storage set-up are in [Mission 03.05](missions/03.05.md).

### Mission 03.06

A full Team page, secure invitation links, a simple phone screen for field workers, private hourly pay and labour cost. Details and the Auth0 blocker are in [Mission 03.06](missions/03.06.md).

## Pending database migrations

| Migration | What it does | Risk |
| --- | --- | --- |
| `0007_read_indexes.sql` | Adds four indexes (lookup lists). Changes no table and no saved data | Low. The app also works without it, but reads more rows |
| `0008_photos.sql` | Adds photo details to `job_files` and two tables. Changes no saved data | Low, but **required before deploying**: photos and sample data need it |
| `0009_team.sql` | Adds five optional columns (name, job title, phone) and one index. Changes no saved data | Low, but **required before deploying**: Team, invitations and sample data need it |

## Screenshots

Synthetic data only. All are in [docs/screenshots/audit-fixes](screenshots/audit-fixes).

| | Desktop | Phone |
| --- | --- | --- |
| Dashboard | [view](screenshots/audit-fixes/dashboard-desktop.png) | [view](screenshots/audit-fixes/dashboard-mobile.png) |
| Materials, two currencies | [view](screenshots/audit-fixes/materials-desktop.png) | [view](screenshots/audit-fixes/materials-mobile.png) |
| Job costs | [view](screenshots/audit-fixes/costs-desktop.png) | [view](screenshots/audit-fixes/costs-mobile.png) |
| Expenses | [view](screenshots/audit-fixes/expenses-desktop.png) | [view](screenshots/audit-fixes/expenses-mobile.png) |
| Edit material | | [view](screenshots/audit-fixes/edit-mobile.png) |

Mission 03.05, in [docs/screenshots/03.05](screenshots/03.05). The green picture is the browser's test camera, and the houses are labelled drawings.

| | Desktop | Phone |
| --- | --- | --- |
| Camera | [view](screenshots/03.05/desktop-camera.png) | [view](screenshots/03.05/mobile-camera.png) |
| Camera blocked | [view](screenshots/03.05/desktop-denied.png) | [view](screenshots/03.05/mobile-denied.png) |
| Nearby job suggestion | [view](screenshots/03.05/desktop-suggest.png) | [view](screenshots/03.05/mobile-suggest.png) |
| Photo review | [view](screenshots/03.05/desktop-review.png) | [view](screenshots/03.05/mobile-review.png) |
| Company Photos | [view](screenshots/03.05/desktop-gallery.png) | [view](screenshots/03.05/mobile-gallery.png) |
| Photo viewer | [view](screenshots/03.05/desktop-viewer.png) | [view](screenshots/03.05/mobile-viewer.png) |
| Before and after | [view](screenshots/03.05/desktop-compare.png) | [view](screenshots/03.05/mobile-compare.png) |
| Job, Photos tab | [view](screenshots/03.05/desktop-jobtab.png) | [view](screenshots/03.05/mobile-jobtab.png) |
| Walkthrough capture | [view](screenshots/03.05/desktop-walk2.png) | [view](screenshots/03.05/mobile-walk2.png) |
| Walkthrough report | [view](screenshots/03.05/desktop-walk5.png) | [view](screenshots/03.05/mobile-walk5.png) |

Mission 03.06, in [docs/screenshots/03.06](screenshots/03.06). “Sample” marks the fictional team; Wes Worker joined through an invitation in the test copy.

| | Desktop | Phone |
| --- | --- | --- |
| Team | [view](screenshots/03.06/desktop-team.png) | [view](screenshots/03.06/mobile-team.png) |
| Employee page | [view](screenshots/03.06/desktop-profile.png) | [view](screenshots/03.06/mobile-profile.png) |
| Invite form | [view](screenshots/03.06/desktop-invite-form.png) | [view](screenshots/03.06/mobile-invite-form.png) |
| Invitation link | [view](screenshots/03.06/desktop-invite-link.png) | [view](screenshots/03.06/mobile-invite-link.png) |
| Joining | [view](screenshots/03.06/desktop-invite-join.png) | [view](screenshots/03.06/mobile-invite-join.png) |
| Deactivate | [view](screenshots/03.06/desktop-deactivate.png) | [view](screenshots/03.06/mobile-deactivate.png) |
| Labour cost | [view](screenshots/03.06/desktop-labour.png) | [view](screenshots/03.06/mobile-labour.png) |
| Roles | [view](screenshots/03.06/desktop-permissions.png) | [view](screenshots/03.06/mobile-permissions.png) |
| Owner dashboard | [view](screenshots/03.06/desktop-dashboard.png) | [view](screenshots/03.06/mobile-dashboard.png) |
| Worker, My day | [view](screenshots/03.06/desktop-myday.png) | [view](screenshots/03.06/mobile-myday.png) |
| Opening the link | | [view](screenshots/03.06/mobile-invite-open.png) |
| Wrong login | | [view](screenshots/03.06/mobile-invite-refused.png) |
| My day, no jobs | | [view](screenshots/03.06/mobile-myday-empty.png) |
| Worker menu | | [view](screenshots/03.06/mobile-worker-menu.png) |
| Worker job page | | [view](screenshots/03.06/mobile-worker-job.png) |
| Worker settings | | [view](screenshots/03.06/mobile-worker-settings.png) |
| Worker opening Team | | [view](screenshots/03.06/mobile-worker-refused.png) |

## Known bugs

Numbers are from the audit. Number 5 was fixed in Mission 03.06.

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
| Dashboard, jobs, customers, calendar | Photo storage on staging: photos stay on the device until a bucket is approved |
| Camera, photo library, job galleries, offline queue, approved reports | AI Walkthrough: transcription and report writing |
| Team, invitations, roles, seat limits, hourly pay, My day | Sending invitations by email: the owner copies the link |
| Materials, expenses, search, in-app notices | Inbox, Marketplace, Network |
| Invoice list | Creating or sending invoices, taking payments |
| AI feature on/off switches | AI Receptionist, Live Vision and every other AI action |
| Sample data (staging and localhost only) | Job-site positions, shown for sample records only |

## Manual checks when the founder returns

1. On the live site: complete a real Auth0 login, refresh, finish onboarding, log out, and log in to the same business. Automated tests use a stand-in for Auth0.
2. Approve the deploy. Apply migrations 0007, 0008 and 0009 (`pnpm db:migrate:staging`), then `pnpm deploy:staging`, then `pnpm staging:check`.
3. Open one job in two browser windows, save both, and see the second asked to reload.
4. On a real phone, edit a material and check that the buttons are easy to reach.
5. On a real iPhone and a real Android phone: open Camera, allow it, switch cameras, try the flash, take three photos in airplane mode, and check they are not in the phone's own gallery.
6. At a real address, press Suggest jobs near me. Only sample jobs have positions, so expect “None of your open jobs is close to here”.
7. Remove and add the sample data again to get sample photos.
8. Decide on photo storage: see [Switching on cloud storage](architecture/camera.md#switching-on-cloud-storage).
9. Try an invitation. Sign-ups are off in Auth0, so first create a second test user there with a verified `@example.com` address. Invite that address, open the link in a private window, log in as the test user, and check that only My day and assigned jobs appear. Then deactivate them and see their page stop working.
10. Decide how real employees will get a login: see [Blocked until the founder decides](missions/03.06.md#blocked-until-the-founder-decides).
