import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, availability, INVITE_DAYS, labourCost, localDate, toInstant, type Dashboard, type EmployeeProfile, type InvitePreview, type JobDetail, type Overview, type SessionInfo, type TeamDirectory, type TeamMember, type Visit, type WorkDay } from '@tradegrid/shared';
import { createWorkspace, financialLeaks, ORIGIN, register, send, setup } from './helpers';

const TZ = 'America/Toronto';
const today = localDate(Date.now(), TZ);
type Person = Awaited<ReturnType<typeof register>> & { email: string };
let t: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => { t = await setup(); });
afterAll(() => t?.close());

const person = async (name: string): Promise<Person> => {
  const p = await register(t.env, name);
  const email = await t.env.DB.prepare('SELECT email_normalized FROM users WHERE id = ?').bind(p.id).first<string>('email_normalized');
  return { ...p, email: email! };
};
const call = (who: Person | null, ws: string, path: string, body?: unknown, method?: string) => send(t.env, `/workspaces/${ws}${path}`, { cookie: who?.cookie, body, method });
const get = async <T>(who: Person, ws: string, path: string) => { const res = await call(who, ws, path); expect(res.status, path).toBe(200); return await res.json() as T; };
const errorOf = async (res: Response) => (await res.json() as { error: string }).error;
const company = async (planId = 'free') => { const owner = await person('Olivia Owner'); return { owner, ws: await createWorkspace(t.env, owner.cookie, { planId, name: `Company ${owner.id.slice(0, 6)}` }) }; };
const invitee = (p: { email: string }, o: object = {}) => ({ name: 'New Person', email: p.email, role: 'employee', jobTitle: 'Plumber', phone: '416-555-0142', ...o });
const invite = async (owner: Person, ws: string, p: { email: string }, o: object = {}) => {
  const res = await call(owner, ws, '/team/invitations', invitee(p, o));
  expect(res.status, await res.clone().text()).toBe(201);
  const { id, link, expiresAt } = await res.json() as { id: string; link: string; expiresAt: string };
  return { id, link, expiresAt, token: link.split('#')[1]! };
};
const accept = (p: Person | null, token: string, name = 'New Person') => send(t.env, '/invitations/accept', { cookie: p?.cookie, body: { token, name } });
const lookup = (p: Person | null, token: string) => send(t.env, '/invitations/lookup', { cookie: p?.cookie, body: { token } });
const directory = (who: Person, ws: string) => get<TeamDirectory>(who, ws, '/team/directory');
const join = async (owner: Person, ws: string, name: string, role = 'employee') => {
  const p = await person(name);
  expect((await accept(p, (await invite(owner, ws, p, { name, role })).token, name)).status).toBe(201);
  return { ...p, member: (await directory(owner, ws)).members.find(m => m.email === p.email)!.id };
};
const fill = (ws: string, n: number) => t.env.DB.batch(Array.from({ length: n }, (_, i) => [`${ws}-fill-${i}`, i] as const).flatMap(([key, i]) => [
  t.env.DB.prepare('INSERT INTO users(id, email_normalized, display_name) VALUES (?, ?, ?)').bind(key, `${key}@example.invalid`, `Filler ${i}`),
  t.env.DB.prepare("INSERT INTO memberships(id, workspace_id, user_id, role) VALUES (?, ?, ?, 'employee')").bind(key, ws, key),
]));
const activeCount = (ws: string) => t.env.DB.prepare("SELECT COUNT(*) AS n FROM memberships WHERE workspace_id = ? AND status = 'active'").bind(ws).first<number>('n');
const job = { title: 'Fix the sink', customerId: null as string | null, newCustomer: { name: 'Pat Example', companyName: '', email: '', phone: '416-555-0100', notes: '', address: { line: '1 Test Street', city: 'Toronto', region: 'ON', postalCode: '' } } as object | null, addressId: null, newAddress: null, category: 'Repair', description: 'Shut off the water first', date: null as string | null, time: null as string | null, durationMinutes: 120, priority: 'normal', status: 'scheduled', estimatedHours: 2 as number | null, actualHours: 0, assignees: [] as string[] };
const makeJob = async (who: Person, ws: string, o: Partial<typeof job> = {}) => { const res = await call(who, ws, '/jobs', { ...job, ...o }); expect(res.status, await res.clone().text()).toBe(201); return (await res.json() as { id: string }).id; };

