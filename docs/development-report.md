# Development report

Work done on `feature/staging-deployment` while the founder is away. Updated after every mission. Nothing here is deployed or merged until the founder approves it.

**Live on staging:** `a4b7100`, deployed and tested by the founder on 2027-01-01, with a real login and a real phone camera. **Waiting for approval:** Mission 03.14.

## Missions

| Mission | Commit | Tests |
| --- | --- | --- |
| 03.03 Owner dashboard, design system and core operations | `cdab7e4`, `13db147`, `2d2936c` | 108 API, 32 browser |
| Audit fixes 1 to 4 | `ebf1abf` | 111 API, 33 browser |
| [03.05 Camera, photo library and walkthroughs](missions/03.05.md) | `921b592` | 148 API, 41 browser |
| [03.06 Employees, invitations and the field worker app](missions/03.06.md) | `40b1d7c` | 180 API, 44 browser |
| [03.07 Invoices, expenses and job profit](missions/03.07.md) | `369f317` | 227 API, 50 browser |
| [03.08 AI Intelligence and provider architecture](missions/03.08.md) | `3f7acc1` | 280 API, 56 browser |
| [03.11 Public website and brand](missions/03.11.md) | `629ca64`, `1debd99` | 281 API, 68 browser |
| [03.09 Marketplace and growth](missions/03.09.md), [03.10 Professional Network](missions/03.10.md) | `89f95c3`, `8a20161`, `12e2cfd`, `7c45092` | 331 API, 71 browser |
| [03.12 Mobile, polish and security](missions/03.12.md), [03.13 Founder sprint](missions/03.13.md) | `b0a1ae4` to `a4b7100` | 339 API, 74 browser |
| [03.14 Founder demo and Material Finder](missions/03.14.md) | the newest commit | 339 API, 81 browser |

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

### Mission 03.07

Invoices from jobs, payments, a printable invoice, better expenses, a labelled receipt demonstration, job profit and a money summary. How each figure is worked out is in [Mission 03.07](missions/03.07.md).

### Mission 03.08

An AI overview, a receptionist with a playable simulated call, Live Vision, an inbox and an invoice assistant, all ending in a request the owner decides on. Behind them: monthly credit renewal, safe credit counting and sockets for AI companies. No company is connected and no credits are used. What is real and what is not is in [Mission 03.08](missions/03.08.md); the technical side is in [AI providers](architecture/ai-providers.md).

### Mission 03.11

A public website with its own look, 21 pages, menus for desktop and phone, and a demo of a fictional plumbing company that never touches real records. Every feature is labelled as working, simulated or planned. No migration and no change to the server, permissions or Auth0. Choices, measurements and limits are in [Mission 03.11](missions/03.11.md); photo licences are in [Marketing pictures](architecture/marketing-assets.md).

### Missions 03.09 and 03.10

A marketplace and a network on one shared public profile: search in six trades, services, requests that become jobs, exact 5% commission, connections, subcontracting, referrals, messages between businesses that know each other, and a growth page counted from saved records. All businesses and customers are fictional, on staging only. Details: [Marketplace](missions/03.09.md), [Network](missions/03.10.md), [how it is built](architecture/marketplace-network.md).

### Missions 03.12 and 03.13

Every page checked at seven widths, known bugs fixed, a security review, a tested way from the live database to the new one and back, a guided demo with 13 stops, and the [founder sprint documents](founder-sprint/README.md).

### Mission 03.14

The demo as a presentation in three lengths, with one story, presenter notes, keys and full screen, and a concept for finding materials. Only the public demo, its tests and the founder documents changed.

## Pending database migrations

None. The ones below came with `a4b7100`, which the founder deployed.

| Migration | What it does | Risk |
| --- | --- | --- |
| `0007_read_indexes.sql` | Adds four indexes (lookup lists). Changes no table and no saved data | Low. The app also works without it, but reads more rows |
| `0008_photos.sql` | Adds photo details to `job_files` and two tables. Changes no saved data | Low, but **required before deploying**: photos and sample data need it |
| `0009_team.sql` | Adds five optional columns (name, job title, phone) and one index. Changes no saved data | Low, but **required before deploying**: Team, invitations and sample data need it |
| `0010_finance.sql` | Adds one table, optional columns on invoices, payments and job costs, and four indexes. Changes no saved data | Low, but **required before deploying**: the dashboard, jobs, invoices and expenses need it |
| `0011_intelligence.sql` | Adds detail columns to five tables and three indexes. Changes no saved data | Low, but **required before deploying**: the AI pages and sample data need it |
| `0012_marketplace_network.sql` | Adds seven tables, optional columns on profiles, services, bookings, connections and referrals, and indexes. Changes no saved data | Low, but **required before deploying**: Marketplace, Network, the dashboard and sample data need it |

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

