import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { distance, draftReport, PHOTO_MAX_BYTES, suggestJobs, type Activity, type JobDetail, type JobReport, type Page, type Photo, type PhotoFilters, type PhotoJob, type PhotoSetup } from '@tradegrid/shared';
import app from '../src/index';
import type { Env } from '../src/env';
import { cleanJpeg } from '../src/storage';
import { createWorkspace, ORIGIN, register, send, setup } from './helpers';

const segment = (marker: number, body: number[]) => [0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 255, ...body];
const letters = (text: string) => [...text].map(c => c.charCodeAt(0));
const SECRET = 'Exif GPS 43.77,-79.25 Phone of Wes';
/** The structure of a real JPEG, with the hidden parts a phone adds. `mark` makes one picture different from another. */
const jpeg = (mark = 'picture', { personal = true, size = 0 } = {}) => new Uint8Array([0xff, 0xd8, ...segment(0xe0, letters('JFIF\0')), ...(personal ? [...segment(0xe1, letters(SECRET)), ...segment(0xfe, letters('comment'))] : []),
  ...segment(0xc0, [8, 0, 40, 0, 60, 1, 1, 0x11, 0]), ...segment(0xda, [1, 1, 0, 0, 63, 0]), ...letters(mark), ...Array<number>(size).fill(1), 0xff, 0xd9]);

let t: Awaited<ReturnType<typeof setup>>;
type Who = Awaited<ReturnType<typeof register>>;
let owner: Who, manager: Who, worker: Who, other: Who, outsider: Who;
let ws: string, otherWs: string, mine: string, hidden: string;

const call = (who: { cookie: string }, path: string, body?: unknown, method?: string, w = ws, env: Env['Bindings'] = t.env) => send(env, `/workspaces/${w}${path}`, { cookie: who.cookie, body, method });
const get = async <T>(who: { cookie: string }, path: string, w = ws) => { const res = await call(who, path, undefined, 'GET', w); expect(res.status, path).toBe(200); return await res.json() as T; };
type Upload = { id?: string; jobId?: string; category?: string; caption?: string; takenAt?: string; photo?: Uint8Array | null; thumb?: Uint8Array };
async function upload(who: { cookie: string }, o: Upload = {}, w = ws, env: Env['Bindings'] = t.env) {
  const id = o.id ?? randomUUID();
  const form = new FormData();
  for (const [key, value] of Object.entries({ jobId: o.jobId ?? mine, category: o.category ?? 'before', caption: o.caption ?? '', takenAt: o.takenAt ?? '2026-12-01T15:00:00.000Z' })) form.set(key, value);
  if (o.photo !== null) form.set('photo', new Blob([o.photo ?? jpeg()]), 'photo.jpg');
  form.set('thumb', new Blob([o.thumb ?? jpeg('small')]), 'thumb.jpg');
  const res = await app.request(`/api/v1/workspaces/${w}/photos/${id}`, { method: 'PUT', headers: { Origin: ORIGIN, Cookie: who.cookie }, body: form }, env);
  return { id, status: res.status, body: await res.json() as { error?: string; field?: string } };
}
const list = async (who: { cookie: string }, query = '', w = ws) => (await get<Page<Photo>>(who, `/photos?${query}`, w)).items;
const content = (who: { cookie: string }, id: string, query = '', w = ws) => call(who, `/photos/${id}/content${query}`, undefined, 'GET', w);
const stored = async (id: string, w = ws) => (await t.env.PHOTOS!.list({ prefix: `${w}/${id}` })).objects.map(o => o.key).sort();
const has = (bytes: Uint8Array, text: string) => Buffer.from(bytes).includes(text);