describe('invitations', () => {
  it('makes an unguessable link, keeps only its hash, and lets the invited person join once', async () => {
    const { owner, ws } = await company();
    const wes = await person('Wes');
    const a = await invite(owner, ws, wes, { name: 'Wes Worker', email: wes.email.toUpperCase() });
    expect(a.link).toBe(`${ORIGIN}/invite#${a.token}`);
    expect(a.token).toMatch(/^[\w-]{43}$/); // 32 random bytes
    expect(Date.parse(a.expiresAt) - Date.now()).toBeGreaterThan((INVITE_DAYS * 24 - 1) * 3_600_000);
    const row = await t.env.DB.prepare('SELECT * FROM invitations WHERE id = ?').bind(a.id).first();
    expect(JSON.stringify(row)).not.toContain(a.token);
    expect(row).toMatchObject({ workspace_id: ws, email_normalized: wes.email, role: 'employee' });
    expect((await directory(owner, ws)).invitations).toEqual([{ id: a.id, name: 'Wes Worker', email: wes.email, role: 'employee', job_title: 'Plumber', phone: '416-555-0142', expires_at: a.expiresAt, expired: false }]);

    const preview = await lookup(wes, a.token);
    expect(preview.headers.get('Cache-Control')).toBe('no-store');
    expect(await preview.json() as InvitePreview).toMatchObject({ workspaceId: ws, name: 'Wes Worker', role: 'employee' });
    expect(await activeCount(ws)).toBe(1); // looking does not join
    expect((await accept(wes, a.token, 'Wes Worker')).status).toBe(201);
    const session = await (await send(t.env, '/auth/session', { cookie: wes.cookie })).json() as SessionInfo;
    expect(session.workspaces).toEqual([expect.objectContaining({ id: ws, role: 'employee' })]);
    expect(session.user!.displayName).toBe('Wes Worker');
    const after = await directory(owner, ws);
    expect(after.invitations).toEqual([]);
    expect(after.seats).toEqual({ used: 2, held: 0, limit: 5 });
    expect(after.members.find(m => m.email === wes.email)).toMatchObject({ name: 'Wes Worker', role: 'employee', active: true, job_title: 'Plumber', phone: '416-555-0142' });

    // The same link again, and a person who is on the team already.
    expect((await accept(wes, a.token)).status).toBe(409);
    expect((await call(owner, ws, '/team/invitations', invitee(wes))).status).toBe(409);
    await t.env.DB.prepare("UPDATE memberships SET status = 'removed' WHERE workspace_id = ? AND user_id = ?").bind(ws, wes.id).run();
    const reused = await accept(wes, a.token);
    expect([reused.status, await errorOf(reused)]).toEqual([410, 'This invitation was already used. Ask for a new one.']);
    expect(await activeCount(ws)).toBe(1);
  });
  it('refuses expired, cancelled, replaced and made-up links', async () => {
    const { owner, ws } = await company();
    const p = await person('Late');
    const first = await invite(owner, ws, p);
    await t.env.DB.prepare('UPDATE invitations SET expires_at = ? WHERE id = ?').bind(new Date(Date.now() - 1000).toISOString(), first.id).run();
    const expired = await accept(p, first.token);
    expect([expired.status, await errorOf(expired)]).toEqual([410, 'This invitation has expired. Ask for a new one.']);
    expect(await directory(owner, ws)).toMatchObject({ seats: { held: 0 }, invitations: [{ id: first.id, expired: true }] });
    // A new link for the same person replaces the old one, instead of holding two seats.
    const second = await invite(owner, ws, p);
    const third = await invite(owner, ws, p);
    expect(await directory(owner, ws)).toMatchObject({ seats: { held: 1 }, invitations: [{ id: third.id }] });
    expect((await accept(p, second.token)).status).toBe(410);
    expect((await call(owner, ws, `/team/invitations/${third.id}`, undefined, 'DELETE')).status).toBe(200);
    expect((await call(owner, ws, `/team/invitations/${third.id}`, undefined, 'DELETE')).status).toBe(404);
    for (const res of [await lookup(p, third.token), await accept(p, third.token)]) expect([res.status, await errorOf(res)]).toEqual([410, 'This invitation was cancelled. Ask for a new one.']);
    for (const token of ['', 'x', 'a'.repeat(43)]) expect((await accept(p, token)).status, token).toBe(404);
    expect((await accept(p, 'a'.repeat(5000))).status).toBe(400);
    expect(await activeCount(ws)).toBe(1);
  });
  it('is only good for the invited person, who must be logged in', async () => {
    const { owner, ws } = await company();
    const [invited, stranger] = [await person('Invited'), await person('Stranger')];
    const { token } = await invite(owner, ws, invited);
    for (const ask of [lookup, accept]) {
      expect((await ask(null, token)).status).toBe(401);
      const res = await ask(stranger, token);
      expect(res.status).toBe(403);
      expect(await res.text()).not.toMatch(/Company|New Person/); // nothing about the business or who was invited
    }
    expect((await send(t.env, '/invitations/accept', { cookie: invited.cookie, body: { token, name: 'X' }, origin: 'https://evil.example' })).status).toBe(403);
    expect((await accept(invited, token, ' ')).status).toBe(400);
    expect((await accept(invited, token)).status).toBe(201);
  });
  it.each([['name', { name: ' ' }], ['email', { email: 'nope' }], ['role', { role: 'owner' }], ['role', { role: 'admin' }], ['phone', { phone: '<b>' }]])('refuses a bad %s', async (field, bad) => {
    const { owner, ws } = await company();
    const res = await call(owner, ws, '/team/invitations', invitee({ email: 'new@example.com' }, bad));
    expect([res.status, (await res.json() as { field: string }).field]).toEqual([400, field]);
  });
});

