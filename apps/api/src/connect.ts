import type { Context } from 'hono';
import { drizzle } from 'drizzle-orm/d1';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { ALL_PICTURES, AVAILABILITY, COLLABORATION, CONTACT_WAYS, privateDetail, TRADE_GUIDE, type BusinessCard, type ListingCard, type OpportunityRow, type PublicProfile, type Relation } from '@tradegrid/shared';
import type { Env } from './env';
import { contains, fail } from './member';

/* What Marketplace and Network share: who can see whom, what can be seen, and who is acting. */

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Choose a time');
const line = (max: number) => z.string().trim().min(1, 'Fill this in or remove it').max(max);
/** The one list of public fields. Everything shown to another business passes through it, and zod drops what is not named here. */
export const profileSchema = z.object({
  name: z.string().trim().min(1, 'Enter a business name').max(120),
  tradeId: z.string().refine(id => id in TRADE_GUIDE, 'Choose an industry'),
  description: z.string().trim().max(1000),
  services: z.array(line(60)).max(12, 'List up to 12 services'),
  areas: z.array(line(60)).max(12, 'List up to 12 areas'),
  hours: z.array(z.object({ from: clock, to: clock }).refine(h => h.from < h.to, 'Closing time must be after opening time').nullable()).length(7),
  portfolio: z.array(z.object({ title: line(80), text: z.string().trim().max(400), picture: z.string().refine(p => ALL_PICTURES.includes(p), 'Choose one of the pictures').nullable() })).max(8, 'Show up to 8 projects'),
  contact: z.enum(CONTACT_WAYS), collaboration: z.array(z.enum(COLLABORATION)).max(COLLABORATION.length), availability: z.enum(AVAILABILITY), availabilityNote: z.string().trim().max(120),
});
export const publicProfile = (json: string): PublicProfile => profileSchema.parse(JSON.parse(json));
/** Stops a text that would hand over a customer's contact details or address. */
export function keepPrivate(texts: Record<string, string>) {
  for (const [field, text] of Object.entries(texts)) {
    const found = privateDetail(text);
    if (found) fail(422, `Take out ${found}. Other businesses would see it.`, field);
  }
}

/** Ids of the businesses that `me` may see: itself, its own fictional ones (and they see it), and staging accounts that chose to be shown. Blocking hides both ways. */
export const visible = (me: string) => sql`p.public_json IS NOT NULL AND (p.workspace_id = ${me} OR p.demo_for = ${me} OR (p.demo_for IS NULL AND p.published = 1) OR EXISTS (SELECT 1 FROM business_profiles d WHERE d.workspace_id = ${me} AND d.demo_for = p.workspace_id))
  AND NOT EXISTS (SELECT 1 FROM business_blocks b WHERE (b.workspace_id = ${me} AND b.blocked_workspace_id = p.workspace_id) OR (b.workspace_id = p.workspace_id AND b.blocked_workspace_id = ${me}))
  AND EXISTS (SELECT 1 FROM workspaces w WHERE w.id = p.workspace_id AND w.archived_at IS NULL)`;
export const ACTIVE = sql.raw(`l.status = 'published' AND l.paused_at IS NULL`);
export const pair = (a: SQL | string, b: SQL | string) => sql`((n.workspace_id = ${a} AND n.target_workspace_id = ${b}) OR (n.workspace_id = ${b} AND n.target_workspace_id = ${a}))`;
/** Someone who was declined sees that. Whoever declined sees nothing, and may still ask later. */
const relation = (me: string) => sql`COALESCE((SELECT CASE WHEN n.status = 'accepted' THEN 'connected' WHEN n.status = 'pending' THEN CASE WHEN n.workspace_id = ${me} THEN 'sent' ELSE 'received' END WHEN n.workspace_id = ${me} THEN 'declined' END FROM network_connections n WHERE ${pair(me, sql.raw('p.workspace_id'))}), 'none')`;

type CardRow = { id: string; public_json: string; listings: number; mine: number; fictional: number; saved: number; relation: Relation };
export const toCard = ({ public_json, ...r }: CardRow): BusinessCard => {
  const { name, tradeId, description, services, areas, collaboration, availability } = publicProfile(public_json);
  return { ...r, name, tradeId, description, services, areas, collaboration, availability };
};
/** Only the public record and counts are selected. No other column of a business is ever read here. */
export const cardColumns = (c: Context<Env>) => sql`p.id, p.public_json, (SELECT COUNT(*) FROM listings l WHERE l.workspace_id = p.workspace_id AND ${ACTIVE}) AS listings, p.workspace_id = ${c.var.member.workspaceId} AS mine, p.demo_for IS NOT NULL AS fictional,
  EXISTS (SELECT 1 FROM saved_businesses s WHERE s.workspace_id = ${c.var.member.workspaceId} AND s.user_id = ${c.var.user.id} AND s.saved_workspace_id = p.workspace_id) AS saved, ${relation(c.var.member.workspaceId)} AS relation`;
export const cards = async (c: Context<Env>, where: SQL, tail: SQL) => (await drizzle(c.env.DB).all<CardRow>(sql`SELECT ${cardColumns(c)} FROM business_profiles p WHERE ${visible(c.var.member.workspaceId)} AND ${where} ${tail}`)).map(toCard);

/** Every word has to be somewhere in one of the columns. */
export const everyWord = (columns: string[], text: string) => { const words = text.trim().slice(0, 100).split(/\s+/).filter(Boolean).slice(0, 6); return words.length ? sql.join(words.map(w => contains(columns, w)), sql` AND `) : sql`1`; };
export const inProfile = (field: string) => `json_extract(p.public_json, '$.${field}')`;
export const NAME = sql.raw(inProfile('name'));