beforeAll(async () => {
  t = await setup();
  [owner, manager, worker, other, outsider] = [await register(t.env, 'Olivia Owner'), await register(t.env, 'Max Manager'), await register(t.env, 'Wes Worker'), await register(t.env, 'Ola Other'), await register(t.env, 'Out Sider')];
  ws = await createWorkspace(t.env, owner.cookie, { planId: 'essential' });
  otherWs = await createWorkspace(t.env, outsider.cookie, { name: 'Other Business' });
  await t.env.DB.batch([['mm', manager.id, 'manager'], ['mw', worker.id, 'employee'], ['mo', other.id, 'employee']].map(([m, user, role]) => t.env.DB.prepare('INSERT INTO memberships(id, workspace_id, user_id, role) VALUES (?, ?, ?, ?)').bind(m, ws, user, role)));
  const job = async (title: string, assignees: string[]) => {
    const res = await call(owner, '/jobs', { title, customerId: null, newCustomer: { name: 'Pat Example', companyName: '', email: '', phone: '', notes: '', address: { line: '1 Test Street', city: '', region: '', postalCode: '' } }, addressId: null, newAddress: null, category: '', description: '', date: null, time: null, durationMinutes: 60, priority: 'normal', status: 'new_request', estimatedHours: null, actualHours: 0, assignees });
    expect(res.status).toBe(201);
    return (await res.json() as { id: string }).id;
  };
  [mine, hidden] = [await job('Fix the sink', ['mw', 'mo']), await job('Secret renovation', [])];
});
afterAll(() => t?.close());

describe('saving photos', () => {
  it('stores a photo privately, without its hidden location, and shows it with its details', async () => {
    const { id, status } = await upload(worker, { category: 'issue', caption: '  Leak under the sink ' });
    expect(status).toBe(201);
    const photo = (await list(worker)).find(p => p.id === id);
    expect(photo).toMatchObject({ job_id: mine, job_title: 'Fix the sink', category: 'issue', caption: 'Leak under the sink', taken_at: '2026-12-01T15:00:00.000Z', uploader: 'Wes Worker', sample: 0, can_edit: 1 });
    const res = await content(worker, id);
    expect(Object.fromEntries(['content-type', 'x-content-type-options', 'cache-control', 'content-disposition'].map(h => [h, res.headers.get(h)]))).toEqual({ 'content-type': 'image/jpeg', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', 'content-disposition': 'inline; filename="JOB-0001-issue-2026-12-01.jpg"' });
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect([has(bytes, 'picture'), has(bytes, 'GPS'), has(bytes, 'comment')]).toEqual([true, false, false]);
    expect(has(new Uint8Array(await (await content(worker, id, '?size=thumb')).arrayBuffer()), 'small')).toBe(true);
    expect((await content(worker, id, '?download=1')).headers.get('content-disposition')).toMatch(/^attachment; /);
    expect(await stored(id)).toEqual([`${ws}/${id}`, `${ws}/${id}/thumb`]);
  });
  it('keeps one copy when the same photo is sent again, together or later', async () => {
    const id = randomUUID();
    const [a, b] = await Promise.all([upload(worker, { id }), upload(worker, { id })]);
    expect([a.status, b.status].every(s => s === 200 || s === 201)).toBe(true);
    expect((await upload(worker, { id, caption: 'changed', photo: jpeg('replaced') })).status).toBe(200);
    expect((await list(worker)).filter(p => p.id === id).map(p => p.caption)).toEqual([null]);
    expect(has(new Uint8Array(await (await content(worker, id)).arrayBuffer()), 'replaced')).toBe(false);
  });
  it('hides a photo until its file is stored, and finishes it on the next try', async () => {
    const id = randomUUID();
    const broken = { ...t.env, PHOTOS: { put: () => Promise.reject(new Error('down')) } as unknown as R2Bucket };
    expect((await upload(worker, { id }, ws, broken)).status).toBe(503);
    expect((await list(owner)).map(p => p.id)).not.toContain(id);
    expect((await content(owner, id)).status).toBe(404);
    expect((await upload(worker, { id, caption: 'corrected' })).status).toBe(201);
    expect((await list(owner)).find(p => p.id === id)!.caption).toBe('corrected');
  });
  it('writes history once for a run of photos', async () => {
    await upload(manager);
    await upload(manager);
    const { activity } = await get<JobDetail>(owner, `/jobs/${mine}`);
    expect(activity.filter((a: Activity) => a.action === 'photo.added' && a.actor === 'Max Manager')).toHaveLength(1);
  });
  it.each<[string, string, Upload]>([
    ['another kind of file', 'photo', { photo: new Uint8Array(letters('<svg onload="alert(1)">')) }],
    ['a PNG named .jpg', 'photo', { photo: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 0]) }],
    ['a cut-off photo', 'photo', { photo: jpeg().subarray(0, 60) }],
    ['no picture', 'photo', { photo: null }],
    ['a picture where the thumbnail should be small', 'thumb', { thumb: jpeg('x', { size: 600_000 }) }],
    ['an unknown category', 'category', { category: 'selfie' }],
    ['a very long description', 'caption', { caption: 'x'.repeat(501) }],
    ['a bad time', 'takenAt', { takenAt: 'yesterday' }],
    ['an id it did not make up properly', 'id', { id: 'sample-1' }],
  ])('refuses %s', async (_, field, bad) => {
    const before = (await get<Page<Photo>>(owner, '/photos')).total;
    const res = await upload(owner, bad);
    expect([res.status, res.body.field]).toEqual([400, field]);
    expect((await get<Page<Photo>>(owner, '/photos')).total).toBe(before);
  });
  it('refuses a file over the limit before reading it all', async () => {
    expect((await upload(owner, { photo: new Uint8Array(PHOTO_MAX_BYTES + 700_000) })).status).toBe(413);
  });
  it('does not date a photo in the future when a phone clock is wrong', async () => {
    const { id } = await upload(owner, { takenAt: '2099-01-01T00:00:00.000Z' });
    expect(Date.parse((await list(owner)).find(p => p.id === id)!.taken_at)).toBeLessThanOrEqual(Date.now());
  });
  it('says so, and saves nothing, where no storage is set up', async () => {
    const env = { ...t.env, PHOTOS: undefined };
    expect(await (await call(owner, '/photos/setup', undefined, 'GET', ws, env)).json()).toMatchObject({ storage: 'none' });
    const before = (await get<Page<Photo>>(owner, '/photos')).total;
    expect((await upload(owner, {}, ws, env)).status).toBe(503);
    expect((await get<Page<Photo>>(owner, '/photos')).total).toBe(before);
    expect((await get<PhotoSetup>(owner, '/photos/setup')).storage).toBe('local');
  });
  it('drops personal data but keeps the picture and its colours', () => {
    const colours = [...segment(0xe2, letters('ICC_PROFILE')), ...segment(0xee, letters('Adobe'))];
    const [start, rest] = [[0xff, 0xd8], [...jpeg('picture', { personal: false })].slice(2)];
    expect(cleanJpeg(new Uint8Array([...start, ...colours, ...segment(0xed, letters('IPTC')), ...rest]))).toEqual(new Uint8Array([...start, ...colours, ...rest]));
    for (const bad of [[], [0xff, 0xd8, 0xff, 0xd9], [0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 0xff, 0xd9], [0xff, 0xd8, 0xff, 0xe1, 0, 0, 0xff, 0xd9]]) expect(cleanJpeg(new Uint8Array(bad))).toBeNull();
  });
});