describe('seats', () => {
  it.each([['free', 5], ['starter', 5], ['essential', 10], ['business', 15]] as const)('allows %s exactly %i people, counting open invitations', async (plan, seats) => {
    const { owner, ws } = await company(plan);
    await fill(ws, seats - 2);
    const p = await person('Last one');
    const { token } = await invite(owner, ws, p);
    expect((await directory(owner, ws)).seats).toEqual({ used: seats - 1, held: 1, limit: seats });
    const refused = await call(owner, ws, '/team/invitations', invitee({ email: 'one-too-many@example.com' }));
    expect(refused.status).toBe(422);
    expect(await errorOf(refused)).toMatch(/seats on your plan are taken/);
    // A new link for the person who already holds the seat is fine, and a refusal changes nothing.
    expect((await directory(owner, ws)).invitations).toHaveLength(1);
    expect((await accept(p, token)).status).toBe(201);
    expect((await directory(owner, ws)).seats).toEqual({ used: seats, held: 0, limit: seats });
  });
  it('has no fixed number on Enterprise, unless one was agreed', async () => {
    const { owner, ws } = await company();
    await t.env.DB.prepare("UPDATE subscriptions SET plan_id = 'enterprise' WHERE workspace_id = ?").bind(ws).run();
    await fill(ws, 20);
    await invite(owner, ws, { email: 'big@example.com' });
    expect((await directory(owner, ws)).seats).toEqual({ used: 21, held: 1, limit: null });
    await t.env.DB.prepare('UPDATE subscriptions SET seat_limit_override = 22 WHERE workspace_id = ?').bind(ws).run();
    expect((await call(owner, ws, '/team/invitations', invitee({ email: 'bigger@example.com' }))).status).toBe(422);
  });
  it('never goes over when several people join, or one person clicks twice, at the same moment', async () => {
    const { owner, ws } = await company();
    await t.env.DB.prepare('UPDATE subscriptions SET seat_limit_override = 10 WHERE workspace_id = ?').bind(ws).run();
    const people = await Promise.all(Array.from({ length: 5 }, (_, i) => person(`Racer ${i}`)));
    const tokens: string[] = [];
    for (const p of people) tokens.push((await invite(owner, ws, p)).token);
    // The plan got smaller after the invitations went out: three seats are left for five people.
    await t.env.DB.prepare('UPDATE subscriptions SET seat_limit_override = 4 WHERE workspace_id = ?').bind(ws).run();
    const results = await Promise.all(people.map((p, i) => accept(p, tokens[i]!)));
    expect(results.map(r => r.status).sort()).toEqual([201, 201, 201, 422, 422]);
    expect(await activeCount(ws)).toBe(4);
    // A refused invitation stays good, and works as soon as there is room.
    const loser = results.findIndex(r => r.status === 422);
    await t.env.DB.prepare('UPDATE subscriptions SET seat_limit_override = 5 WHERE workspace_id = ?').bind(ws).run();
    const twice = await Promise.all([1, 2, 3].map(() => accept(people[loser]!, tokens[loser]!)));
    expect(twice.map(r => r.status).filter(s => s === 201)).toHaveLength(1);
    expect(await activeCount(ws)).toBe(5);
    const rows = await t.env.DB.prepare('SELECT COUNT(*) AS n FROM memberships WHERE workspace_id = ? AND user_id = ?').bind(ws, people[loser]!.id).first<number>('n');
    expect(rows).toBe(1);
  });
  it('gives the last seat to one of two invitations made at the same moment', async () => {
    const { owner, ws } = await company();
    await fill(ws, 3);
    const both = await Promise.all(['a', 'b'].map(x => call(owner, ws, '/team/invitations', invitee({ email: `${x}@example.com` }))));
    expect(both.map(r => r.status).sort()).toEqual([201, 422]);
  });
});

