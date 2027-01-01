# Deployment checklist

**Do not start before the founder has approved this release.** It changes the staging site only. There is no command for production.

What is live now: `a4b7100`, with migrations up to 0012.

Everything runs on your own computer, in the `tradegrid` folder, in PowerShell.

## Mission 03.14: the short way

Only the website changed. There is **no migration**, no new package and no change to `apps/api/wrangler.jsonc`, so your own database ID stays where it is.

```bash
git status
```

Only `apps/api/wrangler.jsonc` should be listed. If there is more, stop and ask.

```bash
git pull --ff-only
```

Look at it on your own computer first. Stop with Ctrl+C.

```bash
pnpm dev
```

Open http://localhost:5173/demo?stop=1.

**Only after you have approved it:**

```bash
pnpm deploy:staging
```
```bash
pnpm staging:check
```

Then open `/demo?stop=1` on staging and go through it once. To go back, see [Going back](#going-back).

---

The rest of this page is the long way. It was written for the release before this one, which added migrations 0007 to 0012. Use it again when a release brings migrations.

## 1. Get the release, and keep your own database ID

Your copy of `apps/api/wrangler.jsonc` holds the staging database ID, and GitHub does not. This release also changes that file, so a plain `git pull` would stop. These steps put your line aside and bring it back.

```bash
git status
```

Only `apps/api/wrangler.jsonc` should be listed. If there is more, stop and ask.

```bash
git switch feature/staging-deployment
```
```bash
git stash
```
```bash
git pull --ff-only
```
```bash
git stash pop
```
```bash
git diff
```

Expect exactly one changed line: your `database_id`. If you see words like `<<<<<<<`, stop and ask.

```bash
pnpm install --frozen-lockfile
```

## 2. Make a copy of the database

```bash
pnpm -C apps/api exec wrangler d1 export tradegrid-staging --env staging --remote --output ../../../tradegrid-staging-before-0012.sql
```

The file lands next to the project folder, not inside it. Do not upload it anywhere.

Then write down the moment you can go back to:

```bash
pnpm -C apps/api exec wrangler d1 time-travel info DB --env staging
```

Keep the **bookmark** it prints.

## 3. Migrate, then deploy

The order matters. The live version works on the new database, but the new version does not work on the old one.

```bash
pnpm db:migrate:staging
```

Expect 0007, 0008, 0009, 0010, 0011 and 0012, each with a check mark.

```bash
pnpm deploy:staging
```

This runs the type check and all server tests first, and stops if one fails. A yellow warning that `r2_buckets` is not in `env.staging` is expected: photo storage is off on purpose.

```bash
pnpm staging:check
```

Every line should say `ok`.

## 4. Look at it

Open `https://tradegrid-staging.pages.dev`, enter the site password, log in, and check that your business, jobs and customers are still there. Then follow [MANUAL-TEST-CHECKLIST](MANUAL-TEST-CHECKLIST.md).

To get the new sample photos, requests and businesses: Settings, remove the sample data, and add it again. Your own records stay.

## Going back

**The site is wrong, the data is fine.** Go back to the old version and leave the database alone. Version `2d2936c` was tested on a database with all twelve migrations and works.

1. Cloudflare dashboard, **Workers & Pages**, `tradegrid-staging`, **Deployments**, choose the earlier one, **Rollback**.
2. Then the API:

```bash
pnpm -C apps/api exec wrangler rollback --env staging
```

**The data is wrong.** This throws away everything saved after the bookmark. The free plan keeps 7 days.

```bash
pnpm -C apps/api exec wrangler d1 time-travel restore DB --env staging --bookmark PASTE_THE_BOOKMARK
```

Also roll back the site and the API, because the restored database is the old one.

**A migration stops halfway.** Each file is applied completely or not at all, and finished files stay. Copy the message, do not edit the database by hand, and ask. The live version keeps working meanwhile.

## The migrations

| File | What it adds | Changes saved data? |
| --- | --- | --- |
| `0007_read_indexes` | Four indexes, so pages read less | No |
| `0008_photos` | Photo details, reports, device keys | No |
| `0009_team` | Job title and phone for people and invitations | No |
| `0010_finance` | Billing details, tax, discounts, payment method, receipts | No |
| `0011_intelligence` | Details for requests, calls, messages and vision | No |
| `0012_marketplace_network` | Public profiles, services, connections, messages, blocks, reports | No |

Tested: a database like the live one, at 0006 and with records in it, goes through all six with every record unchanged. AI credit splits stay the same. Sample records can still be removed. A test refuses any future migration that deletes or rebuilds something.

## Do not

- Do not add an R2 bucket, a payment method or an AI key.
- Do not change Auth0.
- Do not merge to `main`.