describe('who can see and change photos', () => {
  it('shows employees only the photos of their own jobs', async () => {
    const { id } = await upload(owner, { jobId: hidden });
    for (const who of [owner, manager]) expect((await list(who)).map(p => p.id)).toContain(id);
    expect((await list(worker)).some(p => p.job_id === hidden)).toBe(false);
    expect(await list(worker, `job=${hidden}`)).toEqual([]);
    for (const query of ['', '?size=thumb', '?download=1']) expect((await content(worker, id, query)).status).toBe(404);
    expect((await call(worker, `/photos/${id}`, { category: 'after', caption: '' }, 'PATCH')).status).toBe(404);
    expect((await call(worker, `/photos/${id}`, undefined, 'DELETE')).status).toBe(404);
    expect((await upload(worker, { jobId: hidden })).status).toBe(404);
    expect((await call(worker, `/jobs/${hidden}/reports`, undefined, 'GET')).status).toBe(404);
    expect((await get<PhotoJob[]>(worker, '/photos/jobs')).map(j => j.id)).toEqual([mine]);
  });
  it('offers filters only for what the person can see', async () => {
    expect((await get<PhotoFilters>(owner, '/photos/filters')).jobs.map(j => j.id).sort()).toEqual([mine, hidden].sort());
    const seen = await get<PhotoFilters>(worker, '/photos/filters');
    expect(seen.jobs.map(j => j.id)).toEqual([mine]);
    expect(seen.people.map(p => p.name)).toContain('Wes Worker');
  });
  it('stops as soon as someone is taken off the job', async () => {
    const { id } = await upload(other);
    expect((await content(other, id)).status).toBe(200);
    await t.env.DB.prepare("DELETE FROM job_assignments WHERE membership_id = 'mo'").run();
    expect((await content(other, id)).status).toBe(404);
    expect((await upload(other)).status).toBe(404);
  });
  it('keeps a file marked owner-only from everyone but the owner', async () => {
    const { id } = await upload(owner);
    await t.env.DB.prepare("UPDATE files SET visibility = 'owner_only' WHERE id = ?").bind(id).run();
    expect((await content(owner, id)).status).toBe(200);
    for (const who of [manager, worker]) { expect((await content(who, id)).status).toBe(404); expect((await list(who)).map(p => p.id)).not.toContain(id); }
  });
  it('never shows or changes another business’s photos', async () => {
    const { id } = await upload(owner);
    for (const w of [ws, otherWs]) {
      expect((await content(outsider, id, '', w)).status).toBe(404);
      expect((await call(outsider, `/photos/${id}`, undefined, 'DELETE', w)).status).toBe(404);
      expect((await call(outsider, `/photos/${id}`, { category: 'after', caption: '' }, 'PATCH', w)).status).toBe(404);
      expect((await upload(outsider, {}, w)).status).toBe(404); // a job of the first business
    }
    for (const path of ['/photos', '/photos/setup', '/photos/filters', '/photos/jobs', `/jobs/${mine}/reports`]) expect((await call(outsider, path, undefined, 'GET')).status, path).toBe(404);
    expect(await list(outsider, '', otherWs)).toEqual([]);
    expect(await list(outsider, `job=${mine}`, otherWs)).toEqual([]);
    const sent = await app.request(`/api/v1/workspaces/${ws}/photos/${id}/content`, {}, t.env);
    expect(sent.status).toBe(401);
    expect((await content(owner, id)).status).toBe(200);
  });
  it('does not let a known id take over someone else’s photo', async () => {
    const { id } = await upload(owner, { photo: jpeg('original') });
    expect((await upload(worker, { id, photo: jpeg('taken over') })).status).toBe(409);
    const theirs = await call(outsider, '/jobs', { title: 'Own job', customerId: null, newCustomer: { name: 'C', companyName: '', email: '', phone: '', notes: '', address: null }, addressId: null, newAddress: null, category: '', description: '', date: null, time: null, durationMinutes: 60, priority: 'normal', status: 'new_request', estimatedHours: null, actualHours: 0, assignees: [] }, 'POST', otherWs);
    expect((await upload(outsider, { id, jobId: (await theirs.json() as { id: string }).id }, otherWs)).status).toBe(409);
    expect(has(new Uint8Array(await (await content(owner, id)).arrayBuffer()), 'original')).toBe(true);
  });
  it('gives each member a different device key that stays the same', async () => {
    const key = async (who: Who, w = ws) => (await get<PhotoSetup>(who, '/photos/setup', w)).deviceKey;
    const keys = [await key(owner), await key(manager), await key(worker), await key(outsider, otherWs)];
    expect(new Set(keys).size).toBe(4);
    expect(keys.every(k => Buffer.from(k, 'base64').length === 32)).toBe(true);
    expect(await key(worker)).toBe(keys[2]);
  });
  it('lets the person who took it, managers and the owner edit or delete, and nobody else', async () => {
    const [byWorker, byOwner] = [await upload(worker), await upload(owner)];
    const change = { category: 'after', caption: 'Done' };
    expect((await call(worker, `/photos/${byOwner.id}`, change, 'PATCH')).status).toBe(403);
    expect((await call(worker, `/photos/${byOwner.id}`, undefined, 'DELETE')).status).toBe(403);
    expect((await list(worker)).find(p => p.id === byOwner.id)!.can_edit).toBe(0);
    for (const who of [worker, manager]) expect((await call(who, `/photos/${byWorker.id}`, change, 'PATCH')).status).toBe(200);
    expect((await list(worker)).find(p => p.id === byWorker.id)).toMatchObject({ category: 'after', caption: 'Done' });
    expect((await call(worker, `/photos/${byWorker.id}`, undefined, 'DELETE')).status).toBe(200);
    expect((await call(manager, `/photos/${byOwner.id}`, undefined, 'DELETE')).status).toBe(200);
    for (const { id } of [byWorker, byOwner]) { expect(await stored(id)).toEqual([]); expect((await content(owner, id)).status).toBe(404); }
  });
  it('can finish a deletion that storage interrupted, and never brings the photo back', async () => {
    const { id } = await upload(worker);
    const broken = { ...t.env, PHOTOS: { delete: () => Promise.reject(new Error('down')) } as unknown as R2Bucket };
    expect((await call(worker, `/photos/${id}`, undefined, 'DELETE', ws, broken)).status).toBe(503);
    expect((await content(owner, id)).status).toBe(404);
    expect(await stored(id)).toHaveLength(2);
    expect((await call(worker, `/photos/${id}`, undefined, 'DELETE')).status).toBe(200);
    expect(await stored(id)).toEqual([]);
    expect((await upload(worker, { id })).status).toBe(200); // a phone that never heard back lets go of it
    expect((await list(owner)).map(p => p.id)).not.toContain(id);
    expect(await stored(id)).toEqual([]);
  });
});

