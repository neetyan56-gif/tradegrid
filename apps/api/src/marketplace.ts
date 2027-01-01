import { Hono, type Context } from 'hono';
import { drizzle } from 'drizzle-orm/d1';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { ALL_PICTURES, assess, AVAILABILITY, COMMISSION_BPS, commissionOn, DEMO_CUSTOMERS, LISTING_STATUSES, PRICINGS, TRADE_GUIDE, type BusinessCard, type BusinessPage, type Growth, type Listing, type ListingCard, type OwnProfile, type Page, type PublicProfile, type RequestDetails, type ServiceRequest, type ServiceRequests } from '@tradegrid/shared';
import type { Env } from './env';
import { batch } from './batch';
import { ACTIVE, actor, cards, everyWord, findBusiness, inProfile, keepPrivate, listingCards, NAME, opportunityRows, orGone, profileSchema, publicProfile, requestIdIn, tellOwners, visible } from './connect';
import { audit, daySchema, fail, pageOf, readBody, requireManager, requireOwner } from './member';
import { centsSchema } from './money';
import { insertRequest } from './requests';
import { requireStaging } from './sample';

const marketplace = new Hono<Env>();
/** The prototype exists on staging and on a developer's own computer. Anywhere else there is nothing to find. */
marketplace.use('*', requireStaging, requireManager);
const counted = async <T>(c: Context<Env>, from: SQL, size: number, rows: (tail: SQL) => Promise<T[]>): Promise<Page<T>> => {
  const { page, pageSize, limit } = pageOf(c, size);
  const [items, total] = await Promise.all([rows(limit), drizzle(c.env.DB).get<{ n: number }>(sql`SELECT COUNT(*) AS n ${from}`)]);
  return { items, total: total.n, page, pageSize };
};

/* The public profile */
const CLOSED_WEEKEND = [0, 1, 2, 3, 4, 5, 6].map(d => (d < 5 ? { from: '08:00', to: '17:00' } : null));
marketplace.get('/profile', async c => {
  const r = await drizzle(c.env.DB).get<{ id: string; public_json: string | null; published: number; public_logo: string | null; name: string; trade_id: string; billing_logo: number }>(sql`SELECT p.id, p.public_json, p.published, p.public_logo, w.name, w.trade_id, EXISTS (SELECT 1 FROM billing_settings b WHERE b.workspace_id = w.id AND b.logo IS NOT NULL) AS billing_logo
    FROM workspaces w JOIN business_profiles p ON p.workspace_id = w.id WHERE w.id = ${c.var.member.workspaceId}`);
  // The proposal uses the business name and industry only. Private descriptions and addresses are never suggested.
  const profile: PublicProfile = r.public_json ? publicProfile(r.public_json) : { name: r.name, tradeId: r.trade_id, description: '', services: [], areas: [], hours: CLOSED_WEEKEND, portfolio: [], contact: 'both', collaboration: [], availability: 'open', availabilityNote: '' };
  return c.json<OwnProfile>({ id: r.id, profile, saved: !!r.public_json, published: r.published, logo: r.public_logo, canUseLogo: !!r.billing_logo });
});
marketplace.put('/profile', requireOwner, async c => {
  const { profile, published, showLogo } = await readBody(c, z.object({ profile: profileSchema, published: z.boolean(), showLogo: z.boolean() }));
  keepPrivate({ description: profile.description, availabilityNote: profile.availabilityNote, areas: profile.areas.join(', '), services: profile.services.join(', '), ...Object.fromEntries(profile.portfolio.map((p, i) => [`portfolio.${i}.text`, `${p.title}. ${p.text}`])) });
  const { workspaceId } = c.var.member;
  await batch(c.env.DB, [
    // The logo is copied only when the owner asks for it, so public pages never read the private billing settings.
    sql`UPDATE business_profiles SET public_json = ${JSON.stringify(profile)}, published = ${published ? 1 : 0}, public_logo = ${showLogo ? sql`(SELECT logo FROM billing_settings WHERE workspace_id = ${workspaceId})` : sql`NULL`} WHERE workspace_id = ${workspaceId}`,
    audit(c, 'profile.updated', 'workspace', workspaceId),
  ]);
  return c.json({ ok: true });
});