Mission 03.07, in [docs/screenshots/03.07](screenshots/03.07). Fictional business, customers and payments. The printed page is [here](screenshots/03.07/printed-1.png), and as a [PDF](screenshots/03.07/invoice.pdf).

| | Desktop | Phone |
| --- | --- | --- |
| Invoices | [view](screenshots/03.07/desktop-invoices.png) | [view](screenshots/03.07/phone-invoices.png) |
| New invoice from a job | [view](screenshots/03.07/desktop-editor.png) | [view](screenshots/03.07/phone-editor.png) |
| Invoice, partly paid | [view](screenshots/03.07/desktop-invoice-part.png) | [view](screenshots/03.07/phone-invoice-part.png) |
| Recording a payment | [view](screenshots/03.07/desktop-payment.png) | [view](screenshots/03.07/phone-payment.png) |
| Expenses | [view](screenshots/03.07/desktop-expenses.png) | [view](screenshots/03.07/phone-expenses.png) |
| Receipt demonstration | [view](screenshots/03.07/desktop-scan.png) | [view](screenshots/03.07/phone-scan.png) |
| Checking a receipt | [view](screenshots/03.07/desktop-scan-check.png) | [view](screenshots/03.07/phone-scan-check.png) |
| Job profit | [view](screenshots/03.07/desktop-profit.png) | [view](screenshots/03.07/phone-profit.png) |
| Profit not known yet | [view](screenshots/03.07/desktop-profit-missing.png) | [view](screenshots/03.07/phone-profit-missing.png) |
| Invoice details in Settings | [view](screenshots/03.07/desktop-settings.png) | [view](screenshots/03.07/phone-settings.png) |
| Owner dashboard | [view](screenshots/03.07/desktop-dashboard.png) | [view](screenshots/03.07/phone-dashboard.png) |

Mission 03.08, in [docs/screenshots/03.08](screenshots/03.08). Every caller, message and scene is fictional or drawn.

| | Desktop | Phone |
| --- | --- | --- |
| AI Intelligence | [view](screenshots/03.08/desktop-intelligence.png) | [view](screenshots/03.08/phone-intelligence.png) |
| Choosing a call | [view](screenshots/03.08/desktop-receptionist-start.png) | [view](screenshots/03.08/phone-receptionist-start.png) |
| Call in progress | [view](screenshots/03.08/desktop-call-live.png) | [view](screenshots/03.08/phone-call-live.png) |
| Call and request | [view](screenshots/03.08/desktop-call-done.png) | [view](screenshots/03.08/phone-call-done.png) |
| Request to job | [view](screenshots/03.08/desktop-request-to-job.png) | [view](screenshots/03.08/phone-request-to-job.png) |
| Dangerous call | [view](screenshots/03.08/desktop-emergency-call.png) | [view](screenshots/03.08/phone-emergency-call.png) |
| Receptionist settings | [view](screenshots/03.08/desktop-receptionist-settings.png) | [view](screenshots/03.08/phone-receptionist-settings.png) |
| Review queue | [view](screenshots/03.08/desktop-queue.png) | [view](screenshots/03.08/phone-queue.png) |
| Inbox list |  | [view](screenshots/03.08/phone-inbox-list.png) |
| Inbox message | [view](screenshots/03.08/desktop-inbox.png) | [view](screenshots/03.08/phone-inbox.png) |
| Dangerous message | [view](screenshots/03.08/desktop-inbox-danger.png) | [view](screenshots/03.08/phone-inbox-danger.png) |
| Live Vision start | [view](screenshots/03.08/desktop-vision-start.png) | [view](screenshots/03.08/phone-vision-start.png) |
| Session, leak | [view](screenshots/03.08/desktop-vision-leak.png) | [view](screenshots/03.08/phone-vision-leak.png) |
| Session, danger | [view](screenshots/03.08/desktop-vision-dark.png) | [view](screenshots/03.08/phone-vision-dark.png) |
| Session, ice | [view](screenshots/03.08/desktop-vision-ice.png) | [view](screenshots/03.08/phone-vision-ice.png) |
| Session summary | [view](screenshots/03.08/desktop-vision-summary.png) | [view](screenshots/03.08/phone-vision-summary.png) |
| AI Invoice Builder | [view](screenshots/03.08/desktop-invoice-assist.png) | [view](screenshots/03.08/phone-invoice-assist.png) |
| AI credits | [view](screenshots/03.08/desktop-credits.png) | [view](screenshots/03.08/phone-credits.png) |

Mission 03.11, in [docs/screenshots/03.11](screenshots/03.11). Whole pages, from a local copy of staging. Photographs are credited in [Marketing pictures](architecture/marketing-assets.md).