describe('finding photos', () => {
  it('filters by job, category, person, local day and words', async () => {
    const late = await upload(manager, { category: 'materials', caption: 'Copper elbow 100%', takenAt: '2026-11-11T04:30:00.000Z' }); // still the 10th in Toronto
    const only = async (query: string) => (await list(owner, query)).map(p => p.id);
    for (const query of ['category=materials', 'q=copper%20ELBOW', 'q=100%25', 'from=2026-11-10&to=2026-11-10', `uploader=${manager.id}&category=materials`]) expect(await only(query), query).toEqual([late.id]);
    for (const query of ['category=nothing', 'q=%25%25', 'from=2026-11-11&to=2026-11-11', `uploader=${worker.id}&category=materials`, `job=${hidden}&category=materials`]) expect(await only(query), query).toEqual([]);
  });
});

describe('walkthrough reports', () => {
  const text = { summary: 'Sink replaced', completed: 'New tap', outstanding: '', issues: '', materials: '', nextSteps: '' };
  it('saves an approved report with this job’s photos only', async () => {
    const [here, elsewhere] = [await upload(worker), await upload(owner, { jobId: hidden })];
    const post = (body: object, who = worker) => call(who, `/jobs/${mine}/reports`, { text, photoIds: [], checked: true, ...body });
    expect((await post({ checked: false })).status).toBe(400);
    expect((await post({ text: { ...text, summary: ' ' } })).status).toBe(400);
    expect((await post({}, outsider)).status).toBe(404);
    const late = randomUUID();
    expect((await post({ photoIds: [here.id, elsewhere.id, late] })).status).toBe(201);
    const read = () => get<JobReport[]>(manager, `/jobs/${mine}/reports`);
    expect(await read()).toMatchObject([{ approved_by: 'Wes Worker', text, photoIds: [here.id], missingPhotos: 2 }]); // never the other job's
    await upload(worker, { id: late });
    expect((await read())[0]!.photoIds).toEqual([here.id, late]);
    await call(worker, `/photos/${here.id}`, undefined, 'DELETE');
    expect((await read())[0]!.photoIds).toEqual([late]);
  });
  it('drafts only from the person’s own words', () => {
    expect(draftReport('Fix the sink, 2 photos.', [{ section: 'issues', text: ' Rust on the valve ' }, { section: 'issues', text: '' }, { section: 'nextSteps', text: 'Order a valve' }]))
      .toEqual({ summary: 'Fix the sink, 2 photos.', completed: '', outstanding: '', issues: '- Rust on the valve', materials: '', nextSteps: '- Order a valve' });
  });
});

