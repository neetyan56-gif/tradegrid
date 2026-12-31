import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { drizzle } from 'drizzle-orm/d1';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { canManage, CAPTION_MAX, jobNumber, localDate, PHOTO_CATEGORIES, PHOTO_MAX_BYTES, THUMB_MAX_BYTES, type Page, type Photo, type PhotoCategory, type PhotoFilters, type PhotoJob, type PhotoSetup } from '@tradegrid/shared';
import type { Env } from './env';
import { batch } from './batch';
import { contains, fail, isSample, pageOf, readBody } from './member';
import { daysBetween, jobRows, STATUS, visibleJobs } from './queries';
import { samplePhoto } from './samplePhoto';
import { cleanJpeg, photoStore, storageKind } from './storage';

const details = z.object({ category: z.enum(PHOTO_CATEGORIES, { message: 'Choose a category' }), caption: z.string().trim().max(CAPTION_MAX, `Keep the description under ${CAPTION_MAX} characters`) });
const uploadSchema = details.extend({ jobId: z.string().min(1, 'Choose a job').max(200), takenAt: z.string().datetime() });
const SAMPLE_KEY = 'sample:';
const thumbKey = (key: string) => `${key}/thumb`;
const userOf = (c: Context<Env>) => c.var.user.id;
const mayEdit = (c: Context<Env>, uploadedBy: string | null) => canManage(c.var.member.role) || uploadedBy === userOf(c);

/** Every read of photos goes through here: one business, finished uploads only, and for employees only jobs they are assigned to. */
const visiblePhotos = (c: Context<Env>) => sql`FROM job_files p JOIN files f ON f.workspace_id = p.workspace_id AND f.id = p.file_id
  JOIN jobs j ON j.workspace_id = p.workspace_id AND j.id = p.job_id LEFT JOIN users u ON u.id = f.uploaded_by
  WHERE ${visibleJobs(c.var.member)} AND p.workspace_id = ${c.var.member.workspaceId} AND p.category IS NOT NULL AND f.status = 'ready' AND ${c.var.member.role === 'owner' ? sql`1` : sql`f.visibility = 'assigned_team'`}`;
type Found = { id: string; object_key: string; uploaded_by: string | null; category: PhotoCategory; taken_at: string; number: number | null; timezone: string };
const findPhoto = (c: Context<Env>) => drizzle(c.env.DB).get<Found | undefined>(sql`SELECT p.id, f.object_key, f.uploaded_by, p.category, p.taken_at, j.number, (SELECT timezone FROM workspaces WHERE id = p.workspace_id) AS timezone ${visiblePhotos(c)} AND p.id = ${c.req.param('photoId')}`);

const photos = new Hono<Env>();

/** What the camera needs before it can keep a photo. The key locks waiting photos on the phone, so the next person to use it cannot open them. */
photos.get('/setup', async c => {
  const { id, workspaceId } = c.var.member;
  const secret = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
  await batch(c.env.DB, [sql`INSERT INTO photo_device_keys(membership_id, workspace_id, secret) SELECT ${id}, ${workspaceId}, ${secret} WHERE NOT EXISTS (SELECT 1 FROM photo_device_keys WHERE membership_id = ${id}) ON CONFLICT DO NOTHING`]);
  const { secret: deviceKey } = await drizzle(c.env.DB).get<{ secret: string }>(sql`SELECT secret FROM photo_device_keys WHERE membership_id = ${id} AND workspace_id = ${workspaceId}`);
  return c.json<PhotoSetup>({ storage: storageKind(c.env), deviceKey });
});

