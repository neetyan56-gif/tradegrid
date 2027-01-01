import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Conversation, ConversationRow, JobDetail, NetworkInfo, Notice, OpportunityRow, OwnProfile, Page, BusinessCard, PublicProfile, ReferralRow, RequestRow } from '@tradegrid/shared';
import { createWorkspace, register, send, setup } from './helpers';

let t: Awaited<ReturnType<typeof setup>>;
type Person = Awaited<ReturnType<typeof register>>;
let manager: Person, worker: Person;
let people = 0;
beforeAll(async () => { t = await setup(); manager = await register(t.env, 'Max Manager'); worker = await register(t.env, 'Wes Worker'); });
afterAll(() => t?.close());

const PROFILE: PublicProfile = { name: '', tradeId: 'plumbing', description: '', services: [], areas: ['Lakeview'], hours: Array(7).fill(null), portfolio: [], contact: 'both', collaboration: [], availability: 'open', availabilityNote: '' };
/** A staging account with a published profile, unless `name` is left out. */
async function firm(name: string | null, tradeId = 'plumbing') {
  const owner = await register(t.env, `Network Owner ${++people}`);
  const ws = await createWorkspace(t.env, owner.cookie, { name: name ?? 'Nameless', tradeId, planId: 'essential' });
  await t.env.DB.batch([[manager.id, 'manager'], [worker.id, 'employee']].map(([user, role]) => t.env.DB.prepare('INSERT INTO memberships(id, workspace_id, user_id, role) VALUES (?, ?, ?, ?)').bind(`${ws}-${role}`, ws, user, role)));
  const call = (path: string, body?: unknown, method?: string, who = owner) => send(t.env, `/workspaces/${ws}${path}`, { cookie: who.cookie, body, method });
  const get = async <T>(path: string, who = owner) => { const res = await call(path, undefined, 'GET', who); expect(res.status, path).toBe(200); return await res.json() as T; };
  const post = async <T = { id: string }>(path: string, body: unknown, method = 'POST') => { const res = await call(path, body, method); expect(res.status, `${path} ${await res.clone().text()}`).toBeLessThan(300); return await res.json() as T; };
  const status = async (path: string, body: unknown, method = 'POST') => (await call(path, body, method)).status;
  if (name) await post('/marketplace/profile', { profile: { ...PROFILE, name, tradeId }, published: true, showLogo: false }, 'PUT');
  const { id } = await get<OwnProfile>('/marketplace/profile');
  const network = () => get<NetworkInfo>('/network');
  const link = async (other: { id: string }) => (await network()).connections.find(x => x.business.id === other.id);
  return { owner, ws, id, call, get, post, status, network, link };
}
type Firm = Awaited<ReturnType<typeof firm>>;
async function connect(a: Firm, b: Firm) { await a.post('/network/connections', { businessId: b.id }); await b.post(`/network/connections/${(await b.link(a))!.id}`, { action: 'accept' }); }