/* Finding businesses and services */
const LISTED = `(SELECT GROUP_CONCAT(l.title || ' ' || l.service, ' ') FROM listings l WHERE l.workspace_id = p.workspace_id AND l.status = 'published' AND l.paused_at IS NULL)`;
const TRADE_NAME = (column: string) => `(SELECT name FROM trades WHERE id = ${column})`;
const chosen = (c: Context<Env>, name: string, allowed: readonly string[]) => { const value = c.req.query(name); return value && allowed.includes(value) ? value : null; };
const inArea = (column: string, area: string) => (area.trim() ? everyWord([column], area) : sql`1`);

marketplace.get('/businesses', async c => {
  const [trade, availability] = [chosen(c, 'trade', Object.keys(TRADE_GUIDE)), chosen(c, 'availability', AVAILABILITY)];
  const { workspaceId } = c.var.member;
  const where = sql`${everyWord([...['name', 'description', 'services', 'areas'].map(inProfile), LISTED, TRADE_NAME(inProfile('tradeId'))], c.req.query('q') ?? '')} AND ${inArea(inProfile('areas'), c.req.query('area') ?? '')}
    ${trade ? sql`AND ${sql.raw(inProfile('tradeId'))} = ${trade}` : sql``} ${availability ? sql`AND ${sql.raw(inProfile('availability'))} = ${availability}` : sql``}
    ${c.req.query('saved') ? sql`AND EXISTS (SELECT 1 FROM saved_businesses s WHERE s.workspace_id = ${workspaceId} AND s.user_id = ${c.var.user.id} AND s.saved_workspace_id = p.workspace_id)` : sql``}`;
  return c.json<Page<BusinessCard>>(await counted(c, sql`FROM business_profiles p WHERE ${visible(workspaceId)} AND ${where}`, 12, limit => cards(c, where, sql`ORDER BY ${NAME} COLLATE NOCASE, p.id ${limit}`)));
});
marketplace.get('/businesses/:id', async c => {
  const { workspaceId } = c.var.member;
  const id = c.req.param('id');
  const [business] = await cards(c, sql`p.id = ${id}`, sql``);
  if (!business) return fail(404, 'Business not found');
  const row = await drizzle(c.env.DB).get<{ public_json: string; public_logo: string | null }>(sql`SELECT p.public_json, p.public_logo FROM business_profiles p WHERE p.id = ${id} AND ${visible(workspaceId)}`);
  const [listings, opportunities] = await Promise.all([listingCards(c, sql`p.id = ${id}`, sql`ORDER BY l.title LIMIT 50`), opportunityRows(c, sql`p.id = ${id} AND o.status = 'open'`)]);
  return c.json<BusinessPage>({ business, profile: publicProfile(row.public_json), logo: row.public_logo, listings, opportunities });
});
marketplace.put('/businesses/:id/saved', async c => {
  const { saved } = await readBody(c, z.object({ saved: z.boolean() }));
  const b = await findBusiness(c, c.req.param('id'));
  const key = sql`${c.var.user.id}, ${c.var.member.workspaceId}, ${b.workspace_id}`;
  await batch(c.env.DB, [saved ? sql`INSERT OR IGNORE INTO saved_businesses(user_id, workspace_id, saved_workspace_id) VALUES (${key})` : sql`DELETE FROM saved_businesses WHERE (user_id, workspace_id, saved_workspace_id) = (${key})`]);
  return c.json({ saved });
});
marketplace.get('/services', async c => {
  const [trade, pricing] = [chosen(c, 'trade', Object.keys(TRADE_GUIDE)), chosen(c, 'pricing', PRICINGS)];
  const service = c.req.query('service');
  const where = sql`${everyWord(['l.title', 'l.description', 'l.service', 'l.area', inProfile('name'), TRADE_NAME('l.trade_id')], c.req.query('q') ?? '')} AND ${inArea(`(COALESCE(l.area, '') || ' ' || ${inProfile('areas')})`, c.req.query('area') ?? '')}
    ${trade ? sql`AND l.trade_id = ${trade}` : sql``} ${service ? sql`AND l.service = ${service}` : sql``} ${pricing ? sql`AND l.pricing = ${pricing}` : sql``}`;
  return c.json<Page<ListingCard>>(await counted(c, sql`FROM listings l JOIN business_profiles p ON p.workspace_id = l.workspace_id WHERE ${ACTIVE} AND l.trade_id IS NOT NULL AND ${visible(c.var.member.workspaceId)} AND ${where}`, 12, limit => listingCards(c, where, sql`ORDER BY ROW_NUMBER() OVER (PARTITION BY l.trade_id ORDER BY l.title COLLATE NOCASE, l.id), l.trade_id ${limit}`)));
});
const findService = async (c: Context<Env>) => (await listingCards(c, sql`l.id = ${c.req.param('id')}`, sql``))[0] ?? fail(404, 'Service not found');
marketplace.get('/services/:id', async c => c.json(await findService(c)));

