import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { commissionOn, privateDetail, TRADE_GUIDE, type BusinessCard, type BusinessPage, type Growth, type JobDetail, type Listing, type ListingCard, type Notice, type OwnProfile, type Page, type PublicProfile, type RequestRow, type ServiceRequests } from '@tradegrid/shared';
import { createWorkspace, financialLeaks, register, send, setup } from './helpers';

let t: Awaited<ReturnType<typeof setup>>;
type Person = Awaited<ReturnType<typeof register>>;
let manager: Person, worker: Person;
let people = 0;
beforeAll(async () => { t = await setup(); manager = await register(t.env, 'Max Manager'); worker = await register(t.env, 'Wes Worker'); });
afterAll(() => t?.close());

async function shop(name = 'Own Plumbing', tradeId = 'plumbing') {
  const owner = await register(t.env, `Market Owner ${++people}`);
  const id = await createWorkspace(t.env, owner.cookie, { name, tradeId, planId: 'essential' });
  await t.env.DB.batch([[manager.id, 'manager'], [worker.id, 'employee']].map(([user, role]) => t.env.DB.prepare('INSERT INTO memberships(id, workspace_id, user_id, role) VALUES (?, ?, ?, ?)').bind(`${id}-${role}`, id, user, role)));
  const call = (path: string, body?: unknown, method?: string, who = owner) => send(t.env, `/workspaces/${id}${path}`, { cookie: who.cookie, body, method });
  const get = async <T>(path: string, who = owner) => { const res = await call(path, undefined, 'GET', who); expect(res.status, path).toBe(200); return await res.json() as T; };
  const post = async <T = { id: string }>(path: string, body: unknown, method = 'POST') => { const res = await call(path, body, method); expect(res.status, `${path} ${await res.clone().text()}`).toBeLessThan(300); return await res.json() as T; };
  const refused = async (path: string, body: unknown, method = 'POST') => { const res = await call(path, body, method); return [res.status, (await res.json() as { field?: string }).field]; };
  return { owner, id, call, get, post, refused };
}
type Shop = Awaited<ReturnType<typeof shop>>;
const PROFILE: PublicProfile = {
  name: 'Own Plumbing', tradeId: 'plumbing', description: 'Small crew, tidy work.', services: ['Leak repair'], areas: ['Sampleton North'], hours: [...Array(5).fill({ from: '08:00', to: '17:00' }), null, null],
  portfolio: [{ title: 'New valves', text: 'In an older house.', picture: 'valves' }], contact: 'both', collaboration: ['referrals'], availability: 'open', availabilityNote: '',
};
const publish = (s: Shop, o: Partial<PublicProfile> = {}, published = true) => s.post('/marketplace/profile', { profile: { ...PROFILE, ...o }, published, showLogo: false }, 'PUT');
const LISTING = { title: 'Leak visit', description: 'One visit and one price.', tradeId: 'plumbing', service: 'Leak repair', picture: 'valves', area: 'Sampleton North', pricing: 'fixed', priceCents: 20_000, availability: 'Weekdays' };
const ASK = { customer: 'Robin Sample', description: 'The tap in the kitchen drips all night.', area: 'Sampleton North', date: '2027-03-04', time: '10:00' };
async function offering(s: Shop, o: object = {}) { const { id } = await s.post('/marketplace/listings', { ...LISTING, ...o }); await s.post(`/marketplace/listings/${id}/status`, { status: 'active' }); return id; }
const jobFrom = (r: RequestRow) => ({ title: r.details.service ?? 'Visit', customerId: null, newCustomer: { name: r.details.name, companyName: '', email: r.details.email, phone: r.details.phone, notes: '', address: null }, addressId: null, newAddress: null, category: '', description: r.description, date: r.details.preferred?.date ?? null, time: r.details.preferred?.time ?? null, durationMinutes: 60, priority: 'normal', status: r.details.preferred ? 'scheduled' : 'new_request', estimatedHours: null, actualHours: 0, assignees: [] });

