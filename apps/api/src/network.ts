import { Hono, type Context } from 'hono';
import { drizzle } from 'drizzle-orm/d1';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { assess, REPORT_REASONS, TRADE_GUIDE, type ConnectionRow, type Conversation, type ConversationMessage, type ConversationRow, type NetworkInfo, type ReferralRow, type RequestDetails, type SuggestedBusiness } from '@tradegrid/shared';
import type { Env } from './env';
import { batch } from './batch';
import { actor, cards, findBusiness, inProfile, keepPrivate, NAME, named, opportunityRows, orGone, pair, requestIdIn, tellOwners, visible } from './connect';
import { audit, daySchema, fail, readBody, requireManager, requireOwner } from './member';
import { centsSchema } from './money';
import { insertRequest } from './requests';
import { requireStaging } from './sample';

const network = new Hono<Env>();
network.use('*', requireStaging, requireManager);
const MOVED_ON = 'This was already decided. Reload the page to see it.';
const text = (min: number, message: string, max: number) => z.string().trim().min(min, message).max(max);

/* Connections */
const shareArea = (a: string[], b: string[]) => a.find(x => b.some(y => y.toLowerCase() === x.toLowerCase()));
network.get('/', async c => {
  const { workspaceId: me } = c.var.member;
  const db = drizzle(c.env.DB);
  const [known, strangers, own, waiting, blocked, rows] = await Promise.all([
    cards(c, sql`EXISTS (SELECT 1 FROM network_connections n WHERE ${pair(me, sql`p.workspace_id`)})`, sql`ORDER BY ${NAME} COLLATE NOCASE LIMIT 200`),
    cards(c, sql`p.workspace_id <> ${me} AND NOT EXISTS (SELECT 1 FROM network_connections n WHERE ${pair(me, sql`p.workspace_id`)})`, sql`ORDER BY ${NAME} COLLATE NOCASE LIMIT 50`),
    db.get<{ trade: string | null; areas: string | null } | undefined>(sql`SELECT ${sql.raw(inProfile('tradeId'))} AS trade, ${sql.raw(inProfile('areas'))} AS areas FROM business_profiles p WHERE p.workspace_id = ${me}`),
    db.get<NetworkInfo['waiting']>(sql`SELECT (SELECT COUNT(*) FROM referrals WHERE (target_workspace_id = ${me} AND status = 'sent') OR (workspace_id = ${me} AND status = 'draft')) AS referrals, (SELECT COUNT(*) FROM opportunity_interests i JOIN opportunities o ON o.id = i.opportunity_id WHERE o.workspace_id = ${me} AND o.status = 'open' AND i.status = 'sent') AS interests,
      (SELECT COUNT(*) FROM conversation_messages m JOIN conversations v ON v.id = m.conversation_id WHERE ${me} IN (v.workspace_a, v.workspace_b) AND m.workspace_id <> ${me} AND m.read_at IS NULL) AS messages`),
    db.all<{ id: string; name: string }>(sql`SELECT p.id, ${NAME} AS name FROM business_blocks b JOIN business_profiles p ON p.workspace_id = b.blocked_workspace_id WHERE b.workspace_id = ${me} ORDER BY b.created_at, b.rowid`),
    db.all<{ id: string; profile_id: string; note: string | null; created_at: string }>(sql`SELECT n.id, p.id AS profile_id, n.note, n.created_at FROM network_connections n JOIN business_profiles p ON p.workspace_id = CASE WHEN n.workspace_id = ${me} THEN n.target_workspace_id ELSE n.workspace_id END WHERE ${me} IN (n.workspace_id, n.target_workspace_id) ORDER BY n.created_at DESC, n.rowid DESC`),
  ]);
  const areas = own?.areas ? JSON.parse(own.areas) as string[] : [];
  const suggestions = strangers.map((b): SuggestedBusiness & { rank: number } => {
    const area = shareArea(areas, b.areas);
    const same = b.tradeId === own?.trade;
    return { ...b, rank: (area ? 2 : 0) + (same ? 0 : 1), reason: area ? `You both work in ${area}` : same ? 'Same trade, so you can pass on work when one of you is full' : 'A different trade, so you can refer customers to each other' };
  }).sort((a, b) => b.rank - a.rank).slice(0, 6).map(({ rank: _, ...b }) => b);
  return c.json<NetworkInfo>({ suggestions, waiting, blocked, connections: rows.flatMap((r): ConnectionRow[] => { const business = known.find(k => k.id === r.profile_id); return business && business.relation !== 'none' ? [{ id: r.id, business, relation: business.relation, note: r.note, created_at: r.created_at }] : []; }) });
});
network.post('/connections', requireOwner, async c => {
  const { businessId, note } = await readBody(c, z.object({ businessId: z.string().max(200), note: z.string().trim().max(300).default('') }));
  keepPrivate({ note });
  const me = await named(c);
  const other = await findBusiness(c, businessId, me.id);
  if (other.workspace_id === me.id) fail(422, 'This is your own business');
  await batch(c.env.DB, [
    // Whoever declined may change their mind. Whoever was declined cannot ask again.
    sql`DELETE FROM network_connections WHERE workspace_id = ${other.workspace_id} AND target_workspace_id = ${me.id} AND status = 'declined'`,
    sql`INSERT INTO network_connections(id, workspace_id, target_workspace_id, note) VALUES (${crypto.randomUUID()}, ${me.id}, ${other.workspace_id}, ${note || null})`,
    tellOwners(other.workspace_id, `${me.name} wants to connect with you`, me.demo),
  ]).catch(orGone('There is already a connection or an open request between you'));
  return c.json({ ok: true }, 201);
});
network.post('/connections/:id', requireOwner, async c => {
  const { action } = await readBody(c, z.object({ action: z.enum(['accept', 'decline', 'withdraw', 'remove']) }));
  const me = await actor(c);
  const n = await drizzle(c.env.DB).get<{ id: string; workspace_id: string; target_workspace_id: string; status: string } | undefined>(sql`SELECT id, workspace_id, target_workspace_id, status FROM network_connections WHERE id = ${c.req.param('id')} AND ${me.id} IN (workspace_id, target_workspace_id)`) ?? fail(404, 'Connection not found');
  const received = n.target_workspace_id === me.id;
  // Only the business that was asked can answer, and only the one that asked can take it back.
  if (action === 'remove' ? n.status !== 'accepted' : action === 'withdraw' ? received || n.status !== 'pending' : !received || n.status !== 'pending') fail(409, MOVED_ON);
  const guard = sql`id = ${n.id} AND status = ${n.status}`;
  await batch(c.env.DB, action === 'accept' || action === 'decline' ? [
    sql`UPDATE network_connections SET status = ${action === 'accept' ? 'accepted' : 'declined'} WHERE ${guard}`,
    ...(action === 'accept' ? [tellOwners(n.workspace_id, `${me.name ?? 'A business'} accepted your connection request`, me.demo)] : []),
  ] : [sql`DELETE FROM network_connections WHERE ${guard}`]);
  return c.json({ action });
});