| | Desktop | Phone |
| --- | --- | --- |
| Home | [view](screenshots/03.11/desktop-home.png) | [view](screenshots/03.11/phone-home.png) |
| Product menu | [view](screenshots/03.11/desktop-menu.png) | [view](screenshots/03.11/phone-menu.png) |
| Showcase, Document | [view](screenshots/03.11/desktop-showcase-document.png) |  |
| Showcase, Automate | [view](screenshots/03.11/desktop-showcase-automate.png) |  |
| Showcase, Connect | [view](screenshots/03.11/desktop-showcase-connect.png) |  |
| Business Management | [view](screenshots/03.11/desktop-business-management.png) |  |
| TradeGrid Camera | [view](screenshots/03.11/desktop-camera.png) | [view](screenshots/03.11/phone-camera.png) |
| AI Intelligence | [view](screenshots/03.11/desktop-ai.png) | [view](screenshots/03.11/phone-ai.png) |
| Plumbing | [view](screenshots/03.11/desktop-plumbing.png) |  |
| HVAC | [view](screenshots/03.11/desktop-hvac.png) | [view](screenshots/03.11/phone-hvac.png) |
| Roofing | [view](screenshots/03.11/desktop-roofing.png) |  |
| Pricing | [view](screenshots/03.11/desktop-pricing.png) | [view](screenshots/03.11/phone-pricing.png) |
| About | [view](screenshots/03.11/desktop-about.png) |  |
| Demo dashboard | [view](screenshots/03.11/desktop-demo.png) | [view](screenshots/03.11/phone-demo.png) |
| Demo AI request | [view](screenshots/03.11/desktop-demo-request.png) |  |

Missions 03.09 and 03.10, in [03.09](screenshots/03.09) and [03.10](screenshots/03.10). Every business, customer and message is fictional.

| | Desktop | Phone |
| --- | --- | --- |
| Marketplace | [view](screenshots/03.09/desktop-market.png) | [view](screenshots/03.09/phone-market.png) |
| One trade | [view](screenshots/03.09/desktop-trade.png) | [view](screenshots/03.09/phone-trade.png) |
| Businesses | [view](screenshots/03.09/desktop-businesses.png) | [view](screenshots/03.09/phone-businesses.png) |
| Service and request form | [view](screenshots/03.09/desktop-service.png) | [view](screenshots/03.09/phone-service.png) |
| Business page | [view](screenshots/03.09/desktop-business.png) | [view](screenshots/03.09/phone-business.png) |
| Requests and commission | [view](screenshots/03.09/desktop-requests.png) | [view](screenshots/03.09/phone-requests.png) |
| My services | [view](screenshots/03.09/desktop-listings.png) | [view](screenshots/03.09/phone-listings.png) |
| Editing a service | [view](screenshots/03.09/desktop-listing.png) | [view](screenshots/03.09/phone-listing.png) |
| My public profile | [view](screenshots/03.09/desktop-profile.png) | [view](screenshots/03.09/phone-profile.png) |
| Growth | [view](screenshots/03.09/desktop-growth.png) | [view](screenshots/03.09/phone-growth.png) |
| Inbox | [view](screenshots/03.09/desktop-inbox.png) | [view](screenshots/03.09/phone-inbox.png) |
| Owner dashboard | [view](screenshots/03.09/desktop-dashboard.png) | [view](screenshots/03.09/phone-dashboard.png) |
| Website, Marketplace | [view](screenshots/03.09/desktop-website.png) | [view](screenshots/03.09/phone-website.png) |
| Public demo | [view](screenshots/03.09/desktop-demo.png) | [view](screenshots/03.09/phone-demo.png) |
| Network | [view](screenshots/03.10/desktop-network.png) | [view](screenshots/03.10/phone-network.png) |
| Finding businesses | [view](screenshots/03.10/desktop-directory.png) | [view](screenshots/03.10/phone-directory.png) |
| Subcontracting | [view](screenshots/03.10/desktop-work.png) | [view](screenshots/03.10/phone-work.png) |
| Referrals | [view](screenshots/03.10/desktop-referrals.png) | [view](screenshots/03.10/phone-referrals.png) |
| Messages | [view](screenshots/03.10/desktop-list.png) | [view](screenshots/03.10/phone-list.png) |
| One conversation | [view](screenshots/03.10/desktop-messages.png) | [view](screenshots/03.10/phone-messages.png) |
| Website, Network | [view](screenshots/03.10/desktop-website.png) |  |