describe('commission', () => {
  it('is exactly 5% in whole cents, and the parts always add up', () => {
    expect(commissionOn(20_000)).toEqual({ gross: 20_000, commission: 1_000, net: 19_000 });
    expect([0, 1, 9, 10, 11, 29, 30, 1999, 33_333].map(c => commissionOn(c).commission)).toEqual([0, 0, 0, 1, 1, 1, 2, 100, 1667]); // half a cent rounds up
    for (let cents = 0; cents < 5000; cents++) { const r = commissionOn(cents); expect(r.commission + r.net).toBe(cents); expect(Math.abs(r.commission * 20 - cents)).toBeLessThanOrEqual(10); }
    expect(commissionOn(999_999_999_99).commission).toBe(5_000_000_000);
  });
});

describe('details that must stay private', () => {
  it.each(['Call me at 416-555-0100', 'pat@example.com', 'See https://example.com/x', 'They live at 12 Maple Street', 'It is 48 Old Mill Rd', 'near 7 queen street', 'Postal code M5V 2T6'])('finds them in “%s”', text => expect(privateDetail(text)).not.toBeNull());
  it.each(['Two crews of 3 people', 'About 20 square metres', 'We are 2 people on the way', 'Free in 3 weeks', 'Parts over $50', '24 hour service', 'A 5 minute drive'])('leaves “%s” alone', text => expect(privateDetail(text)).toBeNull());
});