/* A business's own listings */
const listingSchema = z.object({
  title: z.string().trim().min(1, 'Enter a service name').max(80), description: z.string().trim().min(1, 'Describe the service').max(1000), tradeId: z.string(), service: z.string(), picture: z.string().refine(p => ALL_PICTURES.includes(p), 'Choose one of the pictures').nullable(),
  area: z.string().trim().max(120), pricing: z.enum(PRICINGS), priceCents: centsSchema.nullable(), availability: z.string().trim().max(120),
}).superRefine((l, ctx) => {
  const wrong = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
  if (!TRADE_GUIDE[l.tradeId]) wrong('tradeId', 'Choose an industry');
  else if (!TRADE_GUIDE[l.tradeId]!.services.includes(l.service)) wrong('service', 'Choose a service type');
  if (l.pricing !== 'quote' && !l.priceCents) wrong('priceCents', 'Enter a price above zero');
});
const LISTING_STATUS = sql.raw(`CASE WHEN l.status = 'published' THEN CASE WHEN l.paused_at IS NULL THEN 'active' ELSE 'inactive' END ELSE l.status END`);
const ownListings = (c: Context<Env>, where: SQL = sql`1`) => drizzle(c.env.DB).all<Listing>(sql`SELECT l.id, l.title, COALESCE(l.description, '') AS description, l.trade_id, l.service, l.picture, COALESCE(l.area, '') AS area, l.pricing, l.price_cents, l.currency, COALESCE(l.availability, '') AS availability, ${LISTING_STATUS} AS status, substr(l.id, 1, 7) = 'sample-' AS sample
  FROM listings l WHERE l.workspace_id = ${c.var.member.workspaceId} AND l.trade_id IS NOT NULL AND ${where} ORDER BY l.status = 'archived', l.created_at DESC, l.rowid DESC LIMIT 200`);
const findListing = async (c: Context<Env>) => (await ownListings(c, sql`l.id = ${c.req.param('id')}`))[0] ?? fail(404, 'Listing not found');
const listingValues = async (c: Context<Env>) => {
  const l = await readBody(c, listingSchema);
  keepPrivate({ title: l.title, description: l.description, area: l.area, availability: l.availability });
  return { ...l, priceCents: l.pricing === 'quote' ? null : l.priceCents };
};
marketplace.get('/listings', async c => c.json(await ownListings(c)));
marketplace.get('/listings/:id', async c => c.json(await findListing(c)));
/** A new listing is a draft. Showing it is a separate, deliberate step. */
marketplace.post('/listings', requireOwner, async c => {
  const l = await listingValues(c);
  const { workspaceId } = c.var.member;
  const id = crypto.randomUUID();
  await batch(c.env.DB, [
    sql`INSERT INTO listings(id, workspace_id, title, description, price_cents, currency, trade_id, service, picture, area, pricing, availability) SELECT ${id}, id, ${l.title}, ${l.description}, ${l.priceCents}, currency, ${l.tradeId}, ${l.service}, ${l.picture}, ${l.area || null}, ${l.pricing}, ${l.availability || null} FROM workspaces WHERE id = ${workspaceId}`,
    audit(c, 'listing.created', 'workspace', workspaceId),
  ]);
  return c.json({ id }, 201);
});
marketplace.put('/listings/:id', requireOwner, async c => {
  const { id } = await findListing(c);
  const l = await listingValues(c);
  await batch(c.env.DB, [sql`UPDATE listings SET title = ${l.title}, description = ${l.description}, price_cents = ${l.priceCents}, trade_id = ${l.tradeId}, service = ${l.service}, picture = ${l.picture}, area = ${l.area || null}, pricing = ${l.pricing}, availability = ${l.availability || null}, updated_at = CURRENT_TIMESTAMP WHERE workspace_id = ${c.var.member.workspaceId} AND id = ${id}`]);
  return c.json({ id });
});
marketplace.post('/listings/:id/status', requireOwner, async c => {
  const { status } = await readBody(c, z.object({ status: z.enum(LISTING_STATUSES) }));
  const { id } = await findListing(c);
  const { workspaceId } = c.var.member;
  if (status === 'active' && !await drizzle(c.env.DB).get(sql`SELECT 1 FROM business_profiles WHERE workspace_id = ${workspaceId} AND public_json IS NOT NULL`)) fail(422, 'Save your public profile first. A service is always shown with the business that offers it.');
  const stored = status === 'active' || status === 'inactive' ? 'published' : status;
  await batch(c.env.DB, [
    sql`UPDATE listings SET status = ${stored}, paused_at = ${status === 'inactive' ? sql`CURRENT_TIMESTAMP` : sql`NULL`}, updated_at = CURRENT_TIMESTAMP WHERE workspace_id = ${workspaceId} AND id = ${id}`,
    audit(c, `listing.${status}`, 'workspace', workspaceId),
  ]);
  return c.json({ status });
});