/** Turns a public id into the business behind it, if `me` may see it. */
export async function findBusiness(c: Context<Env>, id: string, me = c.var.member.workspaceId) {
  return await drizzle(c.env.DB).get<{ workspace_id: string; name: string; demo: number } | undefined>(sql`SELECT p.workspace_id, ${NAME} AS name, p.demo_for IS NOT NULL AS demo FROM business_profiles p WHERE p.id = ${id} AND ${visible(me)}`) ?? fail(404, 'Business not found');
}
/**
 * The business an action is done for. ?as=<id> lets an owner play one of their own fictional businesses, so a demonstration runs
 * both sides through the same checks. It can never name a real business: demo_for must be the owner's workspace.
 */
export async function actor(c: Context<Env>) {
  const as = c.req.query('as');
  const where = as ? sql`p.id = ${as} AND p.demo_for = ${c.var.member.workspaceId}` : sql`p.workspace_id = ${c.var.member.workspaceId}`;
  const found = await drizzle(c.env.DB).get<{ id: string; public_json: string | null } | undefined>(sql`SELECT p.workspace_id AS id, p.public_json FROM business_profiles p WHERE ${where}`);
  if (as && !found) fail(404, 'Business not found');
  return { id: found?.id ?? c.var.member.workspaceId, name: found?.public_json ? publicProfile(found.public_json).name : null, demo: !!as };
}
/** Other businesses see who is asking, so a public profile comes first. */
export async function named(c: Context<Env>) {
  const me = await actor(c);
  return { ...me, name: me.name ?? fail(422, 'Save your public profile first, so the other business can see who you are') };
}

/** Tells the owners of a business. A fictional business has no members, so nobody is told. */
export const tellOwners = (workspaceId: string, body: string, sample: boolean) =>
  sql`INSERT INTO notifications(id, workspace_id, user_id, kind, body) SELECT lower(hex(randomblob(16))), workspace_id, user_id, ${sample ? 'simulated_market' : 'market'}, ${body} FROM memberships WHERE workspace_id = ${workspaceId} AND role = 'owner' AND status = 'active'`;
/** Runs a guarded batch. A guard sets a required column to NULL when the record has moved on, which undoes everything. */
export const orGone = (message: string) => (error: unknown): never => { if (/NOT NULL|UNIQUE/.test(String(error))) fail(409, message); throw error; };
export const requestIdIn = (workspaceId: string, sample: boolean) => `${sample ? `sample-${workspaceId}-request-` : ''}${crypto.randomUUID()}`;

export const listingCards = (c: Context<Env>, where: SQL, tail: SQL) => drizzle(c.env.DB).all<ListingCard>(sql`SELECT l.id, l.title, COALESCE(l.description, '') AS description, l.trade_id, l.service, l.picture, COALESCE(l.area, '') AS area, l.pricing, l.price_cents, l.currency, COALESCE(l.availability, '') AS availability, substr(l.id, 1, 7) = 'sample-' AS sample,
    p.id AS business_id, ${NAME} AS business_name, p.workspace_id = ${c.var.member.workspaceId} AS mine, p.demo_for IS NOT NULL AS fictional, ${sql.raw(inProfile('availability'))} AS business_availability
  FROM listings l JOIN business_profiles p ON p.workspace_id = l.workspace_id WHERE ${ACTIVE} AND l.trade_id IS NOT NULL AND ${visible(c.var.member.workspaceId)} AND ${where} ${tail}`);

export async function opportunityRows(c: Context<Env>, where: SQL): Promise<OpportunityRow[]> {
  const db = drizzle(c.env.DB);
  const me = c.var.member.workspaceId;
  const rows = await db.all<Omit<OpportunityRow, 'my_interest' | 'interests'> & { interest_id: string | null; interest_status: NonNullable<OpportunityRow['my_interest']>['status'] | null }>(sql`SELECT o.id, o.title, o.trade_id, o.description, o.requirements, o.area, o.start_date, o.end_date, o.budget_min_cents, o.budget_max_cents, o.currency, o.status, o.created_at,
      p.id AS business_id, ${NAME} AS business_name, o.workspace_id = ${me} AS mine, p.demo_for IS NOT NULL AS fictional, i.id AS interest_id, i.status AS interest_status
    FROM opportunities o JOIN business_profiles p ON p.workspace_id = o.workspace_id LEFT JOIN opportunity_interests i ON i.opportunity_id = o.id AND i.workspace_id = ${me}
    WHERE ${visible(me)} AND (o.status = 'open' OR o.workspace_id = ${me} OR i.id IS NOT NULL) AND ${where} ORDER BY o.status = 'open' DESC, o.created_at DESC, o.rowid DESC LIMIT 100`);
  const interests = rows.some(r => r.mine) ? await db.all<NonNullable<OpportunityRow['interests']>[number] & { opportunity_id: string }>(sql`SELECT i.id, i.opportunity_id, p.id AS business_id, ${NAME} AS business_name, ${sql.raw(inProfile('tradeId'))} AS trade_id, p.demo_for IS NOT NULL AS fictional, i.note, i.status, i.created_at
    FROM opportunity_interests i JOIN opportunities o ON o.id = i.opportunity_id JOIN business_profiles p ON p.workspace_id = i.workspace_id WHERE o.workspace_id = ${me} AND i.status <> 'withdrawn' AND ${visible(me)} ORDER BY i.status = 'chosen' DESC, i.created_at, i.rowid`) : [];
  return rows.map(({ interest_id, interest_status, ...r }) => ({ ...r, my_interest: interest_id ? { id: interest_id, status: interest_status! } : null, interests: r.mine ? interests.filter(i => i.opportunity_id === r.id).map(({ opportunity_id: _, ...i }) => i) : null }));
}