describe('the public profile', () => {
  it('starts as an unpublished proposal with the name and industry only', async () => {
    const s = await shop();
    await s.post('/settings', { name: 'Own Plumbing', tradeId: 'plumbing', serviceArea: 'Secret district', description: 'Private words', currency: 'CAD', timezone: 'America/Toronto', teamSize: 2 }, 'PUT');
    const own = await s.get<OwnProfile>('/marketplace/profile');
    expect(own).toMatchObject({ saved: false, published: 0, logo: null, profile: { name: 'Own Plumbing', tradeId: 'plumbing', description: '', areas: [], portfolio: [] } });
    expect(JSON.stringify(own)).not.toMatch(/Secret district|Private words/);
    await publish(s);
    expect((await s.get<OwnProfile>('/marketplace/profile')).profile).toEqual(PROFILE);
    // Private settings and the public profile never write to each other.
    await s.post('/settings', { name: 'Renamed Ltd', tradeId: 'plumbing', serviceArea: 'Elsewhere', description: 'More private words', currency: 'CAD', timezone: 'America/Toronto', teamSize: 2 }, 'PUT');
    expect((await s.get<OwnProfile>('/marketplace/profile')).profile).toEqual(PROFILE);
  });
  it('can be edited by the owner only, and is checked', async () => {
    const s = await shop();
    const body = { profile: PROFILE, published: true, showLogo: false };
    for (const who of [manager, worker]) expect((await s.call('/marketplace/profile', body, 'PUT', who)).status).toBe(403);
    const bad = (o: object) => s.refused('/marketplace/profile', { ...body, profile: { ...PROFILE, ...o } }, 'PUT');
    expect(await bad({ name: '' })).toEqual([400, 'profile.name']);
    expect(await bad({ tradeId: 'magic' })).toEqual([400, 'profile.tradeId']);
    expect(await bad({ hours: [] })).toEqual([400, 'profile.hours']);
    expect(await bad({ description: 'Call 416-555-0100' })).toEqual([422, 'description']);
    expect(await bad({ areas: ['12 Maple Street'] })).toEqual([422, 'areas']);
    expect(await bad({ portfolio: [{ title: 'Job', text: 'At 9 Oak Avenue', picture: null }] })).toEqual([422, 'portfolio.0.text']);
    expect(await bad({ portfolio: [{ title: 'Job', text: '', picture: 'company-photo-1' }] })).toEqual([400, 'profile.portfolio.0.picture']);
  });
  it('shows others an exact list of fields and nothing private', async () => {
    const [s, other] = [await shop('Shown Plumbing'), await shop('Looker Electric', 'electrical')];
    // Everything a workspace holds that must never travel, each with a value that is easy to recognise.
    await s.post('/settings', { name: 'Shown Plumbing', tradeId: 'plumbing', serviceArea: 'PRIVATEAREA', description: 'PRIVATEDESC', currency: 'CAD', timezone: 'America/Toronto', teamSize: 2 }, 'PUT');
    await s.post('/customers', { name: 'PRIVATECUSTOMER', companyName: '', email: 'private@example.com', phone: '416-555-0199', notes: 'PRIVATENOTE', address: { line: '1 PRIVATESTREET', city: 'Toronto', region: 'ON', postalCode: '' } });
    await t.env.DB.batch([
      t.env.DB.prepare("INSERT INTO private_wages(id, workspace_id, membership_id, hourly_cents, currency, effective_from) VALUES (?, ?, ?, 777777, 'CAD', '2026-01-01')").bind(`${s.id}-w`, s.id, `${s.id}-employee`),
      t.env.DB.prepare("INSERT INTO billing_settings(workspace_id, email, phone, address, tax_number, logo) VALUES (?, 'PRIVATEBILLING', '1', 'PRIVATEBILLING', 'PRIVATETAX', 'UFJJVkFURQ==')").bind(s.id),
    ]);
    // Unknown fields are dropped when saving and again when reading.
    await s.post('/marketplace/profile', { profile: { ...PROFILE, name: 'Shown Plumbing', licence: 'PRIVATELICENCE', verified: true }, published: true, showLogo: false }, 'PUT');
    await t.env.DB.prepare("UPDATE business_profiles SET public_json = json_set(public_json, '$.revenue', 777777, '$.badge', 'PRIVATEBADGE') WHERE workspace_id = ?").bind(s.id).run();
    const listing = await offering(s);
    const { items } = await other.get<Page<BusinessCard>>('/marketplace/businesses?q=shown');
    expect(items).toHaveLength(1);
    const page = await other.get<BusinessPage>(`/marketplace/businesses/${items[0]!.id}`);
    expect(Object.keys(items[0]!).sort()).toEqual(['areas', 'availability', 'collaboration', 'description', 'fictional', 'id', 'listings', 'mine', 'name', 'relation', 'saved', 'services', 'tradeId']);
    expect(Object.keys(page).sort()).toEqual(['business', 'listings', 'logo', 'opportunities', 'profile']);
    expect(Object.keys(page.profile).sort()).toEqual(['areas', 'availability', 'availabilityNote', 'collaboration', 'contact', 'description', 'hours', 'name', 'portfolio', 'services', 'tradeId']);
    expect(page.logo).toBeNull(); // there is a logo on the invoices, and the owner did not ask to show it
    expect(Object.keys(page.listings[0]!).sort()).toEqual(['area', 'availability', 'business_availability', 'business_id', 'business_name', 'currency', 'description', 'fictional', 'id', 'mine', 'picture', 'price_cents', 'pricing', 'sample', 'service', 'title', 'trade_id']);
    const everything = JSON.stringify([items, page, await other.get(`/marketplace/services/${listing}`), await other.get('/network'), await other.get('/network/opportunities')]);
    expect(everything.match(/PRIVATE\w*|777777|UFJJVkFURQ|private@/g)).toBeNull();
    expect(everything).not.toContain(s.id); // not even which workspace it is
    await s.post('/marketplace/profile', { profile: { ...PROFILE, name: 'Shown Plumbing' }, published: true, showLogo: true }, 'PUT');
    expect((await other.get<BusinessPage>(`/marketplace/businesses/${items[0]!.id}`)).logo).toBe('UFJJVkFURQ==');
  });
  it('is hidden from others until the owner publishes it', async () => {
    const [s, other] = [await shop(), await shop()];
    await publish(s, { name: 'Quiet Pipes' }, false);
    const { id } = await s.get<OwnProfile>('/marketplace/profile');
    const listing = await offering(s);
    expect((await s.get<BusinessPage>(`/marketplace/businesses/${id}`)).business).toMatchObject({ name: 'Quiet Pipes', mine: 1 }); // the owner's preview
    for (const path of [`/marketplace/businesses/${id}`, `/marketplace/services/${listing}`]) expect((await other.call(path)).status, path).toBe(404);
    expect((await other.get<Page<BusinessCard>>('/marketplace/businesses?q=quiet')).total).toBe(0);
    await publish(s, { name: 'Quiet Pipes' }, true);
    expect((await other.get<Page<BusinessCard>>('/marketplace/businesses?q=quiet')).total).toBe(1);
  });
});