describe('connections', () => {
  it('are asked for, accepted, shown to both, and removed by either', async () => {
    const [a, b] = [await firm('Alpha'), await firm('Beta', 'electrical')];
    await a.post('/network/connections', { businessId: b.id, note: 'Shall we share work?' });
    expect([(await a.link(b))!.relation, (await b.link(a))!.relation, (await b.link(a))!.note]).toEqual(['sent', 'received', 'Shall we share work?']);
    expect((await b.get<Notice[]>('/notifications'))[0]).toMatchObject({ kind: 'market', body: 'Alpha wants to connect with you' });
    const { id } = (await b.link(a))!;
    expect(await a.status(`/network/connections/${id}`, { action: 'accept' })).toBe(409); // nobody answers their own request
    expect(await b.status(`/network/connections/${id}`, { action: 'withdraw' })).toBe(409);
    await b.post(`/network/connections/${id}`, { action: 'accept' });
    expect([(await a.link(b))!.relation, (await b.link(a))!.relation]).toEqual(['connected', 'connected']);
    expect(await b.status(`/network/connections/${id}`, { action: 'accept' })).toBe(409);
    await b.post(`/network/connections/${id}`, { action: 'remove' });
    expect(await a.link(b)).toBeUndefined();
  });
  it('cannot be doubled, in either direction or at the same moment', async () => {
    const [a, b] = [await firm('Alpha'), await firm('Beta')];
    const both = await Promise.all([a.status('/network/connections', { businessId: b.id }), b.status('/network/connections', { businessId: a.id }), a.status('/network/connections', { businessId: b.id })]);
    expect(both.sort()).toEqual([201, 409, 409]);
    expect(await a.status('/network/connections', { businessId: a.id })).toBe(422);
  });
  it('can be withdrawn, and a declined business cannot keep asking', async () => {
    const [a, b] = [await firm('Alpha'), await firm('Beta')];
    await a.post('/network/connections', { businessId: b.id });
    await a.post(`/network/connections/${(await a.link(b))!.id}`, { action: 'withdraw' });
    expect(await b.link(a)).toBeUndefined();
    await a.post('/network/connections', { businessId: b.id });
    await b.post(`/network/connections/${(await b.link(a))!.id}`, { action: 'decline' });
    expect([(await a.link(b))!.relation, await b.link(a)]).toEqual(['declined', undefined]);
    expect(await a.status('/network/connections', { businessId: b.id })).toBe(409);
    await b.post('/network/connections', { businessId: a.id }); // whoever declined may change their mind
    expect((await a.link(b))!.relation).toBe('received');
  });
  it('belong to the two businesses, need a public profile, and are the owner’s decision', async () => {
    const [a, b, stranger, nameless] = [await firm('Alpha'), await firm('Beta'), await firm('Gamma'), await firm(null)];
    await a.post('/network/connections', { businessId: b.id });
    const { id } = (await b.link(a))!;
    for (const action of ['accept', 'decline', 'withdraw', 'remove']) expect(await stranger.status(`/network/connections/${id}`, { action }), action).toBe(404);
    for (const who of [manager, worker]) expect((await b.call(`/network/connections/${id}`, { action: 'accept' }, 'POST', who)).status).toBe(403);
    expect(await nameless.status('/network/connections', { businessId: b.id })).toBe(422);
    expect(await a.status('/network/connections', { businessId: nameless.id })).toBe(404); // it is not public
    expect(await a.status('/network/connections', { businessId: b.ws })).toBe(404); // a workspace id is no way in
    expect(await a.status('/network/connections', { businessId: stranger.id, note: 'Call 416-555-0100' })).toBe(422);
    expect(JSON.stringify(await b.network())).not.toContain(a.ws);
  });
  it('suggests businesses with a reason, and never one that is already known', async () => {
    const [a, b] = [await firm('Alpha'), await firm('Near Electric', 'electrical')];
    const suggested = async () => (await a.network()).suggestions;
    expect((await suggested()).find(x => x.id === b.id)?.reason).toBe('You both work in Lakeview');
    expect((await suggested()).some(x => x.id === a.id)).toBe(false);
    await connect(a, b);
    expect((await suggested()).some(x => x.id === b.id)).toBe(false);
  });
});

