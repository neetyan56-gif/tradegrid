# TradeGrid Camera: requirements for Mission 03.05

Approved for planning only. Nothing here is built.

Employees take work photos inside TradeGrid. They go to the company's private storage and are organised by job. Personal photos stay in the phone's own camera roll.

## Rules that must hold

- TradeGrid uploads only photos taken in its own camera, or picked one by one. It never scans or syncs the camera roll.
- Location is read once, when a work photo is taken, and only with permission. No background or continuous tracking. The camera works fully without location.
- GPS only **suggests** a job. The employee confirms it, and suggestions come only from jobs assigned to them.
- Photos are private to the workspace. No public storage addresses.

## What the database already has

| Need | Existing |
|---|---|
| Workspace, person and role | `memberships`, checked by `requireMember` |
| Job and who works on it | `jobs`, `job_assignments` |
| Stored file | `files`: `object_key`, type, size, uploader, `status` (pending, ready, quarantined, deleted), `visibility` (assigned team or owner only) |
| Photo on a job | `job_files` |
| Job site | `customer_addresses`, with optional `latitude` and `longitude` since migration 0006. Only sample records have them |
| Name to file photos under | `jobs.number`, shown as JOB-0001, unique per business |
| Who may see a job | `visibleJobs` in `apps/api/src/queries.ts` |
| Place in the app | Company Photos, and a Photos tab on every job. Both are labelled Preview and accept nothing |

Foreign keys on `(workspace_id, id)` already stop a photo being attached to another company's job.

## What is missing

- **Migration, additive:** a photo table keyed to `files`: capture time, optional latitude, longitude and accuracy, optional caption, and how the job was chosen.
- **R2:** one private bucket per environment, bound to the API Worker. Object keys `workspace/<workspace id>/<file id>`, made by the server.
- **Upload:** the server checks membership and job assignment, creates a `pending` file, takes the bytes, checks the real type and size, then marks it `ready`.
- **Viewing:** always through the API, which checks membership and `visibility` first.
- **Permissions:** employees see photos of jobs they are assigned to; owners and managers see all. Who may delete is undecided.

## To decide first

1. Storage per plan. R2's free allowance is limited and enabling it may need payment details, which conflicts with the $0 budget.
2. How long photos are kept, and what happens when an employee leaves or a workspace closes.
3. Whether customers ever see photos, and whether location is removed from shared copies (recommended).
4. Offline capture. A browser app can queue photos, but reliable background upload needs a native app.
5. How job addresses become coordinates without a paid service.