describe('managing people', () => {
  it('ends access at once when someone is deactivated, keeps their finished work, and frees the seat', async () => {
    const { owner, ws } = await company();
    const wes = await join(owner, ws, 'Wes Worker');
    const open = await makeJob(owner, ws, { assignees: [wes.member], date: today, time: '09:00' });
    const done = await makeJob(owner, ws, { assignees: [wes.member], status: 'completed' });
    expect((await call(wes, ws, '/my-day')).status).toBe(200);
    expect((await call(owner, ws, `/team/${wes.member}/active`, { active: false })).status).toBe(200);
    for (const path of ['/my-day', '/overview', '/jobs', `/jobs/${open}`, '/dashboard', '/photos', '/notifications']) expect((await call(wes, ws, path)).status, path).toBe(404);
    expect((await call(wes, ws, `/jobs/${open}/status`, { status: 'completed' })).status).toBe(404);
    expect((await (await send(t.env, '/auth/session', { cookie: wes.cookie })).json() as SessionInfo).workspaces).toEqual([]);
    const d = await directory(owner, ws);
    expect(d.seats.used).toBe(1);
    expect(d.members.find(m => m.id === wes.member)).toMatchObject({ name: 'Wes Worker', active: false });
    expect((await get<TeamMember[]>(owner, ws, '/team')).map(m => m.name)).toEqual(['Olivia Owner']);
    expect((await get<JobDetail>(owner, ws, `/jobs/${open}`)).team).toEqual([]);
    const { job: j, team } = await get<JobDetail>(owner, ws, `/jobs/${done}`);
    expect(team.map(m => m.name)).toEqual(['Wes Worker']);
    // The finished job can still be corrected with them on it, but they cannot be given new work.
    const input = { ...job, newCustomer: null, customerId: j.customer_id, addressId: j.address_id, status: 'completed', version: j.version, actualHours: 3, assignees: [wes.member] };
    const saved = await call(owner, ws, `/jobs/${done}`, input, 'PUT');
    expect(saved.status, await saved.clone().text()).toBe(200);
    expect((await get<JobDetail>(owner, ws, `/jobs/${done}`)).team.map(m => m.name)).toEqual(['Wes Worker']);
    expect(await (await call(owner, ws, '/jobs', { ...job, status: 'new_request', assignees: [wes.member] })).json()).toMatchObject({ field: 'assignees' });

    expect((await call(owner, ws, `/team/${wes.member}/active`, { active: true })).status).toBe(200);
    expect((await call(wes, ws, '/my-day')).status).toBe(200);
  });
  it('needs a free seat to bring someone back, also when a deactivated person is invited again', async () => {
    const { owner, ws } = await company();
    const [wes, ada] = [await join(owner, ws, 'Wes Worker'), await join(owner, ws, 'Ada Worker', 'manager')];
    for (const p of [wes, ada]) expect((await call(owner, ws, `/team/${p.member}/active`, { active: false })).status).toBe(200);
    await fill(ws, 4);
    const full = await call(owner, ws, `/team/${wes.member}/active`, { active: true });
    expect([full.status, (await call(wes, ws, '/dashboard')).status]).toEqual([422, 404]);
    expect((await call(owner, ws, '/team/invitations', invitee(ada))).status).toBe(422);
    await t.env.DB.prepare("UPDATE memberships SET status = 'removed' WHERE id = ?").bind(`${ws}-fill-0`).run();
    // Back as an employee now, on the same record, so earlier work stays theirs.
    expect((await accept(ada, (await invite(owner, ws, ada)).token, 'Ada Worker')).status).toBe(201);
    expect((await directory(owner, ws)).members.filter(m => m.email === ada.email)).toEqual([expect.objectContaining({ id: ada.member, role: 'employee', active: true })]);
  });
  it('changes a role with the next request, and protects the owner', async () => {
    const { owner, ws } = await company();
    const p = await join(owner, ws, 'Pat Promoted');
    expect((await call(p, ws, '/customers')).status).toBe(403);
    expect((await call(owner, ws, `/team/${p.member}`, { role: 'manager', jobTitle: 'Lead', phone: '' }, 'PUT')).status).toBe(200);
    expect((await call(p, ws, '/customers')).status).toBe(200);
    expect((await get<EmployeeProfile>(owner, ws, `/team/${p.member}`)).member).toMatchObject({ role: 'manager', job_title: 'Lead', phone: null });
    const boss = (await directory(owner, ws)).members[0]!.id;
    expect((await call(owner, ws, `/team/${boss}`, { role: 'employee', jobTitle: '', phone: '' }, 'PUT')).status).toBe(403);
    expect((await call(owner, ws, `/team/${boss}/active`, { active: false })).status).toBe(403);
    expect((await call(owner, ws, `/team/${boss}`, { jobTitle: 'Founder', phone: '' }, 'PUT')).status).toBe(200);
    expect((await call(owner, ws, `/team/${p.member}`, { role: 'owner', jobTitle: '', phone: '' }, 'PUT')).status).toBe(400);
  });
  it('lets only the owner manage people, and keeps each business to itself', async () => {
    const [a, b] = [await company(), await company()];
    const [manager, worker, other] = [await join(a.owner, a.ws, 'Max Manager', 'manager'), await join(a.owner, a.ws, 'Wes Worker'), await join(b.owner, b.ws, 'Not Ours')];
    const { id } = await invite(a.owner, a.ws, { email: 'pending@example.com' });
    const writes = [['/team/invitations', invitee({ email: 'x@example.com' }), 'POST'], [`/team/invitations/${id}`, undefined, 'DELETE'], [`/team/${worker.member}`, { role: 'manager', jobTitle: '', phone: '' }, 'PUT'], [`/team/${worker.member}/active`, { active: false }, 'POST'], [`/team/${worker.member}/wage`, { from: '2026-01-01', hourlyCents: 1 }, 'PUT']] as const;
    for (const [path, body, method] of writes) {
      for (const [who, status] of [[manager, 403], [worker, 403], [b.owner, 404], [null, 401]] as const) expect((await call(who, a.ws, path, body, method)).status, `${path} ${status}`).toBe(status);
    }
    for (const path of ['/team', '/team/directory', `/team/${worker.member}`]) for (const [who, status] of [[manager, 200], [worker, 403], [b.owner, 404], [null, 401]] as const) expect((await call(who, a.ws, path)).status, `${path} ${status}`).toBe(status);
    // Another business's person or invitation, asked for through one's own business.
    for (const [path, body, method] of [[`/team/${other.member}`, undefined, 'GET'], [`/team/${other.member}`, { jobTitle: '', phone: '' }, 'PUT'], [`/team/${other.member}/active`, { active: false }, 'POST'], [`/team/${other.member}/wage`, { from: '2026-01-01', hourlyCents: 1 }, 'PUT']] as const) expect((await call(a.owner, a.ws, path, body, method)).status, path).toBe(404);
    expect((await call(b.owner, b.ws, `/team/invitations/${id}`, undefined, 'DELETE')).status).toBe(404);
    // Managers run the work, so they see who is there, but not logins or who was invited.
    const seen = await directory(manager, a.ws);
    expect(seen.invitations).toBeNull();
    expect(seen.members.map(m => m.email)).toEqual([null, null, null]);
  });
});