const WORK = { title: 'Plumber for a basement', tradeId: 'plumbing', description: 'Rough-in for one bathroom in a basement.', requirements: 'Own tools', area: 'Lakeview', startDate: '2027-03-01', endDate: '2027-03-05', budgetMinCents: 100_000, budgetMaxCents: 150_000 };
describe('subcontracting opportunities', () => {
  it('collect interest, and choosing one business gives it the work', async () => {
    const [builder, p1, p2] = [await firm('Builder Co', 'construction'), await firm('Pipe One'), await firm('Pipe Two')];
    const { id } = await builder.post('/network/opportunities', WORK);
    const seen = (await p1.get<OpportunityRow[]>('/network/opportunities?trade=plumbing')).find(o => o.id === id)!;
    expect(seen).toMatchObject({ title: WORK.title, business_name: 'Builder Co', budget_min_cents: 100_000, mine: 0, status: 'open', interests: null, my_interest: null });
    const twice = await Promise.all([1, 2].map(() => p1.status(`/network/opportunities/${id}/interest`, { note: 'We are free that week.' })));
    expect(twice.sort()).toEqual([201, 409]);
    await p2.post(`/network/opportunities/${id}/interest`, { note: 'So are we.' });
    const mine = (await builder.get<OpportunityRow[]>('/network/opportunities')).find(o => o.id === id)!;
    expect(mine.interests!.map(i => [i.business_name, i.status])).toEqual([['Pipe One', 'sent'], ['Pipe Two', 'sent']]);
    expect((await p2.get<OpportunityRow[]>('/network/opportunities')).find(o => o.id === id)!.interests).toBeNull(); // rivals do not see each other
    const [first, second] = mine.interests!;
    expect(await p1.status(`/network/interests/${first!.id}`, { status: 'chosen' })).toBe(404); // nobody chooses themselves
    await builder.post(`/network/interests/${first!.id}`, { status: 'chosen' });
    expect(await builder.status(`/network/interests/${second!.id}`, { status: 'chosen' })).toBe(409);
    expect((await builder.get<OpportunityRow[]>('/network/opportunities')).find(o => o.id === id)).toMatchObject({ status: 'filled', interests: [{ status: 'chosen' }, { status: 'declined' }] });
    const [request] = await p1.get<RequestRow[]>('/requests');
    expect(request).toMatchObject({ source: 'opportunity', status: 'needs_review', sample: 0, details: { name: 'Builder Co', phone: '', address: null, summary: 'Plumber for a basement in Lakeview' } });
    expect(await p2.get<RequestRow[]>('/requests')).toEqual([]);
    expect(await p2.status(`/network/opportunities/${id}/interest`, { note: 'Still free.' })).toBe(409);
  });
  it('can be closed by the business that posted it, and interest can be taken back', async () => {
    const [builder, p] = [await firm('Builder Co', 'construction'), await firm('Pipe One')];
    const { id } = await builder.post('/network/opportunities', WORK);
    expect(await builder.status(`/network/opportunities/${id}/interest`, { note: 'Me' })).toBe(422);
    await p.post(`/network/opportunities/${id}/interest`, { note: 'Us' });
    const interest = (await p.get<OpportunityRow[]>('/network/opportunities')).find(o => o.id === id)!.my_interest!;
    expect(await builder.status(`/network/interests/${interest.id}`, { status: 'withdrawn' })).toBe(404);
    await p.post(`/network/interests/${interest.id}`, { status: 'withdrawn' });
    await p.post(`/network/opportunities/${id}/interest`, { note: 'Us after all' });
    expect(await p.status(`/network/opportunities/${id}/close`, {})).toBe(404);
    await builder.post(`/network/opportunities/${id}/close`, {});
    expect((await (await firm('Late')).get<OpportunityRow[]>('/network/opportunities')).some(o => o.id === id)).toBe(false);
  });
  it('are checked', async () => {
    const s = await firm('Builder Co');
    const bad = async (o: object) => { const res = await s.call('/network/opportunities', { ...WORK, ...o }); return [res.status, (await res.json() as { field: string }).field]; };
    expect(await bad({ endDate: '2027-02-01' })).toEqual([400, 'endDate']);
    expect(await bad({ budgetMaxCents: null })).toEqual([400, 'budgetMaxCents']);
    expect(await bad({ budgetMaxCents: 1 })).toEqual([400, 'budgetMaxCents']);
    expect(await bad({ description: 'Meet at 12 Maple Street at nine' })).toEqual([422, 'description']);
    for (const who of [manager, worker]) expect((await s.call('/network/opportunities', WORK, 'POST', who)).status).toBe(403);
  });
});

