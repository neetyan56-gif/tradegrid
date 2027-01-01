# Marketplace and Network

One server part for both, behind `requireStaging` (404 on production) and `requireManager`. Code: `apps/api/src/connect.ts` (who sees whom), `marketplace.ts`, `network.ts`, `sampleNetwork.ts`. Pages: `Marketplace.tsx`, `BusinessProfile.tsx`, `Network.tsx`, `Growth.tsx`.

## What is public

`business_profiles.public_json` is the only source of public information. `profileSchema` lists its fields and is applied when saving and again when reading, so a field that is not on the list cannot leave.

- It is never filled from private records. The first proposal holds the business name and industry only.
- The logo is a copy, made when the owner ticks it and removed when they untick it.
- Business ids seen by others are profile ids. Workspace ids are never sent.
- Customers, jobs, addresses, wages, photos and invoices are not read by any of these queries.
- Tests compare the whole answer with an exact field list, so a new field fails the test until someone decides it is public.

## Who sees whom

`visible(me)` in `connect.ts` is used by every query that shows a business:

1. Itself.
2. Its own fictional businesses (`demo_for`). No other workspace sees them.
3. Other accounts that are `published`.
4. Never a business blocked by either side, or an archived one.

## Fictional businesses

Each is a real row in `workspaces` with no members, so nobody can log in to it. **Remove sample data** deletes them and everything between them and the owner. Records the owner made for themselves stay.

`?as=<profile id>` lets an owner act for one of their own fictional businesses. It runs through the same checks as a real business, and the id must have `demo_for` equal to the owner's workspace.

## Everything ends in one queue

```
service request  ->  requests (source marketplace)
accepted referral -> requests (source referral)      -> owner decides -> job -> calendar
chosen for work  ->  requests (source opportunity)
```

`requests` is the queue the AI receptionist already uses, so there is one place to decide and one way to make a job.

## Two people at once

Every decision is a guarded update: when the record has moved on, a required column would become empty, the database refuses, and the whole batch is undone. The person gets "already decided". Doubles are stopped by unique indexes, not by looking first.

## Before real businesses join

- A page and a person for reports.
- A limit on how many connection requests and messages a business may send in a day.
- Terms, privacy text and a decision on who checks businesses.
- Payments and commission need a payment company and legal advice. Today commission is arithmetic only.
