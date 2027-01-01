# Security review

Done on the code of this release, on 1 January 2027, by the same assistant that wrote it. It is not an outside review. Nothing was changed on Auth0, Cloudflare or the live database.

## Found and fixed

| Finding | Risk | Fix |
| --- | --- | --- |
| The input checker (`zod`) had a published weakness: a very large request could use up memory | High | Updated to 4.6.6, the corrected version, and every request except pictures is now limited to 512 kB |
| The database helper (`drizzle-orm`) had a published weakness with unsafe column names | Low here: column names never come from a user | Updated |
| Login and logout could wait forever if Auth0 did not answer | Medium | They give up after 10 seconds with a clear message |
| Two people editing one customer: the last save silently won | Medium, lost data | The second person is asked to reload |
| A server error did not say which page failed | Low | The log names the route, never the content |
| A note not yet saved could appear on another job | Medium, wrong record | Each job has its own form |
| Money tests failed around midnight | Test only | Tests use a fixed clock. See below |

## Still open

| Finding | Risk | What to do |
| --- | --- | --- |
| The test tool (`vitest` 3) and two parts of the developer tools have published weaknesses | Low. They run on a developer’s computer and in CI, never on the site | Plan an update to `vitest` 4 and a newer `wrangler` |
| One shared site password for everybody | Accepted for a prototype | Cloudflare Access, or remove it at launch |
| Reports about a business are saved, but nobody is told | Must be solved before real businesses join | A person and a page for reports |
| No daily limit on messages and connection requests | The same | Add a limit |
| No automatic export of personal data, and no deletion of an account | Needed before real customers | The planned privacy work |
| No outside security test | Needed before real customers | Hire one |

## Checked

| Area | Result | How it is checked |
| --- | --- | --- |
| Auth0 settings | Code unchanged since the live version, except the 10-second limit | Comparison with the live version, and tests |
| Site password | On. The live site answers 401 without it | Read-only check of the live address, and tests |
| API Worker is private | No public address, no preview address | `deploy.test.ts` |
| Businesses are separate | Every address below a business answers 401 without login and 404 to a stranger | `permissions.test.ts` walks every address, also those added later |
| Owner, manager, employee | An exact list of what each may open. Anything else answers 403 | `permissions.test.ts` |
| Money is for the owner only | No price, wage, profit or invoice reaches others | `operations`, `finance` and `team` tests compare structured answers |
| Workers see their own jobs | Other jobs and their photos answer 404 | `operations.test.ts`, `photos.test.ts` |
| Invitations | They expire, work once, only for that person, and never exceed the seats | `team.test.ts`, also with two people at the same moment |
| Photos | Checked again for every picture. No public links. Place data is removed | `photos.test.ts` |
| Photos waiting on a shared phone | Encrypted for each member. The next person cannot open them | `photos.spec.ts` in a real browser |
| Public profile | An exact list of public fields | `marketplace.test.ts` |
| Messages | Only between businesses that are connected or share work | `network.test.ts` |
| Blocking and reporting | Hides both from each other and stops contact | `network.test.ts` |
| Requests from another website | Every change is refused | `permissions.test.ts` |
| Sessions | End on time, on logout, and when a person is disabled. Only a fingerprint of the session is stored | `auth.test.ts` |
| Plans | Seats and features are enforced on the server | `workspaces.test.ts` |
| AI credits | Cannot be counted twice or spent twice, also at the same moment | `intelligence.test.ts` |
| Passwords and keys in the code | None found in the files or the history | Pattern search |
| Logs | Every place that writes a log was read. None writes names, messages, passwords or tokens | Reading, and `auth.test.ts` |

## The tests that failed at midnight

Two money tests failed when they ran while the date changed: a record was saved on one day and compared on the next. Running them again would have hidden it. Now every server test runs on a fixed clock, so the time of day cannot change the result. No check was removed.