/** Jobs a photo can be filed under. The phone compares their coordinates with its own position, which it never sends here. */
photos.get('/jobs', async c => {
  const { id, workspaceId } = c.var.member;
  const q = (c.req.query('q') ?? '').trim().slice(0, 100);
  const located = c.req.query('located') === '1';
  const assigned = sql`EXISTS (SELECT 1 FROM job_assignments me WHERE me.workspace_id = j.workspace_id AND me.job_id = j.id AND me.membership_id = ${id})`;
  const where = [sql`${visibleJobs(c.var.member)} AND j.workspace_id = ${workspaceId} AND j.archived_at IS NULL AND ${STATUS} <> 'cancelled'`];
  if (located) where.push(sql`a.latitude IS NOT NULL AND ${STATUS} <> 'completed'`);
  if (q) where.push(contains(['j.title', 'cu.name', 'cu.company_name', 'a.address_line'], q));
  const rows = await jobRows(drizzle(c.env.DB), c.var.member, sql.join(where, sql` AND `),
    sql`ORDER BY ${STATUS} = 'completed', assigned DESC, ${STATUS} = 'in_progress' DESC, ABS(julianday(j.scheduled_start) - julianday('now')) IS NULL, ABS(julianday(j.scheduled_start) - julianday('now')), j.number DESC LIMIT ${located ? 500 : 30}`,
    sql`, ${assigned} AS assigned`) as unknown as PhotoJob[];
  return c.json(rows.map(({ id, number, title, customer_name, address, status, scheduled_start, latitude, longitude, assigned, sample }): PhotoJob => ({ id, number, title, customer_name, address, status, scheduled_start, latitude, longitude, assigned, sample })));
});

photos.get('/', async c => {
  const db = drizzle(c.env.DB);
  const { page, pageSize, limit } = pageOf(c, 24);
  const query = (key: string) => (c.req.query(key) ?? '').trim().slice(0, 200);
  const day = (key: string) => (/^20\d\d-\d\d-\d\d$/.test(query(key)) && !Number.isNaN(Date.parse(query(key))) ? query(key) : '');
  const filters: SQL[] = [];
  if (query('job')) filters.push(sql`p.job_id = ${query('job')}`);
  if (query('category')) filters.push(sql`p.category = ${query('category')}`);
  if (query('uploader')) filters.push(sql`f.uploaded_by = ${query('uploader')}`);
  if (query('q')) filters.push(contains(['p.caption', 'j.title', 'u.display_name'], query('q')));
  if (day('from') || day('to')) {
    const { timezone } = await db.get<{ timezone: string }>(sql`SELECT timezone FROM workspaces WHERE id = ${c.var.member.workspaceId}`);
    if (day('from')) filters.push(sql`p.taken_at >= ${daysBetween(day('from'), day('from'), timezone).start}`);
    if (day('to')) filters.push(sql`p.taken_at < ${daysBetween(day('to'), day('to'), timezone).end}`);
  }
  const from = sql`${visiblePhotos(c)}${sql.join(filters.map(f => sql` AND ${f}`), sql``)}`;
  const [items, { total }] = await Promise.all([
    db.all<Photo>(sql`SELECT p.id, p.job_id, j.number AS job_number, j.title AS job_title, p.category, p.caption, p.taken_at, f.created_at AS uploaded_at, u.display_name AS uploader, ${isSample('p.id')} AS sample,
      ${canManage(c.var.member.role) ? sql`1` : sql`f.uploaded_by IS ${userOf(c)}`} AS can_edit ${from} ORDER BY p.taken_at DESC, p.id ${limit}`),
    db.get<{ total: number }>(sql`SELECT COUNT(*) AS total ${from}`),
  ]);
  return c.json<Page<Photo>>({ items, total, page, pageSize });
});

/** What the library can be filtered by: jobs and people that have photos this member may see. */
photos.get('/filters', async c => {
  const db = drizzle(c.env.DB);
  const [jobs, people] = await Promise.all([
    db.all<PhotoFilters['jobs'][number]>(sql`SELECT DISTINCT j.id, j.number, j.title ${visiblePhotos(c)} ORDER BY j.number DESC LIMIT 200`),
    db.all<PhotoFilters['people'][number]>(sql`SELECT DISTINCT u.id, u.display_name AS name ${visiblePhotos(c)} AND u.id IS NOT NULL ORDER BY name LIMIT 200`),
  ]);
  return c.json<PhotoFilters>({ jobs, people });
});