The release pictures are in [the founder sprint folder](founder-sprint/README.md#screenshots).

## Known bugs

Numbers 1 to 8, 10 and 11 from the audit are fixed.

- **9.** An unused owner-only address, `/financials`, still returns wages. Nobody else can open it.

Open risks are in the [security review](founder-sprint/SECURITY-REVIEW.md#still-open).

Limits that are decisions, not bugs, are in [Mission 03.03](missions/03.03.md).

## Functional and simulated

| Works on real records | Simulated or preview only |
| --- | --- |
| Sign-in, onboarding, business settings | Plans and credits: every plan is a demo, nothing is charged or used |
| Dashboard, jobs, customers, calendar | Photo storage on staging: photos stay on the device until a bucket is approved |
| Camera, photo library, job galleries, offline queue, approved reports | AI Walkthrough: transcription and report writing |
| Team, invitations, roles, seat limits, hourly pay, My day | Sending invitations by email: the owner copies the link |
| Materials, expenses, search, in-app notices | Marketplace and Network: fictional businesses and customers, staging only |
| Public profile, services, connections, referrals, subcontracting, messages and growth counts between staging accounts | Commission: arithmetic only, no money moves |
| Invoices, payments written down by hand, print to PDF, expenses, job profit, exports | Delivering invoices, taking payments online, reading receipts (demonstration with fictional receipts) |
| AI switches, receptionist settings, safety rules, request review and request to job, credit renewal | Calls, messages, picture observations and wording: labelled demonstrations, no credits used |
| Public website, menus, pricing from the plan catalogue | `/demo`, in three lengths, with a Material Finder concept: fictional data kept in the browser, forgotten on reload |
| Sample data (staging and localhost only) | Job-site positions, shown for sample records only |

## Manual checks when the founder returns

The short list for this release is the [manual test checklist](founder-sprint/MANUAL-TEST-CHECKLIST.md), and the exact steps to deploy are in the [deployment checklist](founder-sprint/DEPLOYMENT-CHECKLIST.md). The long list by mission:

1. On the live site: complete a real Auth0 login, refresh, finish onboarding, log out, and log in to the same business. Automated tests use a stand-in for Auth0.
2. Approve the deploy. Apply migrations 0007 to 0012 (`pnpm db:migrate:staging`), then `pnpm deploy:staging`, then `pnpm staging:check`.
3. Open one job in two browser windows, save both, and see the second asked to reload.
4. On a real phone, edit a material and check that the buttons are easy to reach.
5. On a real iPhone and a real Android phone: open Camera, allow it, switch cameras, try the flash, take three photos in airplane mode, and check they are not in the phone's own gallery.
6. At a real address, press Suggest jobs near me. Only sample jobs have positions, so expect “None of your open jobs is close to here”.
7. Remove and add the sample data again to get sample photos.
8. Decide on photo storage: see [Switching on cloud storage](architecture/camera.md#switching-on-cloud-storage).
9. Try an invitation. Sign-ups are off in Auth0, so first create a second test user there with a verified `@example.com` address. Invite that address, open the link in a private window, log in as the test user, and check that only My day and assigned jobs appear. Then deactivate them and see their page stop working.
10. Decide how real employees will get a login: see [Blocked until the founder decides](missions/03.06.md#blocked-until-the-founder-decides).
11. In Settings, Invoices, enter made-up business details and a tax. Open a sample job, choose Create invoice, save, print it, mark it as sent, and record a made-up payment. Check that the dashboard follows.
12. Print one invoice from the browser and the printer you really use.
13. Before real invoices go out, ask an accountant to check the tax lines and the wording.
14. Open AI Intelligence, start the 2 a.m. call, and turn the request into a job. Then play the dangerous call and read what the caller is told.
15. Load the example messages in Inbox, turn AI inbox on first if needed, and decide on each one.
16. Decide whether unused AI credits should carry over. Today they do not.
17. Before choosing AI or phone companies, read [Connecting a real one](architecture/ai-providers.md#connecting-a-real-one).
18. Walk through the public site on your own phone and computer, and read every headline. Say where the words do not sound like you.
19. Before launch: check each photo licence and the people in them ([list](architecture/marketing-assets.md#flagged-not-verified)), have a lawyer write the privacy and terms pages, and choose a contact address.
20. Remove and add the sample data again to get the fictional businesses. Open Marketplace, choose a trade, open a service and send a request. Under Requests, Sent to others, answer for the fictional business.
21. Under Requests, For my business, accept the $200 request, check $10 and $190, press Create job, and find it in the calendar.
22. In My profile, type a phone number in the description and see it refused. Then press Preview and check that nothing private is shown.
23. In Network, accept a connection, write a message, and prepare and approve a referral. Then block a business and see it disappear.
24. With two staging accounts: publish one profile and check that the other account sees only what the preview showed.
25. Before real businesses or customers join, decide on the points in [Before real businesses join](architecture/marketplace-network.md#before-real-businesses-join).