describe('pay and labour cost', () => {
  const PRIVATE = [4321, 43.21, 12_963, 129.63];
  it('shows hourly pay and labour cost to the owner only', async () => {
    const { owner, ws } = await company();
    const [manager, worker] = [await join(owner, ws, 'Max Manager', 'manager'), await join(owner, ws, 'Wes Worker')];
    const wage = (from: string, hourlyCents: number | null) => call(owner, ws, `/team/${worker.member}/wage`, { from, hourlyCents }, 'PUT');
    for (const [from, cents] of [['2026-02-30', 1], ['soon', 1], [today, 0], [today, -5], [today, 1.5]] as const) expect((await wage(from, cents)).status, `${from} ${cents}`).toBe(400);
    expect((await wage(addDays(today, -30), 4321)).status).toBe(200);
    expect((await wage(addDays(today, 30), 9999)).status).toBe(200);
    const id = await makeJob(owner, ws, { assignees: [worker.member], date: today, time: '09:00', actualHours: 3 });
    expect((await get<JobDetail>(owner, ws, `/jobs/${id}`)).labour).toEqual({ known: true, low_cents: 12_963, high_cents: 12_963, currency: 'CAD' }); // not next month's rate
    const profile = await get<EmployeeProfile>(owner, ws, `/team/${worker.member}`);
    expect(profile.wages).toEqual([{ from: addDays(today, 30), hourly_cents: 9999, currency: 'CAD' }, { from: addDays(today, -30), hourly_cents: 4321, currency: 'CAD' }]);
    expect(financialLeaks(profile, PRIVATE)).not.toEqual([]);

    for (const [who, paths] of [[manager, ['/team', '/team/directory', `/team/${worker.member}`, '/overview', '/my-day', `/jobs/${id}`, '/jobs', '/dashboard', '/notifications']], [worker, ['/overview', '/my-day', `/jobs/${id}`, '/jobs', '/dashboard', '/notifications']]] as const) {
      for (const path of paths) expect(financialLeaks(await get(who, ws, path), PRIVATE), path).toEqual([]);
      expect((await get<JobDetail>(who, ws, `/jobs/${id}`)).labour).toBeNull();
      expect((await call(who, ws, '/financials')).status).toBe(403);
    }
    const actions = async (who: Person) => (await get<Overview>(who, ws, '/overview')).activity.map(a => a.action);
    expect(await actions(owner)).toContain('wage.updated');
    expect(await actions(manager)).not.toContain('wage.updated');
    expect((await wage(addDays(today, -30), null)).status).toBe(200);
    expect((await get<JobDetail>(owner, ws, `/jobs/${id}`)).labour).toEqual({ known: false, reason: 'missing_rate' });
  });
  it('never invents who worked how long', () => {
    const rate = (hourly_cents: number | null, currency: string | null = 'CAD') => ({ hourly_cents, currency });
    // Five workers, 15 hours together, at the same rate: exact. The total is not multiplied by five.
    expect(labourCost(900, Array(5).fill(rate(3000)))).toEqual({ known: true, low_cents: 45_000, high_cents: 45_000, currency: 'CAD' });
    expect(labourCost(900, [rate(2000), rate(4000)])).toEqual({ known: true, low_cents: 30_000, high_cents: 60_000, currency: 'CAD' });
    expect(labourCost(0, [rate(3000)])).toEqual({ known: false, reason: 'no_hours' });
    expect(labourCost(60, [])).toEqual({ known: false, reason: 'nobody' });
    expect(labourCost(60, [rate(3000), rate(null, null)])).toEqual({ known: false, reason: 'missing_rate' });
    expect(labourCost(60, [rate(3000), rate(3000, 'USD')])).toEqual({ known: false, reason: 'currencies' });
  });
});