/** The only way a picture leaves storage. There is no public or lasting address: every request is checked again. */
photos.get('/:photoId/content', async c => {
  const photo = await findPhoto(c) ?? fail(404, 'Photo not found');
  const sample = photo.object_key.startsWith(SAMPLE_KEY);
  const name = `${jobNumber(photo.number)}-${photo.category}-${localDate(Date.parse(photo.taken_at), photo.timezone)}`;
  const headers = {
    'Content-Type': sample ? 'image/svg+xml' : 'image/jpeg', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox",
    'Content-Disposition': `${c.req.query('download') ? 'attachment' : 'inline'}; filename="${name}.${sample ? 'svg' : 'jpg'}"`,
  };
  if (sample) return c.body(samplePhoto(photo.category, photo.number ?? 0), 200, headers);
  const body = await photoStore(c.env)?.get(c.req.query('size') === 'thumb' ? thumbKey(photo.object_key) : photo.object_key);
  return body ? c.body(body, 200, headers) : fail(404, 'This photo’s file is not available');
});

/**
 * Saves a photo under an id the phone chose, so sending it again after a lost connection never makes a second copy.
 * The row starts as pending, and is shown only once both files are stored.
 */
photos.put('/:photoId', bodyLimit({ maxSize: PHOTO_MAX_BYTES + THUMB_MAX_BYTES + 16_384, onError: c => c.json({ error: 'This photo is too large. The limit is 10 MB.', field: 'photo' }, 413) }), async c => {
  const store = photoStore(c.env);
  if (!store) return c.json({ error: 'Photo storage is not switched on for this site yet.' }, 503);
  const id = z.string().uuid().safeParse(c.req.param('photoId')).data ?? fail(400, 'This photo has no valid id', 'id');
  const { workspaceId } = c.var.member;
  const db = drizzle(c.env.DB);
  const form = await c.req.formData().catch(() => fail(400, 'This upload is incomplete'));
  const input = uploadSchema.safeParse({ jobId: form.get('jobId'), category: form.get('category'), caption: form.get('caption') ?? '', takenAt: form.get('takenAt') });
  if (!input.success) return fail(400, input.error.issues[0]!.message, input.error.issues[0]!.path.join('.'));
  const { jobId, category, caption, takenAt } = input.data;
  const jpeg = async (field: 'photo' | 'thumb', max: number) => {
    const file = form.get(field) as unknown as File | string | null;
    if (!file || typeof file === 'string') return fail(400, 'The picture is missing', field);
    if (file.size > max) return fail(400, 'This photo is too large', field);
    return cleanJpeg(new Uint8Array(await file.arrayBuffer())) ?? fail(400, 'This file is not a JPEG photo', field);
  };
  const [photo, thumb] = [await jpeg('photo', PHOTO_MAX_BYTES), await jpeg('thumb', THUMB_MAX_BYTES)];
  if (!await db.get(sql`SELECT 1 FROM jobs j WHERE ${visibleJobs(c.var.member)} AND j.id = ${jobId}`)) return fail(404, 'You no longer have access to this job', 'jobId');

  const key = `${workspaceId}/${id}`;
  const taken = new Date(Math.min(Date.parse(takenAt), Date.now())).toISOString(); // a phone clock set ahead must not date work in the future
  await batch(c.env.DB, [
    sql`INSERT INTO files(id, workspace_id, object_key, mime_type, size_bytes, uploaded_by, status, visibility) VALUES (${id}, ${workspaceId}, ${key}, 'image/jpeg', ${photo.length}, ${userOf(c)}, 'pending', 'assigned_team') ON CONFLICT(id) DO NOTHING`,
    sql`INSERT INTO job_files(id, workspace_id, job_id, file_id, category, caption, taken_at) SELECT id, workspace_id, ${jobId}, id, ${category}, ${caption || null}, ${taken} FROM files WHERE id = ${id} AND workspace_id = ${workspaceId} AND uploaded_by = ${userOf(c)} AND status = 'pending'
      ON CONFLICT(id) DO UPDATE SET job_id = excluded.job_id, category = excluded.category, caption = excluded.caption, taken_at = excluded.taken_at`,
  ]);
  const saved = await db.get<{ status: string } | undefined>(sql`SELECT status FROM files WHERE id = ${id} AND workspace_id = ${workspaceId} AND uploaded_by = ${userOf(c)}`) ?? fail(409, 'This photo id is already in use');
  if (saved.status !== 'pending') return c.json({ id }); // it arrived before, or was deleted since
  try {
    await Promise.all([store.put(key, photo), store.put(thumbKey(key), thumb)]);
  } catch {
    console.error('Photo storage failed: put');
    return c.json({ error: 'The photo could not be stored. TradeGrid will try again.' }, 503);
  }
  const waiting = sql`EXISTS (SELECT 1 FROM files WHERE id = ${id} AND status = 'pending')`;
  await batch(c.env.DB, [
    // One line of history an hour for each person and job: thirty photos should not push everything else off the dashboard.
    sql`INSERT INTO audit_logs(id, workspace_id, actor_user_id, action, entity_type, entity_id) SELECT ${crypto.randomUUID()}, ${workspaceId}, ${userOf(c)}, 'photo.added', 'job', ${jobId}
      WHERE ${waiting} AND NOT EXISTS (SELECT 1 FROM audit_logs WHERE workspace_id = ${workspaceId} AND entity_type = 'job' AND entity_id = ${jobId} AND action = 'photo.added' AND actor_user_id = ${userOf(c)} AND created_at > datetime('now', '-1 hour'))`,
    sql`UPDATE files SET status = 'ready' WHERE id = ${id} AND status = 'pending'`,
  ]);
  return c.json({ id }, 201);
});