describe('referrals', () => {
  const REFER = { tradeId: 'plumbing', summary: 'The customer needs a new water heater in a small house.', area: 'Lakeview', customerAgreed: true, requestId: null };
  it('wait for the owner, hide the customer, and become a job request once accepted', async () => {
    const [hvac, summit, stranger] = [await firm('Warm Air', 'hvac'), await firm('Summit Test'), await firm('Nosy')];
    await t.env.DB.prepare(`INSERT INTO requests(id, workspace_id, source, source_event_key, description, status, details_json) VALUES (?, ?, 'phone', 'k', 'Secret words from the call', 'needs_review', ?)`).bind(`${hvac.ws}-r`, hvac.ws, JSON.stringify({ name: 'Quentin Private', phone: '416-555-0155', email: 'q@example.com', address: { line: '1 Hidden Street', city: 'X', region: '', postalCode: '' }, service: null, offered: null, inArea: null, urgency: 'normal', hazard: null, advice: null, preferred: null, summary: 'Heater' })).run();
    const body = { ...REFER, businessId: summit.id, requestId: `${hvac.ws}-r` };
    expect(await hvac.status('/network/referrals', { ...body, summary: 'Quentin needs a new water heater soon' })).toBe(422);
    expect(await hvac.status('/network/referrals', { ...body, summary: 'Water heater, call 416-555-0155' })).toBe(422);
    expect(await hvac.status('/network/referrals', { ...body, customerAgreed: false })).toBe(400);
    expect(await stranger.status('/network/referrals', body)).toBe(404); // someone else's request
    // A manager prepares it, and cannot send it.
    const made = await hvac.call('/network/referrals', body, 'POST', manager);
    expect(made.status).toBe(201);
    const { id } = await made.json() as { id: string };
    expect((await hvac.call(`/network/referrals/${id}`, { action: 'send' }, 'POST', manager)).status).toBe(403);
    expect(await summit.get<ReferralRow[]>('/network/referrals')).toEqual([]); // a draft is invisible to the other side
    expect(await summit.status(`/network/referrals/${id}`, { action: 'accept' })).toBe(404);
    await hvac.post(`/network/referrals/${id}`, { action: 'send' });
    const [incoming] = await summit.get<ReferralRow[]>('/network/referrals');
    expect(incoming).toEqual({ id, direction: 'in', business_id: hvac.id, business_name: 'Warm Air', fictional: 0, trade_id: 'plumbing', summary: REFER.summary, area: 'Lakeview', status: 'sent', created_at: expect.any(String), request_id: null, job_id: null });
    for (const action of ['accept', 'decline', 'withdraw', 'send']) expect(await stranger.status(`/network/referrals/${id}`, { action }), action).toBe(404);
    await summit.post(`/network/referrals/${id}`, { action: 'accept' });
    expect(await summit.status(`/network/referrals/${id}`, { action: 'decline' })).toBe(409);
    expect(await hvac.status(`/network/referrals/${id}`, { action: 'withdraw' })).toBe(409);
    const [request] = await summit.get<RequestRow[]>('/requests');
    expect(request).toMatchObject({ source: 'referral', status: 'needs_review', details: { name: 'Customer of Warm Air', phone: '', email: '', address: null } });
    expect(JSON.stringify([await summit.get('/requests'), await summit.get('/network/referrals'), await summit.get('/notifications'), await summit.network()])).not.toMatch(/Quentin|Private|0155|Hidden|Secret|q@example/);
    const job = await summit.post(`/requests/${request!.id}/convert`, { title: 'Water heater', customerId: null, newCustomer: { name: request!.details.name, companyName: '', email: '', phone: '', notes: '', address: null }, addressId: null, newAddress: null, category: '', description: '', date: '2027-03-04', time: '10:00', durationMinutes: 60, priority: 'normal', status: 'scheduled', estimatedHours: null, actualHours: 0, assignees: [] });
    expect((await summit.get<JobDetail>(`/jobs/${job.id}`)).job).toMatchObject({ title: 'Water heater', customer_name: 'Customer of Warm Air', sample: 0 });
    expect((await summit.get<ReferralRow[]>('/network/referrals'))[0]).toMatchObject({ status: 'accepted', job_id: job.id });
    expect((await hvac.get<ReferralRow[]>('/network/referrals'))[0]).toMatchObject({ direction: 'out', status: 'accepted', request_id: null, job_id: null });
  });
  it('can be declined or withdrawn, once', async () => {
    const [a, b] = [await firm('Alpha'), await firm('Beta')];
    const make = async () => { const { id } = await a.post('/network/referrals', { ...REFER, businessId: b.id }); await a.post(`/network/referrals/${id}`, { action: 'send' }); return id; };
    const [one, two] = [await make(), await make()];
    await b.post(`/network/referrals/${one}`, { action: 'decline' });
    await a.post(`/network/referrals/${two}`, { action: 'withdraw' });
    expect(await b.status(`/network/referrals/${two}`, { action: 'accept' })).toBe(409);
    expect((await b.get<ReferralRow[]>('/network/referrals')).map(r => r.status)).toEqual(['declined']);
    expect(await b.get<RequestRow[]>('/requests')).toEqual([]);
  });
});