/* Work for other businesses */
const opportunitySchema = z.object({
  title: text(1, 'Enter a title', 100), tradeId: z.string().refine(t => t in TRADE_GUIDE, 'Choose the trade you need'), description: text(10, 'Describe the work in a few words', 2000), requirements: z.string().trim().max(1000), area: text(1, 'Enter a general area', 80),
  startDate: daySchema.nullable(), endDate: daySchema.nullable(), budgetMinCents: centsSchema.nullable(), budgetMaxCents: centsSchema.nullable(),
}).superRefine((o, ctx) => {
  if (o.startDate && o.endDate && o.endDate < o.startDate) ctx.addIssue({ code: 'custom', path: ['endDate'], message: 'The end date must not be before the start date' });
  if ((o.budgetMinCents === null) !== (o.budgetMaxCents === null)) ctx.addIssue({ code: 'custom', path: ['budgetMaxCents'], message: 'Enter both ends of the budget, or neither' });
  if (o.budgetMinCents !== null && o.budgetMaxCents !== null && o.budgetMaxCents < o.budgetMinCents) ctx.addIssue({ code: 'custom', path: ['budgetMaxCents'], message: 'The highest budget must not be below the lowest' });
});
network.get('/opportunities', async c => {
  const trade = c.req.query('trade');
  return c.json(await opportunityRows(c, trade ? sql`o.trade_id = ${trade}` : sql`1`));
});
network.post('/opportunities', requireOwner, async c => {
  const o = await readBody(c, opportunitySchema);
  keepPrivate({ title: o.title, description: o.description, requirements: o.requirements, area: o.area });
  const me = await named(c);
  const id = crypto.randomUUID();
  await batch(c.env.DB, [
    sql`INSERT INTO opportunities(id, workspace_id, trade_id, title, description, requirements, area, start_date, end_date, budget_min_cents, budget_max_cents, currency) SELECT ${id}, id, ${o.tradeId}, ${o.title}, ${o.description}, ${o.requirements || null}, ${o.area}, ${o.startDate}, ${o.endDate}, ${o.budgetMinCents}, ${o.budgetMaxCents}, currency FROM workspaces WHERE id = ${me.id}`,
    audit(c, 'opportunity.posted', 'workspace', c.var.member.workspaceId),
  ]);
  return c.json({ id }, 201);
});
network.post('/opportunities/:id/close', requireOwner, async c => {
  const changed = await drizzle(c.env.DB).get(sql`UPDATE opportunities SET status = 'closed' WHERE id = ${c.req.param('id')} AND workspace_id = ${c.var.member.workspaceId} AND status = 'open' RETURNING id`);
  return changed ? c.json({ status: 'closed' }) : fail(404, 'Open opportunity not found');
});
network.post('/opportunities/:id/interest', requireOwner, async c => {
  const { note } = await readBody(c, z.object({ note: text(1, 'Write a short note, so they know why you fit', 600) }));
  keepPrivate({ note });
  const me = await named(c);
  const o = await drizzle(c.env.DB).get<{ id: string; workspace_id: string; title: string; status: string } | undefined>(sql`SELECT o.id, o.workspace_id, o.title, o.status FROM opportunities o JOIN business_profiles p ON p.workspace_id = o.workspace_id WHERE o.id = ${c.req.param('id')} AND ${visible(me.id)}`) ?? fail(404, 'Opportunity not found');
  if (o.workspace_id === me.id) fail(422, 'You posted this yourself');
  await batch(c.env.DB, [
    // A withdrawn interest may be sent again. Any other earlier answer stays as it is.
    sql`DELETE FROM opportunity_interests WHERE opportunity_id = ${o.id} AND workspace_id = ${me.id} AND status = 'withdrawn'`,
    sql`INSERT INTO opportunity_interests(id, opportunity_id, workspace_id, note) VALUES (${crypto.randomUUID()}, (SELECT id FROM opportunities WHERE id = ${o.id} AND status = 'open'), ${me.id}, ${note})`,
    tellOwners(o.workspace_id, `${me.name} is interested in: ${o.title}`, me.demo),
  ]).catch(orGone(o.status === 'open' ? 'You already answered this one' : 'This opportunity is no longer open'));
  return c.json({ ok: true }, 201);
});
/** Choosing one business fills the opportunity, and puts the work in that business's review queue. */
network.post('/interests/:id', requireOwner, async c => {
  const { status } = await readBody(c, z.object({ status: z.enum(['chosen', 'declined', 'withdrawn']) }));
  const me = await actor(c);
  const i = await drizzle(c.env.DB).get<{ id: string; workspace_id: string; status: string; opportunity_id: string; poster: string; title: string; description: string; area: string; start_date: string | null; poster_name: string; demo: number } | undefined>(sql`SELECT i.id, i.workspace_id, i.status, i.opportunity_id, o.workspace_id AS poster, o.title, o.description, o.area, o.start_date, ${NAME} AS poster_name,
      (p.demo_for IS NOT NULL OR EXISTS (SELECT 1 FROM business_profiles x WHERE x.workspace_id = i.workspace_id AND x.demo_for IS NOT NULL)) AS demo
    FROM opportunity_interests i JOIN opportunities o ON o.id = i.opportunity_id JOIN business_profiles p ON p.workspace_id = o.workspace_id WHERE i.id = ${c.req.param('id')} AND ${me.id} = ${status === 'withdrawn' ? sql`i.workspace_id` : sql`o.workspace_id`}`) ?? fail(404, 'Answer not found');
  const details: RequestDetails = { name: i.poster_name, phone: '', email: '', address: null, service: i.title, offered: null, inArea: null, ...assess(i.description), preferred: null, summary: `${i.title} in ${i.area}` };
  await batch(c.env.DB, [
    sql`UPDATE opportunity_interests SET status = CASE WHEN status = 'sent' THEN ${status} END WHERE id = ${i.id}`,
    ...(status === 'chosen' ? [
      sql`UPDATE opportunities SET status = CASE WHEN status = 'open' THEN 'filled' END WHERE id = ${i.opportunity_id}`,
      sql`UPDATE opportunity_interests SET status = 'declined' WHERE opportunity_id = ${i.opportunity_id} AND status = 'sent'`,
      insertRequest(c, requestIdIn(i.workspace_id, !!i.demo), { source: 'opportunity', key: i.id, description: i.description, details }, i.workspace_id),
      tellOwners(i.workspace_id, `${i.poster_name} chose you for: ${i.title}`, !!i.demo),
    ] : []),
  ]).catch(orGone(MOVED_ON));
  return c.json({ status });
});