describe('service listings', () => {
  it('are created as drafts, edited, shown, paused and archived', async () => {
    const [s, other] = [await shop(), await shop()];
    const { id } = await s.post('/marketplace/listings', LISTING);
    const mine = () => s.get<Listing>(`/marketplace/listings/${id}`);
    expect(await mine()).toMatchObject({ title: 'Leak visit', status: 'draft', price_cents: 20_000, currency: 'CAD', sample: 0 });
    expect(await s.refused(`/marketplace/listings/${id}/status`, { status: 'active' })).toEqual([422, undefined]); // no public profile yet
    await publish(s, { name: 'Lister' });
    const seen = async () => (await other.call(`/marketplace/services/${id}`)).status;
    for (const [status, expected] of [['draft', 404], ['active', 200], ['inactive', 404], ['active', 200], ['archived', 404], ['draft', 404]] as const) {
      await s.post(`/marketplace/listings/${id}/status`, { status });
      expect([(await mine()).status, await seen()], status).toEqual([status, expected]);
    }
    await s.post(`/marketplace/listings/${id}`, { ...LISTING, title: 'Leak quote', pricing: 'quote', priceCents: 500 }, 'PUT');
    expect(await mine()).toMatchObject({ title: 'Leak quote', pricing: 'quote', price_cents: null }); // a quote has no price to leak
    expect(await s.get<Listing[]>('/marketplace/listings')).toHaveLength(1);
  });
  it('are checked, and belong to one owner', async () => {
    const [s, other] = [await shop(), await shop()];
    const { id } = await s.post('/marketplace/listings', LISTING);
    const bad = (o: object) => s.refused('/marketplace/listings', { ...LISTING, ...o });
    expect(await bad({ title: ' ' })).toEqual([400, 'title']);
    expect(await bad({ service: 'EV chargers' })).toEqual([400, 'service']); // not a plumbing service
    expect(await bad({ priceCents: null })).toEqual([400, 'priceCents']);
    expect(await bad({ priceCents: 10.5 })).toEqual([400, 'priceCents']);
    expect(await bad({ picture: '/photos/secret.jpg' })).toEqual([400, 'picture']);
    expect(await bad({ description: 'Write to me@example.com' })).toEqual([422, 'description']);
    for (const who of [manager, worker]) for (const [path, body, method] of [['/marketplace/listings', LISTING, 'POST'], [`/marketplace/listings/${id}`, LISTING, 'PUT'], [`/marketplace/listings/${id}/status`, { status: 'archived' }, 'POST']] as const) expect((await s.call(path, body, method, who)).status, path).toBe(403);
    expect((await other.call(`/marketplace/listings/${id}`)).status).toBe(404);
    expect((await other.call(`/marketplace/listings/${id}`, LISTING, 'PUT')).status).toBe(404);
    expect((await other.call(`/marketplace/listings/${id}/status`, { status: 'archived' })).status).toBe(404);
  });
});

