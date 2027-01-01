# Technical architecture

```
browser ── site password ──┬── web app (React)
                           └── /api ── private connection ── API Worker (Hono) ──┬── D1 database
                                                                                 ├── Auth0 login
                                                                                 ├── photo storage   not switched on
                                                                                 └── AI and phone    not connected, simulated
```

| Part | Choice | Why |
| --- | --- | --- |
| Website and app | React, TypeScript, Vite | One code base for computer and phone |
| Server | Cloudflare Workers with Hono | No server to look after, and free at this size |
| Database | Cloudflare D1 (SQLite) | Real transactions, and it can be restored to an earlier moment |
| Login | Auth0 | TradeGrid never sees or stores a password |
| Tests | Vitest and Playwright | Real database, real browser |

## Choices worth explaining

- **One address.** The browser talks only to the website. The API has no public address.
- **The server decides.** Every request proves the login, the membership and the role before reading anything. One test walks every address in the API and checks who may open it.
- **Money is whole cents.** No rounding surprises. Totals are worked out on the server.
- **Two people at once.** Accepting, paying and inviting are single, guarded database steps. Pressing twice, or two people pressing together, cannot count twice.
- **AI behind a socket.** Six interfaces wait for a provider. Today a simulation fills them. The credit accounting, time limits and answer checks around them are real and tested.
- **Photos wait safely.** Without signal they stay on the phone, encrypted for that person.

## Size of the free setup

100,000 requests a day for the website and API together, and 50 database questions for one request. The second limit is guarded by a test. This is enough for a pilot, not for a launch.

More: [architecture](../architecture/README.md), [API](../api/README.md), [security review](SECURITY-REVIEW.md).