describe('availability', () => {
  const now = Date.parse('2027-01-15T15:00:00Z'); // 10:00 in Toronto
  const visit = (id: string, start: string | null, o: Partial<Visit> = {}): Visit => ({ id, title: id, status: 'scheduled', start: start && toInstant(start.slice(0, 10), start.slice(11), TZ), end: start && new Date(Date.parse(toInstant(start.slice(0, 10), start.slice(11), TZ)) + 7_200_000).toISOString(), ...o });
  it.each<[string, Visit[], string, string | null]>([
    ['nothing assigned', [], 'free', null],
    ['a job in progress', [visit('now', '2027-01-14 09:00', { status: 'in_progress' }), visit('later', '2027-01-15 14:00')], 'working', 'now'],
    ['a visit later today', [visit('tomorrow', '2027-01-16 09:00'), visit('later', '2027-01-15 14:00')], 'booked', 'later'],
    ['a visit whose time has come', [visit('this', '2027-01-15 09:00')], 'booked', 'this'],
    ['only a morning visit that is over', [visit('early', '2027-01-15 07:00')], 'free', null],
    ['a visit another day', [visit('tomorrow', '2027-01-16 09:00')], 'free', 'tomorrow'],
    ['work without a date, or on hold', [visit('someday', null), visit('held', '2027-01-15 14:00', { status: 'on_hold' })], 'free', null],
  ])('with %s', (_, visits, state, next) => {
    const a = availability(visits, now, TZ);
    expect([a.state, a.visit?.id ?? null, a.open_jobs]).toEqual([state, next, visits.length]);
  });
  it('adds up booked time for each of the next seven local days', () => {
    expect(availability([visit('a', '2027-01-15 07:00'), visit('b', '2027-01-15 14:00'), visit('c', '2027-01-16 23:00'), visit('d', '2027-01-22 09:00'), visit('held', '2027-01-17 09:00', { status: 'on_hold' })], now, TZ).week).toEqual([240, 120, 0, 0, 0, 0, 0]);
  });
});