/* Referrals. What travels is the trade, a general area and a summary. The customer's details stay behind, and so does the request they came from. */
const referralSchema = z.object({
  businessId: z.string().max(200), tradeId: z.string().refine(t => t in TRADE_GUIDE, 'Choose the trade'), summary: text(10, 'Describe the work in a few words', 1000), area: text(1, 'Enter a general area', 80), requestId: z.string().max(200).nullable(),
  customerAgreed: z.literal(true, { message: 'Ask the customer first, then confirm it here' }),
});
network.get('/referrals', async c => {
  const { workspaceId: me } = c.var.member;
  return c.json(await drizzle(c.env.DB).all<ReferralRow>(sql`SELECT f.id, CASE WHEN f.workspace_id = ${me} THEN 'out' ELSE 'in' END AS direction, p.id AS business_id, ${NAME} AS business_name, p.demo_for IS NOT NULL AS fictional, f.trade_id, f.shared_summary AS summary, f.area, f.status, f.created_at, r.id AS request_id, j.id AS job_id
    FROM referrals f JOIN business_profiles p ON p.workspace_id = CASE WHEN f.workspace_id = ${me} THEN f.target_workspace_id ELSE f.workspace_id END
    LEFT JOIN requests r ON r.workspace_id = ${me} AND f.target_workspace_id = ${me} AND r.source = 'referral' AND r.source_event_key = f.id LEFT JOIN jobs j ON j.workspace_id = r.workspace_id AND j.request_id = r.id
    WHERE f.workspace_id = ${me} OR (f.target_workspace_id = ${me} AND f.status IN ('sent', 'accepted', 'declined')) ORDER BY f.status IN ('draft', 'sent') DESC, f.created_at DESC, f.rowid DESC LIMIT 100`));
});
/** Managers may prepare a referral. It leaves only when the owner approves it. */
network.post('/referrals', async c => {
  const r = await readBody(c, referralSchema);
  keepPrivate({ summary: r.summary, area: r.area });
  const db = drizzle(c.env.DB);
  const me = await named(c);
  const to = await findBusiness(c, r.businessId, me.id);
  if (to.workspace_id === me.id) fail(422, 'Choose another business');
  if (r.requestId) {
    const own = await db.get<{ details_json: string | null } | undefined>(sql`SELECT details_json FROM requests WHERE workspace_id = ${me.id} AND id = ${r.requestId}`) ?? fail(404, 'Request not found');
    const d = own.details_json ? JSON.parse(own.details_json) as RequestDetails : null;
    if (d && [d.name, ...d.name.split(/\s+/), d.address?.line ?? ''].some(part => part.length > 2 && r.summary.toLowerCase().includes(part.toLowerCase()))) fail(422, 'Take the customer’s name and address out of the summary', 'summary');
  }
  const id = crypto.randomUUID();
  await batch(c.env.DB, [sql`INSERT INTO referrals(id, workspace_id, target_workspace_id, request_id, shared_summary, consent_at, status, trade_id, area, created_by) VALUES (${id}, ${me.id}, ${to.workspace_id}, ${r.requestId}, ${r.summary}, CURRENT_TIMESTAMP, 'draft', ${r.tradeId}, ${r.area}, ${c.var.user.id})`]);
  return c.json({ id }, 201);
});
network.post('/referrals/:id', requireOwner, async c => {
  const { action } = await readBody(c, z.object({ action: z.enum(['send', 'accept', 'decline', 'withdraw']) }));
  const me = await actor(c);
  const sender = action === 'send' || action === 'withdraw';
  const f = await drizzle(c.env.DB).get<{ id: string; workspace_id: string; target_workspace_id: string; status: string; summary: string; area: string; trade_id: string; sender_name: string; demo: number } | undefined>(sql`SELECT f.id, f.workspace_id, f.target_workspace_id, f.status, f.shared_summary AS summary, f.area, f.trade_id, ${NAME} AS sender_name,
      (p.demo_for IS NOT NULL OR EXISTS (SELECT 1 FROM business_profiles x WHERE x.workspace_id = f.target_workspace_id AND x.demo_for IS NOT NULL)) AS demo
    FROM referrals f JOIN business_profiles p ON p.workspace_id = f.workspace_id WHERE f.id = ${c.req.param('id')} AND ${me.id} = ${sender ? sql`f.workspace_id` : sql`f.target_workspace_id AND f.status <> 'draft'`}`) ?? fail(404, 'Referral not found');
  // Blocked after it was written: it stays where it is.
  if (action === 'send' && !await drizzle(c.env.DB).get(sql`SELECT 1 FROM business_profiles p WHERE p.workspace_id = ${f.target_workspace_id} AND ${visible(me.id)}`)) fail(422, 'This business can no longer be reached');
  const from = action === 'send' ? sql`'draft'` : action === 'withdraw' ? sql`'draft', 'sent'` : sql`'sent'`;
  const status = { send: 'sent', accept: 'accepted', decline: 'declined', withdraw: 'withdrawn' }[action];
  const trade = f.trade_id === 'hvac' ? 'HVAC' : f.trade_id;
  const title = `${trade[0]!.toUpperCase()}${trade.slice(1)} work in ${f.area}`;
  const details: RequestDetails = { name: `Customer of ${f.sender_name}`, phone: '', email: '', address: null, service: null, offered: null, inArea: null, ...assess(f.summary), preferred: null, summary: title };
  await batch(c.env.DB, [
    sql`UPDATE referrals SET status = CASE WHEN status IN (${from}) THEN ${status} END, decided_at = CURRENT_TIMESTAMP WHERE id = ${f.id}`,
    ...(action === 'send' ? [tellOwners(f.target_workspace_id, `${f.sender_name} referred a customer to you: ${title}`, !!f.demo)] : []),
    ...(action === 'accept' ? [insertRequest(c, requestIdIn(f.target_workspace_id, !!f.demo), { source: 'referral', key: f.id, description: f.summary, details }, f.target_workspace_id)] : []),
    ...(action === 'accept' || action === 'decline' ? [tellOwners(f.workspace_id, `${me.name ?? 'The business'} ${status} your referral: ${title}`, !!f.demo)] : []),
  ]).catch(orGone(MOVED_ON));
  return c.json({ status });
});