/* Service requests. The customers are invented, so every request and the job made from it is marked as a sample. */
const requestSchema = z.object({
  customer: z.enum(DEMO_CUSTOMERS.map(d => d.name) as [string, ...string[]], { message: 'Choose one of the fictional customers' }), description: z.string().trim().min(10, 'Describe the work in a few words').max(1000), area: z.string().trim().min(1, 'Enter a general area').max(80),
  date: daySchema.nullable(), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Choose a time').nullable(),
}).refine(r => !r.date === !r.time, { message: 'Choose both a date and a time, or neither', path: ['time'] });
marketplace.post('/services/:id/request', requireOwner, async c => {
  const service = await findService(c);
  const input = await readBody(c, requestSchema);
  keepPrivate({ description: input.description, area: input.area });
  if (service.business_availability === 'full') fail(422, `${service.business_name} is not taking new work right now`);
  const customer = DEMO_CUSTOMERS.find(d => d.name === input.customer)!;
  const { workspace_id: target } = await findBusiness(c, service.business_id);
  const id = crypto.randomUUID();
  const requestId = requestIdIn(target, true);
  const details: RequestDetails = { ...customer, address: null, service: service.title, offered: true, inArea: null, ...assess(input.description), preferred: input.date && input.time ? { date: input.date, time: input.time } : null, summary: `${service.title} in ${input.area}` };
  await batch(c.env.DB, [
    insertRequest(c, requestId, { source: 'marketplace', key: id, description: input.description, details }, target),
    sql`INSERT INTO bookings(id, workspace_id, listing_id, consumer_user_id, request_id, status, requested_start, currency, commission_bps, customer_name, requested_by, pricing, quoted_cents) VALUES (${id}, ${target}, ${service.id}, ${c.var.user.id}, ${requestId}, 'requested', ${input.date ? `${input.date}T${input.time}` : null}, ${service.currency}, ${COMMISSION_BPS}, ${customer.name}, ${c.var.member.workspaceId}, ${service.pricing}, ${service.price_cents})`,
    tellOwners(target, `New marketplace request from ${customer.name}: ${service.title}`, true),
  ]).catch(orGone(`${customer.name} already has an open request for this service`));
  return c.json({ id }, 201);
});