describe('sample photos', () => {
  it('are labelled drawings that need no storage, and leave with the sample data', async () => {
    const boss = await register(t.env, 'Sampler');
    const w = await createWorkspace(t.env, boss.cookie);
    expect((await call(boss, '/sample-data', {}, 'POST', w)).status).toBe(201);
    const items = await list(boss, '', w);
    expect(items).toHaveLength(12);
    expect(items.every(p => p.sample)).toBe(true);
    const res = await send({ ...t.env, PHOTOS: undefined }, `/workspaces/${w}/photos/${items[0]!.id}/content`, { cookie: boss.cookie });
    expect([res.status, res.headers.get('content-type')]).toEqual([200, 'image/svg+xml']);
    expect(await res.text()).toContain('Sample illustration, not a real photo');
    expect((await call(boss, `/photos/${items[0]!.id}`, undefined, 'DELETE', w)).status).toBe(200);
    const own = await upload(boss, { jobId: items[1]!.job_id }, w);
    expect(await (await call(boss, '/sample-data', undefined, 'DELETE', w)).json()).toEqual({ keptJobs: 1, keptCustomers: 1 });
    expect((await list(boss, '', w)).map(p => p.id)).toEqual([own.id]);
    expect((await call(boss, '/sample-data', {}, 'POST', w)).status).toBe(201);
    expect(await list(boss, '', w)).toHaveLength(13);
  });
});