/* Messages. Only between businesses that are connected or working together, never open to everyone, and never sent outside TradeGrid. */
const mayTalk = (a: SQL | string, b: SQL | string) => sql`(NOT EXISTS (SELECT 1 FROM business_blocks k WHERE (k.workspace_id = ${a} AND k.blocked_workspace_id = ${b}) OR (k.workspace_id = ${b} AND k.blocked_workspace_id = ${a})) AND (
  EXISTS (SELECT 1 FROM network_connections n WHERE n.status = 'accepted' AND ${pair(a, b)})
  OR EXISTS (SELECT 1 FROM referrals n WHERE n.status = 'accepted' AND ${pair(a, b)})
  OR EXISTS (SELECT 1 FROM opportunity_interests i JOIN opportunities o ON o.id = i.opportunity_id WHERE i.status = 'chosen' AND ((i.workspace_id = ${a} AND o.workspace_id = ${b}) OR (i.workspace_id = ${b} AND o.workspace_id = ${a})))))`;
const OTHER = (me: string) => sql`CASE WHEN v.workspace_a = ${me} THEN v.workspace_b ELSE v.workspace_a END`;
const conversationRows = async (c: Context<Env>, where: SQL) => {
  const { workspaceId: me } = c.var.member;
  const rows = await drizzle(c.env.DB).all<{ id: string; business_id: string; name: string; trade: string; fictional: number; last: string; last_at: string; unread: number; open: number }>(sql`SELECT v.id, p.id AS business_id, ${NAME} AS name, ${sql.raw(inProfile('tradeId'))} AS trade, p.demo_for IS NOT NULL AS fictional, m.body AS last, m.created_at AS last_at,
      (SELECT COUNT(*) FROM conversation_messages u WHERE u.conversation_id = v.id AND u.workspace_id <> ${me} AND u.read_at IS NULL) AS unread, ${mayTalk(me, sql`p.workspace_id`)} AS open
    FROM conversations v JOIN business_profiles p ON p.workspace_id = ${OTHER(me)} JOIN conversation_messages m ON m.id = (SELECT id FROM conversation_messages x WHERE x.conversation_id = v.id ORDER BY x.created_at DESC, x.rowid DESC LIMIT 1)
    WHERE ${me} IN (v.workspace_a, v.workspace_b) AND ${where} ORDER BY m.created_at DESC, m.rowid DESC LIMIT 100`);
  return rows.map(({ business_id, name, trade, open, ...r }): ConversationRow => ({ ...r, open: !!open, business: { id: business_id, name, tradeId: trade } }));
};
network.get('/conversations', async c => c.json(await conversationRows(c, sql`1`)));
network.get('/conversations/:id', async c => {
  const { workspaceId: me } = c.var.member;
  const row = (await conversationRows(c, sql`v.id = ${c.req.param('id')}`))[0] ?? fail(404, 'Conversation not found');
  const messages = await drizzle(c.env.DB).all<Omit<ConversationMessage, 'about'> & { kind: 'opportunity' | 'referral' | null; label: string | null }>(sql`SELECT * FROM (SELECT m.id, m.workspace_id = ${me} AS mine, m.body, m.created_at, m.about_kind AS kind, COALESCE(o.title, f.shared_summary) AS label, m.rowid AS seq
    FROM conversation_messages m LEFT JOIN opportunities o ON m.about_kind = 'opportunity' AND o.id = m.about_id LEFT JOIN referrals f ON m.about_kind = 'referral' AND f.id = m.about_id WHERE m.conversation_id = ${row.id} ORDER BY m.created_at DESC, m.rowid DESC LIMIT 200) ORDER BY created_at, seq`);
  return c.json<Conversation>({ row, messages: messages.map(({ kind, label, id, mine, body, created_at }) => ({ id, mine, body, created_at, about: kind && label ? { kind, label } : null })) });
});
network.post('/conversations/:id/read', requireOwner, async c => {
  const { workspaceId: me } = c.var.member;
  await drizzle(c.env.DB).run(sql`UPDATE conversation_messages SET read_at = CURRENT_TIMESTAMP WHERE read_at IS NULL AND workspace_id <> ${me} AND conversation_id IN (SELECT id FROM conversations WHERE id = ${c.req.param('id')} AND ${me} IN (workspace_a, workspace_b))`);
  return c.json({ ok: true });
});
/** The first message starts the conversation. */
network.post('/messages', requireOwner, async c => {
  const input = await readBody(c, z.object({ businessId: z.string().max(200), body: text(1, 'Write a message', 2000), about: z.object({ kind: z.enum(['opportunity', 'referral']), id: z.string().max(200) }).nullable().default(null) }));
  keepPrivate({ body: input.body });
  const db = drizzle(c.env.DB);
  const me = await named(c);
  // Someone playing a fictional business writes to their own, which may not be shown to others yet.
  const other = me.demo && input.businessId === 'me' ? { workspace_id: c.var.member.workspaceId } : await findBusiness(c, input.businessId, me.id);
  if (other.workspace_id === me.id || !(await db.get<{ ok: number }>(sql`SELECT ${mayTalk(me.id, other.workspace_id)} AS ok`)).ok) fail(403, 'You can write to a business once you are connected or working together');
  if (input.about) {
    const { kind, id } = input.about;
    const related = kind === 'referral' ? sql`SELECT 1 FROM referrals n WHERE n.id = ${id} AND n.status <> 'draft' AND ${pair(me.id, other.workspace_id)}` : sql`SELECT 1 FROM opportunities WHERE id = ${id} AND workspace_id IN (${me.id}, ${other.workspace_id})`;
    if (!await db.get(related)) fail(404, 'That opportunity or referral is not between you');
  }
  const [a, b] = [me.id, other.workspace_id].sort() as [string, string];
  await batch(c.env.DB, [
    sql`INSERT INTO conversations(id, workspace_a, workspace_b) VALUES (${crypto.randomUUID()}, ${a}, ${b}) ON CONFLICT DO NOTHING`,
    sql`INSERT INTO conversation_messages(id, conversation_id, workspace_id, body, about_kind, about_id, created_at) SELECT ${crypto.randomUUID()}, id, ${me.id}, ${input.body}, ${input.about?.kind ?? null}, ${input.about?.id ?? null}, ${new Date().toISOString()} FROM conversations WHERE workspace_a = ${a} AND workspace_b = ${b}`,
    tellOwners(other.workspace_id, `New message from ${me.name}`, me.demo),
  ]);
  return c.json(await db.get<{ id: string }>(sql`SELECT id FROM conversations WHERE workspace_a = ${a} AND workspace_b = ${b}`), 201);
});