describe('messages', () => {
  it('need a connection or shared work, and stay between the two', async () => {
    const [a, b, stranger] = [await firm('Alpha'), await firm('Beta'), await firm('Gamma')];
    expect(await a.status('/network/messages', { businessId: b.id, body: 'Hello' })).toBe(403);
    await connect(a, b);
    const { id } = await a.post('/network/messages', { businessId: b.id, body: 'Hello' });
    expect((await b.post('/network/messages', { businessId: a.id, body: 'Hi, how can we help?' })).id).toBe(id); // one conversation per pair
    expect(await b.get<ConversationRow[]>('/network/conversations')).toMatchObject([{ id, business: { name: 'Alpha' }, unread: 1, open: true, last: 'Hi, how can we help?' }]);
    expect((await a.get<Conversation>(`/network/conversations/${id}`)).messages.map(m => [m.mine, m.body])).toEqual([[1, 'Hello'], [0, 'Hi, how can we help?']]);
    await b.post(`/network/conversations/${id}/read`, {});
    expect((await b.get<ConversationRow[]>('/network/conversations'))[0]!.unread).toBe(0);
    expect((await a.get<ConversationRow[]>('/network/conversations'))[0]!.unread).toBe(1); // reading is per side
    expect((await stranger.call(`/network/conversations/${id}`)).status).toBe(404);
    expect(await stranger.get<ConversationRow[]>('/network/conversations')).toEqual([]);
    expect(await a.status('/network/messages', { businessId: b.id, body: 'The customer is at 12 Maple Street' })).toBe(422);
    expect(await a.status('/network/messages', { businessId: b.id, body: 'x', about: { kind: 'referral', id: 'made-up' } })).toBe(404);
    for (const who of [manager, worker]) expect((await a.call('/network/messages', { businessId: b.id, body: 'x' }, 'POST', who)).status).toBe(403);
    await b.post(`/network/connections/${(await b.link(a))!.id}`, { action: 'remove' });
    expect(await a.status('/network/messages', { businessId: b.id, body: 'Still there?' })).toBe(403);
    expect((await a.get<ConversationRow[]>('/network/conversations'))[0]!.open).toBe(false); // the history stays readable
  });
  it('carry the opportunity they are about', async () => {
    const [a, b] = [await firm('Alpha'), await firm('Beta')];
    const { id } = await a.post('/network/opportunities', WORK);
    await b.post(`/network/opportunities/${id}/interest`, { note: 'We fit' });
    expect(await b.status('/network/messages', { businessId: a.id, body: 'Chosen yet?' })).toBe(403); // interest alone opens nothing
    const interest = (await a.get<OpportunityRow[]>('/network/opportunities')).find(o => o.id === id)!.interests![0]!;
    await a.post(`/network/interests/${interest.id}`, { status: 'chosen' });
    const chat = await b.post('/network/messages', { businessId: a.id, body: 'Thank you', about: { kind: 'opportunity', id } });
    expect((await a.get<Conversation>(`/network/conversations/${chat.id}`)).messages[0]!.about).toEqual({ kind: 'opportunity', label: WORK.title });
  });
});