describe('the field worker’s day', () => {
  it('shows only their own jobs, with what they need on site', async () => {
    const { owner, ws } = await company();
    const [worker, mate] = [await join(owner, ws, 'Wes Worker'), await join(owner, ws, 'Ada Mate')];
    const mine = { assignees: [worker.member] };
    const now = await makeJob(owner, ws, { ...mine, title: 'Today', date: today, time: '00:00' });
    const late = await makeJob(owner, ws, { ...mine, title: 'Yesterday', date: addDays(today, -1), time: '09:00' });
    const next = await makeJob(owner, ws, { ...mine, title: 'Tomorrow', date: addDays(today, 1), time: '09:00' });
    const held = await makeJob(owner, ws, { ...mine, title: 'Held', status: 'on_hold' });
    const done = await makeJob(owner, ws, { ...mine, title: 'Done', status: 'completed' });
    const theirs = await makeJob(owner, ws, { assignees: [mate.member], title: 'Not mine', date: today, time: '10:00' });
    expect((await call(worker, ws, `/jobs/${now}/materials`, { name: 'Tap', quantity: 1 })).status).toBe(201);
    const day = await get<WorkDay>(worker, ws, '/my-day');
    expect(day.today).toBe(today);
    expect(day.open.map(j => j.id)).toEqual([late, now, held]);
    expect([day.upcoming.map(j => j.id), day.done.map(j => j.id)]).toEqual([[next], [done]]);
    expect(day.open[1]).toMatchObject({ address: '1 Test Street, Toronto, ON', customer_phone: '416-555-0100', description: 'Shut off the water first', materials: 1, notes: 0, photos: 0 });
    expect((await call(worker, ws, `/jobs/${theirs}`)).status).toBe(404);
    expect((await call(worker, ws, `/jobs/${theirs}/status`, { status: 'completed' })).status).toBe(404);
    // The owner sees everything elsewhere; this page is about one's own work.
    expect((await get<WorkDay>(owner, ws, '/my-day')).open).toEqual([]);
    expect((await call(worker, ws, `/jobs/${now}/status`, { status: 'completed' })).status).toBe(200);
    expect((await get<WorkDay>(worker, ws, '/my-day')).done.map(j => j.id).sort()).toEqual([done, now].sort());
  });
});