type BookingRow = Omit<ServiceRequest, 'money' | 'preferred' | 'area'> & { workspace_id: string; details_json: string; agreed_amount_cents: number | null; commission_bps: number };
/** The customer side sees the offer. Only the owner of the business doing the work sees what was agreed and the commission. */
const bookingRows = async (c: Context<Env>, where: SQL, side: 'received' | 'sent') => (await drizzle(c.env.DB).all<BookingRow>(sql`SELECT b.id, b.workspace_id, l.title AS listing_title, l.trade_id, p.id AS business_id, ${NAME} AS business_name, p.demo_for IS NOT NULL AS fictional, b.customer_name, r.description, b.status, b.created_at, b.pricing, b.quoted_cents, b.currency, b.request_id, j.id AS job_id, r.details_json, b.agreed_amount_cents, b.commission_bps
  FROM bookings b JOIN listings l ON l.id = b.listing_id JOIN business_profiles p ON p.workspace_id = b.workspace_id JOIN requests r ON r.id = b.request_id LEFT JOIN jobs j ON j.workspace_id = b.workspace_id AND j.request_id = b.request_id
  WHERE ${where} ORDER BY b.status = 'requested' DESC, b.created_at DESC, b.rowid DESC LIMIT 100`)).map(({ workspace_id: _, details_json, agreed_amount_cents, commission_bps, job_id, ...b }): ServiceRequest => {
  const d = JSON.parse(details_json) as RequestDetails;
  return { ...b, area: d.summary.slice((d.service?.length ?? 0) + 4), preferred: d.preferred, job_id: side === 'received' ? job_id : null, money: side === 'received' && c.var.member.role === 'owner' && agreed_amount_cents !== null ? commissionOn(agreed_amount_cents, commission_bps) : null };
});
marketplace.get('/requests', async c => {
  const { workspaceId } = c.var.member;
  const [received, sent] = await Promise.all([bookingRows(c, sql`b.workspace_id = ${workspaceId}`, 'received'), bookingRows(c, sql`b.requested_by = ${workspaceId} AND b.workspace_id <> ${workspaceId}`, 'sent')]);
  return c.json<ServiceRequests>({ received, sent });
});
/** Accepting agrees to the work and, when known, to a price. It becomes a job only when the owner converts the request. */
marketplace.post('/requests/:id/answer', requireOwner, async c => {
  const { status, amountCents } = await readBody(c, z.object({ status: z.enum(['accepted', 'declined']), amountCents: centsSchema.nullable().optional() }));
  const me = await actor(c);
  const b = await drizzle(c.env.DB).get<{ id: string; status: string; request_id: string; pricing: string; quoted_cents: number | null; requested_by: string; title: string; customer_name: string } | undefined>(sql`SELECT b.id, b.status, b.request_id, b.pricing, b.quoted_cents, b.requested_by, b.customer_name, l.title FROM bookings b JOIN listings l ON l.id = b.listing_id WHERE b.workspace_id = ${me.id} AND b.id = ${c.req.param('id')}`) ?? fail(404, 'Request not found');
  // A fixed price is what the customer was shown, so it cannot change here.
  const agreed = status === 'declined' ? null : b.pricing === 'fixed' ? b.quoted_cents : amountCents ?? null;
  if (agreed !== null && b.pricing === 'from' && agreed < b.quoted_cents!) fail(422, 'The price cannot be lower than the starting price the customer saw', 'amountCents');
  await batch(c.env.DB, [
    sql`UPDATE bookings SET status = CASE WHEN status = 'requested' OR (status = 'accepted' AND ${status} = 'declined') THEN ${status} END, agreed_amount_cents = ${agreed}, decided_at = CURRENT_TIMESTAMP WHERE workspace_id = ${me.id} AND id = ${b.id}`,
    ...(status === 'declined' ? [sql`UPDATE requests SET status = CASE WHEN status = 'needs_review' THEN 'rejected' END, decided_by = ${c.var.user.id}, decided_at = CURRENT_TIMESTAMP WHERE workspace_id = ${me.id} AND id = ${b.request_id}`] : []),
    ...(b.requested_by !== me.id ? [tellOwners(b.requested_by, `${me.name ?? 'The business'} ${status} the request for ${b.title}`, true)] : []),
  ]).catch(orGone('This request was already decided. Reload the page to see it.'));
  return c.json({ status });
});
marketplace.post('/requests/:id/withdraw', requireOwner, async c => {
  const { workspaceId } = c.var.member;
  const b = await drizzle(c.env.DB).get<{ workspace_id: string; request_id: string } | undefined>(sql`SELECT workspace_id, request_id FROM bookings WHERE requested_by = ${workspaceId} AND id = ${c.req.param('id')}`) ?? fail(404, 'Request not found');
  await batch(c.env.DB, [
    sql`UPDATE bookings SET status = CASE WHEN status = 'requested' THEN 'withdrawn' END, decided_at = CURRENT_TIMESTAMP WHERE id = ${c.req.param('id')}`,
    sql`UPDATE requests SET status = 'rejected', decided_at = CURRENT_TIMESTAMP WHERE workspace_id = ${b.workspace_id} AND id = ${b.request_id}`,
  ]).catch(orGone('This request was already decided. Reload the page to see it.'));
  return c.json({ status: 'withdrawn' });
});

