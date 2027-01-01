# Limitations

Say these before somebody finds them.

## Not connected

- **No phone line.** The receptionist follows scripts.
- **No AI company.** Every AI answer is prepared or made by fixed rules.
- **No live video.** Live Vision uses drawings or one camera picture that stays on the device.
- **No email or text messages.** The owner copies invitation links and sends invoices themselves.
- **No suppliers.** Material Finder is a concept in the demo. It knows five plumbing materials, and every supplier, price and distance is made up.
- **No payments.** Payments are written down by hand.
- **No photo storage on staging.** Photos stay in the browser of the phone that took them. A lost phone or cleared browser means lost photos.

## Not built

Quotes, recurring jobs, customer reminders, route planning, maps, time clock, payroll, accounting links, a customer login, and an app in the phone stores.

## Limits that are on purpose

- New people cannot sign up. Auth0 sign-ups are off.
- An account owns one business, and a business has one trade.
- The whole site sits behind a shared password and is hidden from search engines.
- Marketplace, Network, sample data and AI simulations exist on staging and on a developer’s computer only.
- Hours are a total for a job, not for each worker. Labour cost is shown as a range when it is not certain.
- A job-site position exists for sample jobs only, so “jobs near me” suggests only those.

## Not proven

- The automated tests use a stand-in for Auth0. The founder tested the real login on staging by hand.
- The founder tested the camera on one real phone. Other phones were not tested: a computer pretended to be a phone.
- Browsers other than Chromium were not tested.
- Nobody outside the team has used it. No pilot, no interviews, no measured time saved.
- The AI answers say nothing about how good a real AI would be.
- The licences of the 15 website photographs were not confirmed on the original pages. See [Marketing pictures](../architecture/marketing-assets.md).
- The privacy and terms pages are drafts, not legal texts.