describe('the fictional team', () => {
  it('fills seats, cannot log in, and leaves without a trace', async () => {
    const { owner, ws } = await company();
    expect((await call(owner, ws, '/sample-data', {})).status).toBe(201);
    const d = await directory(owner, ws);
    expect(d.seats).toEqual({ used: 4, held: 0, limit: 5 });
    expect(d.members.filter(m => m.sample).map(m => [m.name, m.role])).toEqual([['Alex Fielder', 'employee'], ['Morgan Manager', 'manager'], ['Sam Porter', 'employee']]);
    const alex = d.members.find(m => m.name === 'Alex Fielder')!;
    expect(alex.availability.open_jobs).toBeGreaterThan(0);
    expect((await get<EmployeeProfile>(owner, ws, `/team/${alex.id}`)).wages).toHaveLength(1);
    const logins = await t.env.DB.prepare("SELECT (SELECT COUNT(*) FROM auth_identities WHERE substr(user_id, 1, 7) = 'sample-') + (SELECT COUNT(*) FROM sessions WHERE substr(user_id, 1, 7) = 'sample-') AS n").first<number>('n');
    expect(logins).toBe(0);
    expect((await send(t.env, '/auth/demo/login', { body: { userId: `sample-${ws}-user-2` } })).status).toBe(404);
    // Tried out on a real job, which stays when they go.
    const real = await makeJob(owner, ws, { assignees: [alex.id], status: 'new_request' });
    expect((await call(owner, ws, '/sample-data', undefined, 'DELETE')).status).toBe(200);
    expect((await directory(owner, ws))).toMatchObject({ seats: { used: 1 }, members: [{ name: 'Olivia Owner' }] });
    expect((await get<JobDetail>(owner, ws, `/jobs/${real}`)).team).toEqual([]);
    expect(await t.env.DB.prepare('SELECT COUNT(*) AS n FROM users WHERE substr(id, 1, ?) = ?').bind(`sample-${ws}`.length, `sample-${ws}`).first<number>('n')).toBe(0);
  });
  it('says so when the plan has too few free seats, and adds nothing', async () => {
    const { owner, ws } = await company();
    await fill(ws, 2);
    const res = await call(owner, ws, '/sample-data', {});
    expect([res.status, await errorOf(res)]).toEqual([422, expect.stringMatching(/too few free seats/)]);
    expect((await get<Dashboard>(owner, ws, '/dashboard')).seatsUsed).toBe(3);
    expect((await get<Overview>(owner, ws, '/overview')).hasSample).toBe(false);
  });
});