describe('search', () => {
  it('finds businesses and services by words, trade, area and price type', async () => {
    const s = await shop();
    const total = async () => (await s.get<Page<BusinessCard>>('/marketplace/businesses')).total; // other tests publish businesses too
    const before = await total();
    await s.post('/sample-data', {});
    const services = async (query: string) => (await s.get<Page<ListingCard>>(`/marketplace/services?${query}`)).items;
    const businesses = async (query: string) => (await s.get<Page<BusinessCard>>(`/marketplace/businesses?${query}`)).items.map(b => b.name);
    for (const trade of Object.keys(TRADE_GUIDE)) { const found = await services(`trade=${trade}`); expect(found.length, trade).toBeGreaterThan(1); expect(new Set(found.map(l => l.trade_id))).toEqual(new Set([trade])); }
    expect((await services('q=drain+clearwater')).map(l => l.title)).toEqual(['Bathroom rough-in', 'Drain cleaning']); // words may be in different places
    expect((await services('trade=electrical&service=EV+chargers')).map(l => l.title)).toEqual(['EV charger installation']);
    expect((await services('trade=plumbing&pricing=quote')).every(l => l.pricing === 'quote' && l.price_cents === null)).toBe(true);
    expect(await businesses('area=harbourside&trade=roofing')).toEqual(['Ridgeline Roof and Gutter']);
    expect(await businesses('availability=full')).toEqual(['Ridgeline Roof and Gutter']);
    expect(await businesses('q=drywall')).toEqual(['Cedar and Beam Construction']);
    expect(await businesses('q=%25')).toEqual([]); // not a wildcard
    expect(await businesses('q=zzz')).toEqual([]);
    expect(await total()).toBe(before + 13); // twelve fictional ones and the owner's own example
    const pages = await Promise.all([1, 2].map(page => s.get<Page<BusinessCard>>(`/marketplace/businesses?page=${page}`)));
    expect(pages[0]!.items).toHaveLength(12);
    expect(new Set(pages.flatMap(p => p.items.map(b => b.id))).size).toBe(Math.min(before + 13, 24));
    // Saving is personal.
    const quayside = (await s.get<Page<BusinessCard>>('/marketplace/businesses?q=quayside')).items[0]!;
    await s.post(`/marketplace/businesses/${quayside.id}/saved`, { saved: true }, 'PUT');
    await s.post(`/marketplace/businesses/${quayside.id}/saved`, { saved: true }, 'PUT');
    expect(await businesses('saved=1')).toEqual(['Quayside Plumbing']);
    expect((await s.get<Page<BusinessCard>>('/marketplace/businesses?saved=1', manager)).total).toBe(0);
    await s.post(`/marketplace/businesses/${quayside.id}/saved`, { saved: false }, 'PUT');
    expect(await businesses('saved=1')).toEqual([]);
  });
});