photos.patch('/:photoId', async c => {
  const { category, caption } = await readBody(c, details);
  const photo = await findPhoto(c) ?? fail(404, 'Photo not found');
  if (!mayEdit(c, photo.uploaded_by)) fail(403, 'Only the person who took it, a manager or the owner can change this photo');
  await batch(c.env.DB, [sql`UPDATE job_files SET category = ${category}, caption = ${caption || null} WHERE workspace_id = ${c.var.member.workspaceId} AND id = ${photo.id}`]);
  return c.json({ id: photo.id });
});

/** The photo disappears for everyone first, then its files are removed. If that second step fails, deleting again finishes it. */
photos.delete('/:photoId', async c => {
  const { workspaceId } = c.var.member;
  const photo = await findPhoto(c);
  if (photo && !mayEdit(c, photo.uploaded_by)) fail(403, 'Only the person who took it, a manager or the owner can delete this photo');
  const deleted = photo ? undefined : await drizzle(c.env.DB).get<{ id: string; object_key: string; uploaded_by: string | null } | undefined>(sql`SELECT id, object_key, uploaded_by FROM files WHERE workspace_id = ${workspaceId} AND id = ${c.req.param('photoId')} AND status = 'deleted'`);
  const file = photo ?? deleted;
  if (!file || !mayEdit(c, file.uploaded_by)) return fail(404, 'Photo not found');
  if (photo) await batch(c.env.DB, [
    sql`INSERT INTO audit_logs(id, workspace_id, actor_user_id, action, entity_type, entity_id) SELECT ${crypto.randomUUID()}, ${workspaceId}, ${userOf(c)}, 'photo.deleted', 'job', job_id FROM job_files WHERE workspace_id = ${workspaceId} AND id = ${photo.id}`,
    sql`DELETE FROM job_files WHERE workspace_id = ${workspaceId} AND id = ${photo.id}`,
    sql`UPDATE files SET status = 'deleted' WHERE workspace_id = ${workspaceId} AND id = ${photo.id}`,
  ]);
  if (!file.object_key.startsWith(SAMPLE_KEY)) {
    try { await photoStore(c.env)!.remove([file.object_key, thumbKey(file.object_key)]); }
    catch { console.error('Photo storage failed: remove'); return c.json({ error: 'Nobody can see this photo any more, but its file is not erased yet. Delete it once more.' }, 503); }
  }
  return c.json({ id: file.id });
});
export default photos;