describe('blocking and reporting', () => {
  it('hides both businesses from each other and stops all contact', async () => {
    const [a, b] = [await firm('Alpha'), await firm('Blockable')];
    await connect(a, b);
    await a.post('/network/messages', { businessId: b.id, body: 'Hello' });
    await a.post('/network/reports', { businessId: b.id, reason: 'rude', note: 'Unfriendly' });
    await a.post(`/network/blocks/${b.id}`, { blocked: true }, 'PUT');
    expect((await a.network()).blocked).toEqual([{ id: b.id, name: 'Blockable' }]);
    expect((await b.network()).blocked).toEqual([]); // the other side is not told
    for (const [me, other] of [[a, b], [b, a]] as const) {
      expect((await me.call(`/marketplace/businesses/${other.id}`)).status).toBe(404);
      expect(await me.link(other)).toBeUndefined();
      expect(await me.status('/network/connections', { businessId: other.id })).toBe(404);
      expect(await me.status('/network/messages', { businessId: other.id, body: 'x' })).toBe(404);
    }
    expect((await a.get<Page<BusinessCard>>('/marketplace/businesses?q=blockable')).total).toBe(0);
    await a.post(`/network/blocks/${b.id}`, { blocked: false }, 'PUT');
    expect((await a.get<Page<BusinessCard>>('/marketplace/businesses?q=blockable')).total).toBeGreaterThan(0);
    expect(await b.link(a)).toBeUndefined(); // the old connection does not come back by itself
    expect((await t.env.DB.prepare('SELECT reason, note, status FROM business_reports WHERE workspace_id = ?').bind(a.ws).first())).toEqual({ reason: 'rude', note: 'Unfriendly', status: 'open' });
  });
});

describe('playing a fictional business', () => {
  it('runs the other side of a demonstration, for one’s own fictional businesses only', async () => {
    const [a, b] = [await firm('Alpha'), await firm('Beta')];
    await a.post('/sample-data', {});
    const pending = (await a.network()).connections.find(x => x.relation === 'sent')!;
    const as = `?as=${encodeURIComponent(pending.business.id)}`;
    for (const who of [b, await firm('Gamma')]) expect(await who.status(`/network/connections/${pending.id}${as}`, { action: 'accept' })).toBe(404);
    expect(await a.status(`/network/connections/${pending.id}?as=${b.id}`, { action: 'accept' })).toBe(404); // never a real business
    expect((await a.call(`/network/connections/${pending.id}${as}`, { action: 'accept' }, 'POST', manager)).status).toBe(403);
    await a.post(`/network/connections/${pending.id}${as}`, { action: 'accept' });
    expect((await a.link(pending.business))!.relation).toBe('connected');
    const chat = await a.post('/network/messages', { businessId: pending.business.id, body: 'Good to meet you' });
    await a.post(`/network/messages${as}`, { businessId: 'me', body: 'You too' });
    expect((await a.get<Conversation>(`/network/conversations/${chat.id}`)).messages.map(m => m.mine)).toEqual([1, 0]);
    expect(await a.status('/network/messages', { businessId: 'me', body: 'x' })).toBe(404);
    // An accepted referral from a fictional business becomes a request that is marked as a sample.
    const incoming = (await a.get<ReferralRow[]>('/network/referrals')).find(r => r.direction === 'in' && r.status === 'sent')!;
    await a.post(`/network/referrals/${incoming.id}`, { action: 'accept' });
    expect((await a.get<RequestRow[]>('/requests')).find(r => r.source === 'referral')).toMatchObject({ sample: 1 });
    // And all of it leaves with the sample data, except what belongs to real accounts.
    await connect(a, b);
    await a.post('/sample-data', {}, 'DELETE');
    expect((await a.network()).connections.map(x => x.business.name)).toEqual(['Beta']);
    expect(await a.get<ReferralRow[]>('/network/referrals')).toEqual([]);
    expect(await a.get<RequestRow[]>('/requests')).toEqual([]);
    expect((await t.env.DB.prepare('PRAGMA foreign_key_check').all()).results).toEqual([]);
  });
});
