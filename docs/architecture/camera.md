# Camera and photo storage

Built in [Mission 03.05](../missions/03.05.md).

## Rules that must hold

- TradeGrid never reads or writes the phone's own photo gallery. Photos come from TradeGrid's camera, or one at a time from the phone's camera app when a browser has no live camera.
- Location is read once, when someone presses **Suggest jobs near me**. It is compared on the phone, and is never sent, saved or followed.
- Location only suggests. A photo is filed under a job only after a person taps that job.
- No photo has a public or lasting address. Every picture goes through the API, which checks the person again.

## How a photo travels

1. The phone draws the picture again as a JPEG (2,560 pixels at most) with a small copy. This leaves hidden details such as place and device behind.
2. It is locked and saved on the device, then uploaded. A lost connection only means it waits.
3. The API checks membership, job assignment, size and content, and removes hidden details again. It writes a `pending` file, stores both pictures, then marks it `ready`. Only `ready` photos are shown.
4. The phone deletes its copy after the server confirms.

The phone chooses the photo's id, so sending it twice keeps one copy.

## Where things are

| Part | Place |
|---|---|
| Storage interface | `apps/api/src/storage.ts` |
| Routes and permissions | `apps/api/src/photos.ts` (every read uses `visiblePhotos`) |
| Tables | `files`, `job_files` (same id), `job_reports`, `photo_device_keys` |
| Files | `<workspace id>/<photo id>` and `…/thumb`, in one private bucket per environment |
| Waiting photos | IndexedDB, `apps/web/src/photoQueue.tsx` |
| Job suggestions | `suggestJobs` in `packages/shared/src/photos.ts`: within 200 m plus the phone's own uncertainty; none when that is over 300 m |

## Who may do what

| | Owner | Manager | Employee |
|---|---|---|---|
| See, download | All jobs | All jobs | Assigned jobs |
| Add | All jobs | All jobs | Assigned jobs |
| Edit, delete | All | All | Photos they took, on assigned jobs |

## A shared phone

Waiting photos are encrypted (AES-GCM) with a random key per member. The key comes from the server after sign-in and is held in memory only. Another account cannot list or open them. If someone is removed from the business, photos they never uploaded cannot be opened again.

## Storage today

| Where | Storage |
|---|---|
| A developer's computer | A folder that imitates R2, through Wrangler. No account needed |
| Staging | **None.** Photos stay on the device that took them, and the app says so on every photo screen |
| Production | None |

The app reports which one is in use from the bucket binding, so it cannot claim cloud storage that is not there.

## Switching on cloud storage

Cloudflare R2 needs a payment method on the account, so only the founder can decide this. It includes 10 GB of storage, 1 million writes and 10 million reads a month at no charge; use beyond that is billed ([prices](https://developers.cloudflare.com/r2/pricing/)). An average photo is expected to be well under 1 MB, so 10 GB is roughly ten thousand photos. That is an estimate, not a measurement.

1. In the Cloudflare dashboard, open **R2** and activate it. Set a billing alert.
2. Create the bucket. Leave public access and the `r2.dev` address **off**.

   ```bash
   pnpm -C apps/api exec wrangler r2 bucket create tradegrid-photos-staging
   ```

3. In `apps/api/wrangler.jsonc`, inside `env.staging`, add:

   ```jsonc
   "r2_buckets": [{ "binding": "PHOTOS", "bucket_name": "tradegrid-photos-staging" }],
   ```

   Update the storage test in `apps/api/tests/deploy.test.ts` in the same commit. It fails on purpose until then.
4. Deploy. Photos waiting on phones upload the next time their owner opens TradeGrid.

## Still to decide

1. How much storage each plan includes. The app invents no limit today.
2. How long photos are kept when an employee leaves or a business closes.
3. Whether customers ever see photos inside TradeGrid.
4. How real addresses become coordinates without a paid service. Until then only sample jobs can be suggested.