/* Growth, for the owner. Counted from the records above, never estimated. */
marketplace.get('/growth', requireOwner, async c => {
  const { workspaceId: me } = c.var.member;
  const db = drizzle(c.env.DB);
  const n = (query: SQL) => sql`(SELECT COUNT(*) FROM ${query})`;
  const ref = (where: SQL) => n(sql`referrals WHERE ${where}`);
  const [counts, agreed] = await Promise.all([
    db.get<Record<string, number> & { currency: string }>(sql`SELECT w.currency, p.published, p.public_json IS NOT NULL AS has_profile, ${n(sql`listings l WHERE l.workspace_id = ${me} AND ${ACTIVE} AND l.trade_id IS NOT NULL`)} AS active, ${n(sql`listings WHERE workspace_id = ${me} AND status <> 'archived' AND trade_id IS NOT NULL`)} AS listings,
      ${n(sql`bookings WHERE workspace_id = ${me}`)} AS requests, ${n(sql`bookings WHERE workspace_id = ${me} AND status = 'requested'`)} AS waiting, ${n(sql`bookings WHERE workspace_id = ${me} AND status = 'accepted'`)} AS accepted, ${n(sql`bookings b JOIN jobs j ON j.workspace_id = b.workspace_id AND j.request_id = b.request_id WHERE b.workspace_id = ${me}`)} AS jobs,
      ${ref(sql`target_workspace_id = ${me} AND status NOT IN ('draft', 'withdrawn')`)} AS ref_in, ${ref(sql`target_workspace_id = ${me} AND status = 'sent'`)} AS ref_wait, ${ref(sql`workspace_id = ${me} AND status NOT IN ('draft', 'withdrawn')`)} AS ref_out, ${ref(sql`(workspace_id = ${me} OR target_workspace_id = ${me}) AND status = 'accepted'`)} AS ref_ok,
      ${n(sql`network_connections WHERE (workspace_id = ${me} OR target_workspace_id = ${me}) AND status = 'accepted'`)} AS connections, ${n(sql`network_connections WHERE target_workspace_id = ${me} AND status = 'pending'`)} AS invitations,
      ${n(sql`opportunities o JOIN business_profiles p ON p.workspace_id = o.workspace_id WHERE o.status = 'open' AND o.workspace_id <> ${me} AND ${visible(me)}`)} AS opp_open, ${n(sql`opportunities WHERE workspace_id = ${me}`)} AS opp_mine, ${n(sql`opportunity_interests WHERE workspace_id = ${me} AND status <> 'withdrawn'`)} AS opp_in, ${n(sql`opportunity_interests WHERE workspace_id = ${me} AND status = 'chosen'`)} AS opp_won
      FROM workspaces w JOIN business_profiles p ON p.workspace_id = w.id WHERE w.id = ${me}`),
    db.all<{ cents: number | null; bps: number; currency: string }>(sql`SELECT agreed_amount_cents AS cents, commission_bps AS bps, currency FROM bookings WHERE workspace_id = ${me} AND status = 'accepted'`),
  ]);
  const own = agreed.filter(a => a.currency === counts.currency && a.cents !== null);
  const sums = own.map(a => commissionOn(a.cents!, a.bps)).reduce((t, x) => ({ gross: t.gross + x.gross, commission: t.commission + x.commission, net: t.net + x.net }), { gross: 0, commission: 0, net: 0 });
  return c.json<Growth>({
    currency: counts.currency, listings: { active: counts.active!, total: counts.listings! }, requests: { total: counts.requests!, waiting: counts.waiting!, accepted: counts.accepted!, jobs: counts.jobs! },
    referrals: { received: counts.ref_in!, waiting: counts.ref_wait!, sent: counts.ref_out!, accepted: counts.ref_ok! }, connections: counts.connections!, invitations: counts.invitations!,
    opportunities: { open: counts.opp_open!, posted: counts.opp_mine!, interested: counts.opp_in!, chosen: counts.opp_won! }, published: counts.published!, hasProfile: !!counts.has_profile,
    commission: { ...sums, count: own.length, unpriced: agreed.filter(a => a.cents === null).length, otherCurrencies: agreed.some(a => a.currency !== counts.currency) },
  });
});
export default marketplace;