describe('job suggestions from a position', () => {
  const site = { latitude: 43.773, longitude: -79.257 };
  const north = (metres: number) => ({ latitude: site.latitude + metres / 111_195, longitude: site.longitude });
  const job = (id: string, metres: number | null, o: Partial<PhotoJob> = {}): PhotoJob => ({ id, number: 1, title: id, customer_name: 'C', address: null, status: 'scheduled', scheduled_start: null, assigned: 0, sample: 0, ...(metres === null ? { latitude: null, longitude: null } : north(metres)), ...o });
  const at = (accuracy = 20) => ({ ...site, accuracy });
  const ids = (jobs: PhotoJob[], accuracy?: number) => suggestJobs(at(accuracy), jobs).matches.map(m => m.job.id);
  it('measures distance', () => {
    expect(distance(site, north(100))).toBeCloseTo(100, 0);
    expect(distance({ latitude: 0, longitude: 179.999 }, { latitude: 0, longitude: -179.999 })).toBeLessThan(250);
  });
  it('prefers the person’s own jobs, then work in progress, then the nearest', () => {
    expect(ids([job('near', 10), job('far', 5000), job('busy', 150, { status: 'in_progress' }), job('own', 180, { assigned: 1 }), job('unknown', null)])).toEqual(['own', 'busy', 'near']);
  });
  it('allows for an unsure phone, up to a point', () => {
    expect(ids([job('edge', 300)], 20)).toEqual([]);
    expect(ids([job('edge', 300)], 150)).toEqual(['edge']);
    for (const accuracy of [301, 5000, NaN]) expect(suggestJobs(at(accuracy), [job('here', 0)])).toEqual({ matches: [], problem: 'inaccurate' });
  });
  it('says why there is no suggestion', () => {
    expect(suggestJobs(at(), [job('unknown', null)]).problem).toBe('no_coordinates');
    expect(suggestJobs(at(), [job('far', 900)]).problem).toBe('none_near');
  });
  it('offers located, open jobs to the phone', async () => {
    const boss = await register(t.env, 'Located');
    const w = await createWorkspace(t.env, boss.cookie);
    await call(boss, '/sample-data', {}, 'POST', w);
    const jobs = await get<PhotoJob[]>(boss, '/photos/jobs?located=1', w);
    expect(jobs).toHaveLength(5);
    expect(suggestJobs(at(), jobs).matches[0]!.job.title).toMatch(/faucet/);
    expect((await get<PhotoJob[]>(boss, '/photos/jobs?q=toilet', w)).map(j => j.status)).toEqual(['completed']);
  });
});