describe('a service request', () => {
  it('goes from a fictional customer to the owner, and becomes a job in the calendar', async () => {
    const [s, asker] = [await shop(), await shop('Asking Electric', 'electrical')];
    await publish(s, { name: 'Receiver Pipes' });
    const listing = await offering(s);
    const { id } = await asker.post(`/marketplace/services/${listing}/request`, ASK);
    const received = async () => (await s.get<ServiceRequests>('/marketplace/requests')).received[0]!;
    expect(await received()).toMatchObject({ id, listing_title: 'Leak visit', customer_name: 'Robin Sample', area: 'Sampleton North', status: 'requested', preferred: { date: '2027-03-04', time: '10:00' }, money: null, job_id: null });
    expect((await s.get<Notice[]>('/notifications'))[0]).toMatchObject({ kind: 'simulated_market', body: 'New marketplace request from Robin Sample: Leak visit' });
    // The same request waits in the review queue, where it cannot skip the answer.
    const waiting = (await s.get<RequestRow[]>('/requests'))[0]!;
    expect(waiting).toMatchObject({ source: 'marketplace', status: 'needs_review', sample: 1, details: { name: 'Robin Sample', phone: '416-555-0161', address: null } });
    expect((await s.call(`/requests/${waiting.id}/convert`, jobFrom(waiting))).status).toBe(409);
    expect((await s.call(`/requests/${waiting.id}/status`, { status: 'rejected' })).status).toBe(409);
    await s.post(`/marketplace/requests/${id}/answer`, { status: 'accepted', amountCents: 1 }); // a fixed price stays what the customer saw
    expect((await received()).money).toEqual({ gross: 20_000, commission: 1_000, net: 19_000 });
    expect((await asker.get<Notice[]>('/notifications'))[0]!.body).toBe('Receiver Pipes accepted the request for Leak visit');
    const job = await s.post(`/requests/${waiting.id}/convert`, jobFrom(waiting));
    expect((await s.get<JobDetail>(`/jobs/${job.id}`)).job).toMatchObject({ title: 'Leak visit', customer_name: 'Robin Sample', status: 'scheduled', scheduled_start: '2027-03-04T15:00:00.000Z', sample: 1 });
    expect((await received()).job_id).toBe(job.id);
    expect((await s.call(`/requests/${waiting.id}/convert`, jobFrom(waiting))).status).toBe(409); // one job only
    expect((await s.call(`/marketplace/requests/${id}/answer`, { status: 'declined' })).status).toBe(409); // it is a job now
    const sent = (await asker.get<ServiceRequests>('/marketplace/requests')).sent[0]!;
    expect(sent).toMatchObject({ id, status: 'accepted', money: null, job_id: null }); // the other side learns neither the commission nor the job
    // No money moved, and no payment or transaction was recorded.
    for (const table of ['payments', 'marketplace_transactions', 'invoices']) expect((await t.env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE workspace_id = ?`).bind(s.id).first<{ n: number }>())!.n, table).toBe(0);
  });
  it('cannot be sent twice, also not from two windows at once', async () => {
    const [s, asker] = [await shop(), await shop()];
    await publish(s);
    const listing = await offering(s);
    const results = await Promise.all([1, 2, 3].map(() => asker.call(`/marketplace/services/${listing}/request`, ASK)));
    expect(results.map(r => r.status).sort()).toEqual([201, 409, 409]);
    expect((await asker.call(`/marketplace/services/${listing}/request`, { ...ASK, customer: 'Ines Example' })).status).toBe(201); // someone else may ask
    const { received } = await s.get<ServiceRequests>('/marketplace/requests');
    expect(received).toHaveLength(2);
    expect(await s.get<RequestRow[]>('/requests')).toHaveLength(2); // and the refused ones left nothing behind
    await s.post(`/marketplace/requests/${received.find(r => r.customer_name === 'Robin Sample')!.id}/answer`, { status: 'declined' });
    expect((await asker.call(`/marketplace/services/${listing}/request`, ASK)).status).toBe(201); // after an answer a new one is fine
  });
  it('is checked and only takes the invented customers', async () => {
    const [s, asker] = [await shop(), await shop()];
    await publish(s);
    const listing = await offering(s);
    const bad = (o: object) => asker.refused(`/marketplace/services/${listing}/request`, { ...ASK, ...o });
    expect(await bad({ customer: 'A Real Person' })).toEqual([400, 'customer']);
    expect(await bad({ description: 'short' })).toEqual([400, 'description']);
    expect(await bad({ description: 'Please come to 12 Maple Street tomorrow' })).toEqual([422, 'description']);
    expect(await bad({ time: null })).toEqual([400, 'time']);
    await publish(s, { availability: 'full' });
    expect(await bad({})).toEqual([422, undefined]);
    for (const who of [manager, worker]) expect((await asker.call(`/marketplace/services/${listing}/request`, ASK, 'POST', who)).status).toBe(403);
  });
  it('is answered once, by the right owner, with a price that holds', async () => {
    const [s, asker, stranger] = [await shop(), await shop(), await shop()];
    await publish(s);
    const listing = await offering(s, { pricing: 'from', priceCents: 30_000 });
    const { id } = await asker.post(`/marketplace/services/${listing}/request`, ASK);
    const answer = (who: Shop, body: object) => who.refused(`/marketplace/requests/${id}/answer`, body);
    expect(await answer(asker, { status: 'accepted' })).toEqual([404, undefined]);
    expect(await answer(stranger, { status: 'accepted' })).toEqual([404, undefined]);
    for (const who of [manager, worker]) expect((await s.call(`/marketplace/requests/${id}/answer`, { status: 'accepted' }, 'POST', who)).status).toBe(403);
    expect(await answer(s, { status: 'accepted', amountCents: 29_999 })).toEqual([422, 'amountCents']);
    await s.post(`/marketplace/requests/${id}/answer`, { status: 'accepted', amountCents: 33_333 });
    expect((await s.get<ServiceRequests>('/marketplace/requests')).received[0]!.money).toEqual({ gross: 33_333, commission: 1_667, net: 31_666 });
    expect(await answer(s, { status: 'accepted', amountCents: 40_000 })).toEqual([409, undefined]);
    expect((await asker.refused(`/marketplace/requests/${id}/withdraw`, {}))[0]).toBe(409);
    expect((await stranger.refused(`/marketplace/requests/${id}/withdraw`, {}))[0]).toBe(404);
    // A manager sees the request, not the money.
    const seen = await s.get<ServiceRequests>('/marketplace/requests', manager);
    expect(seen.received[0]).toMatchObject({ id, status: 'accepted', money: null });
    expect(financialLeaks(seen.received.map(({ quoted_cents: _, pricing: __, currency: ___, ...r }) => r), [33_333, 1_667, 31_666, 333.33, 16.67, 316.66])).toEqual([]);
  });
});

describe('growth figures', () => {
  it('count saved records only', async () => {
    const s = await shop();
    const zero = await s.get<Growth>('/marketplace/growth');
    expect(zero).toEqual({ currency: 'CAD', listings: { active: 0, total: 0 }, requests: { total: 0, waiting: 0, accepted: 0, jobs: 0 }, referrals: { received: 0, waiting: 0, sent: 0, accepted: 0 }, connections: 0, invitations: 0, opportunities: { open: 0, posted: 0, interested: 0, chosen: 0 }, commission: { gross: 0, commission: 0, net: 0, count: 0, unpriced: 0, otherCurrencies: false }, published: 0, hasProfile: false });
    await s.post('/sample-data', {});
    const g = await s.get<Growth>('/marketplace/growth');
    expect(g).toMatchObject({ listings: { active: 3, total: 3 }, requests: { total: 3, waiting: 2, accepted: 1, jobs: 0 }, referrals: { received: 1, waiting: 1, sent: 1, accepted: 1 }, connections: 2, invitations: 1, opportunities: { open: 6, posted: 1, interested: 0, chosen: 0 }, commission: { gross: 20_000, commission: 1_000, net: 19_000, count: 1, unpriced: 0 }, hasProfile: true, published: 0 });
    for (const who of [manager, worker]) expect((await s.call('/marketplace/growth', undefined, 'GET', who)).status).toBe(403);
  });
});

it('exists on staging only, and not for field workers or strangers', async () => {
  const [s, other] = [await shop(), await shop()];
  const paths = ['/marketplace/profile', '/marketplace/businesses', '/marketplace/services', '/marketplace/listings', '/marketplace/requests', '/marketplace/growth', '/network', '/network/opportunities', '/network/referrals', '/network/conversations'];
  for (const path of paths) {
    expect((await s.call(path, undefined, 'GET', worker)).status, path).toBe(403);
    expect((await send(t.env, `/workspaces/${s.id}${path}`, { cookie: other.owner.cookie })).status, path).toBe(404);
    expect((await send(t.env, `/workspaces/${s.id}${path}`)).status, path).toBe(401);
    expect((await send({ ...t.env, APP_ORIGIN: 'https://tradegrid-production.pages.dev' }, `/workspaces/${s.id}${path}`, { cookie: s.owner.cookie, origin: 'https://tradegrid-production.pages.dev' })).status, path).not.toBe(200);
  }
});

describe('sample businesses', () => {
  it('can be added twice and removed completely, and leave the owner’s own work alone', async () => {
    const [s, other] = [await shop(), await shop()];
    const counts = async () => Object.fromEntries(await Promise.all(['workspaces', 'business_profiles', 'listings', 'bookings', 'requests', 'network_connections', 'referrals', 'opportunities', 'opportunity_interests', 'conversations', 'conversation_messages', 'saved_businesses', 'business_reports', 'business_blocks'].map(async table => [table, (await t.env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>())!.n])));
    const before = await counts();
    await s.post('/sample-data', {});
    const once = await counts();
    await s.post('/sample-data', {});
    expect(await counts()).toEqual(once);
    expect(once.workspaces! - before.workspaces!).toBe(12);
    // Nobody else sees them, and nobody can sign in to them.
    expect((await other.get<Page<BusinessCard>>('/marketplace/businesses?q=quayside')).total).toBe(0);
    const quayside = (await s.get<Page<BusinessCard>>('/marketplace/businesses?q=quayside')).items[0]!;
    expect(quayside).toMatchObject({ fictional: 1, mine: 0 });
    expect((await other.call(`/marketplace/businesses/${quayside.id}`)).status).toBe(404);
    expect((await t.env.DB.prepare("SELECT COUNT(*) AS n FROM memberships WHERE workspace_id LIKE 'sample-%'").first<{ n: number }>())!.n).toBe(0);
    // The owner's own records, some of them attached to fictional ones.
    await publish(s, { name: 'My Own Words' }, false);
    const mine = await offering(s, { title: 'My own service' });
    await s.post(`/marketplace/services/${mine}/request`, ASK);
    const theirs = (await s.get<BusinessPage>(`/marketplace/businesses/${quayside.id}`)).listings[0]!;
    await s.post(`/marketplace/services/${theirs.id}/request`, { ...ASK, customer: 'Theo Placeholder' });
    await s.post(`/marketplace/businesses/${quayside.id}/saved`, { saved: true }, 'PUT');
    await s.post('/network/reports', { businessId: quayside.id, reason: 'spam', note: '' });
    await s.post(`/network/blocks/${quayside.id}`, { blocked: true }, 'PUT');
    await s.post('/sample-data', {}); // must not undo any of it
    expect((await s.get<OwnProfile>('/marketplace/profile')).profile.name).toBe('My Own Words');
    await s.post('/sample-data', {}, 'DELETE');
    expect(await counts()).toEqual({ ...before, listings: before.listings! + 1 });
    expect((await s.get<Listing[]>('/marketplace/listings')).map(l => l.title)).toEqual(['My own service']);
    expect((await s.get<OwnProfile>('/marketplace/profile'))).toMatchObject({ saved: true, profile: { name: 'My Own Words' } });
    expect((await t.env.DB.prepare('PRAGMA foreign_key_check').all()).results).toEqual([]);
  });
  it.each(Object.keys(TRADE_GUIDE))('fit a %s business, and take their own example profile with them', async trade => {
    const s = await shop('Any Trade', trade);
    await s.post('/sample-data', {});
    expect((await s.get<Page<BusinessCard>>(`/marketplace/businesses?trade=${trade}`)).items.filter(b => b.fictional)).toHaveLength(2);
    expect(await s.get<OwnProfile>('/marketplace/profile')).toMatchObject({ saved: true, published: 0, profile: { tradeId: trade } });
    await s.post('/sample-data', {}, 'DELETE');
    expect(await s.get<OwnProfile>('/marketplace/profile')).toMatchObject({ saved: false, published: 0 });
  });
  it('stay within what one request may ask of the free database plan', async () => {
    const s = await shop();
    const counted = (env: typeof t.env) => { const n = { queries: 0 }; const prepare = env.DB.prepare.bind(env.DB); return { n, env: { ...env, DB: new Proxy(env.DB, { get: (db, key) => (key === 'prepare' ? (q: string) => { n.queries++; return prepare(q); } : typeof db[key as 'batch'] === 'function' ? db[key as 'batch'].bind(db) : db[key as 'batch']) }) } }; };
    for (const method of ['POST', 'DELETE']) {
      const { n, env } = counted(t.env);
      expect((await send(env, `/workspaces/${s.id}/sample-data`, { cookie: s.owner.cookie, body: {}, method })).status).toBeLessThan(300);
      expect(n.queries, method).toBeLessThanOrEqual(50);
    }
  });
});