/* Staying safe */
network.put('/blocks/:businessId', requireOwner, async c => {
  const { blocked } = await readBody(c, z.object({ blocked: z.boolean() }));
  const { workspaceId: me } = c.var.member;
  const db = drizzle(c.env.DB);
  const found = blocked ? await findBusiness(c, c.req.param('businessId')) : await db.get<{ workspace_id: string } | undefined>(sql`SELECT p.workspace_id FROM business_profiles p JOIN business_blocks b ON b.blocked_workspace_id = p.workspace_id WHERE b.workspace_id = ${me} AND p.id = ${c.req.param('businessId')}`) ?? fail(404, 'Business not found');
  if (found.workspace_id === me) fail(422, 'This is your own business');
  await batch(c.env.DB, blocked ? [
    sql`INSERT OR IGNORE INTO business_blocks(workspace_id, blocked_workspace_id) VALUES (${me}, ${found.workspace_id})`,
    sql`DELETE FROM network_connections WHERE (workspace_id = ${me} AND target_workspace_id = ${found.workspace_id}) OR (workspace_id = ${found.workspace_id} AND target_workspace_id = ${me})`,
  ] : [sql`DELETE FROM business_blocks WHERE workspace_id = ${me} AND blocked_workspace_id = ${found.workspace_id}`]);
  return c.json({ blocked });
});
/** shortcut: reports are stored and nobody is told, add a review page for TradeGrid staff before real businesses join. */
network.post('/reports', requireOwner, async c => {
  const r = await readBody(c, z.object({ businessId: z.string().max(200), reason: z.enum(Object.keys(REPORT_REASONS) as [keyof typeof REPORT_REASONS]), note: z.string().trim().max(1000) }));
  const b = await findBusiness(c, r.businessId);
  if (b.workspace_id === c.var.member.workspaceId) fail(422, 'This is your own business');
  await batch(c.env.DB, [sql`INSERT INTO business_reports(id, workspace_id, reported_workspace_id, reported_by, reason, note) VALUES (${crypto.randomUUID()}, ${c.var.member.workspaceId}, ${b.workspace_id}, ${c.var.user.id}, ${r.reason}, ${r.note || null})`, audit(c, 'business.reported', 'workspace', c.var.member.workspaceId)]);
  return c.json({ ok: true }, 201);
});
export default network;
