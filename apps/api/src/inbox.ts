import { Hono, type Context } from 'hono';
import { drizzle } from 'drizzle-orm/d1';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { type InboxInfo, type InboxMessage, type MessageKind, type Understanding } from '@tradegrid/shared';
import type { Env } from './env';
import { batch } from './batch';
import { fail, isSample, readBody, requireManager, requireOwner } from './member';
import { providersOf, schemas } from './providers';
import { localToday } from './queries';
import { receptionistOf, requestDetails, understand } from './receptionist';
import { insertRequest, needFeature, requestRows, sampleId } from './requests';

type Details = Pick<InboxMessage, 'contact' | 'kind' | 'service' | 'summary' | 'reply' | 'safety' | 'reply_approved_at'> & { understood: Understanding };
type Row = Omit<InboxMessage, keyof Details | 'request'> & { request_id: string | null; details_json: string };
const rowsOf = (c: Context<Env>, where: SQL = sql`1`) => drizzle(c.env.DB).all<Row>(sql`SELECT id, channel, sender, subject, body, created_at AS received_at, ${isSample('id')} AS sample, status, request_id, details_json FROM inbox_messages
  WHERE workspace_id = ${c.var.member.workspaceId} AND details_json IS NOT NULL AND ${where} ORDER BY created_at DESC, rowid DESC LIMIT 100`);
const findMessage = async (c: Context<Env>) => { const row = (await rowsOf(c, sql`id = ${c.req.param('messageId')}`))[0] ?? fail(404, 'Message not found'); return { ...row, details: JSON.parse(row.details_json) as Details }; };

/** What the sender wrote about themselves. Read here, so no AI service ever has to see it. */
const contactIn = (channel: string, contact: string, body: string) => {
  const place = body.match(/\b(\d+[A-Za-z]? (?:[A-Z][\w’'-]+ ){1,3}(?:Street|St|Avenue|Ave|Road|Rd|Lane|Ln|Drive|Dr|Court|Ct|Crescent|Boulevard|Blvd|Way))\b(?:,? (?:in )?([A-Z][\w-]+))?/);
  return { phone: body.match(/\+?\d[\d\s().-]{6,}\d/)?.[0] ?? '', email: channel === 'email' ? contact.toLowerCase() : body.match(/[\w.+-]+@[\w-]+\.[\w.-]*\w/)?.[0].toLowerCase() ?? '', address: place ? { line: place[1]!, city: place[2] ?? '', region: '', postalCode: '' } : null };
};
async function requestFor(c: Context<Env>, m: { externalId: string; channel: string; sender: string; contact: string; body: string }, found: Understanding) {
  const id = sampleId(c, 'request', `inbox-${m.externalId}`);
  const details = requestDetails((await receptionistOf(c)).settings, m.body, found, { name: m.sender, ...contactIn(m.channel, m.contact, m.body) });
  return { id, details, statement: insertRequest(c, id, { source: m.channel === 'email' ? 'email' : 'social', key: m.externalId, description: m.body.slice(0, 4000), details }) };
}

const inbox = new Hono<Env>();
inbox.use('*', requireManager);
inbox.get('/', async c => {
  const [rows, requests] = await Promise.all([rowsOf(c), requestRows(drizzle(c.env.DB), c.var.member.workspaceId, sql`r.source IN ('email', 'social')`)]);
  return c.json<InboxInfo>({ simulation: !!providersOf(c.env).messages, messages: rows.map(({ details_json, request_id, ...m }) => {
    const { understood: _, ...details } = JSON.parse(details_json) as Details;
    const request = requests.find(r => r.id === request_id) ?? null;
    return { ...m, ...details, request, status: request?.status === 'converted' ? 'converted' : m.status };
  }) });
});

/** Fetches new messages and sorts each one once. A message that is already here is never read, sorted or charged again. */
inbox.post('/sync', requireOwner, async c => {
  const { messages, language } = providersOf(c.env);
  if (!messages || !language) fail(404, 'Not found');
  await needFeature(c, 'inbox');
  const { workspaceId } = c.var.member;
  const db = drizzle(c.env.DB);
  const { business, settings } = await receptionistOf(c);
  const today = localToday(business.timezone);
  const fetched = schemas.messages.parse(await messages.list({ after: null, today, timezone: business.timezone, trade: business.trade_id }, AbortSignal.timeout(15_000)));
  const known = new Set((await db.all<{ external_id: string }>(sql`SELECT external_id FROM inbox_messages WHERE workspace_id = ${workspaceId}`)).map(m => m.external_id));
  let added = 0;
  for (const m of fetched.filter(f => !known.has(f.externalId))) {
    const understood = await understand(c, language, { featureId: 'inbox', key: `inbox:${m.externalId}` }, m.body, settings.services);
    const request = await requestFor(c, m, understood);
    // Anything urgent or dangerous becomes a request, whatever the sorting said.
    const kind: MessageKind = request.details.urgency === 'normal' ? understood.kind : 'request';
    const details: Details = { contact: m.contact, kind, service: request.details.service, summary: understood.summary, reply: understood.reply, reply_approved_at: null, safety: { urgency: request.details.urgency, hazard: request.details.hazard, advice: request.details.advice }, understood };
    try {
      await batch(c.env.DB, [
        ...(kind === 'request' ? [request.statement] : []),
        sql`INSERT INTO inbox_messages(id, workspace_id, external_id, channel, sender, subject, body, request_id, status, details_json, created_at) VALUES (${sampleId(c, 'message', m.externalId)}, ${workspaceId}, ${m.externalId}, ${m.channel}, ${m.sender}, ${m.subject}, ${m.body}, ${kind === 'request' ? request.id : null}, ${kind === 'spam' ? 'spam' : 'new'}, ${JSON.stringify(details)}, ${m.receivedAt})`,
      ]);
      added++;
    } catch (error) { if (!String(error).includes('UNIQUE')) throw error; } // another window fetched it first
  }
  return c.json({ added });
});

inbox.post('/:messageId/status', requireOwner, async c => {
  const { status } = await readBody(c, z.object({ status: z.enum(['new', 'dismissed', 'spam']) }));
  const m = await findMessage(c);
  const { workspaceId } = c.var.member;
  // A message that became a job stays one: its request cannot be rejected, and NULL then stops both changes.
  await batch(c.env.DB, [
    ...(m.request_id ? [sql`UPDATE requests SET status = CASE WHEN status <> 'converted' THEN ${status === 'new' ? 'needs_review' : 'rejected'} END, decided_by = ${c.var.user.id}, decided_at = CURRENT_TIMESTAMP WHERE workspace_id = ${workspaceId} AND id = ${m.request_id}`] : []),
    sql`UPDATE inbox_messages SET status = ${status} WHERE workspace_id = ${workspaceId} AND id = ${m.id}`,
  ]).catch(error => { if (String(error).includes('requests.status')) fail(409, 'This message is already a job'); throw error; });
  return c.json({ status });
});
/** For a message that was sorted as something else. */
inbox.post('/:messageId/request', requireOwner, async c => {
  const m = await findMessage(c);
  if (m.request_id) fail(409, 'This message already has a request');
  const { workspaceId } = c.var.member;
  const externalId = m.id.slice(sampleId(c, 'message', '').length);
  const request = await requestFor(c, { ...m, externalId, contact: m.details.contact }, m.details.understood);
  await batch(c.env.DB, [request.statement, sql`UPDATE inbox_messages SET request_id = ${request.id}, status = 'new', details_json = json_set(details_json, '$.kind', 'request') WHERE workspace_id = ${workspaceId} AND id = ${m.id}`])
    .catch(error => { if (String(error).includes('UNIQUE')) fail(409, 'This message already has a request'); throw error; });
  return c.json({ id: request.id }, 201);
});
/** Keeps the wording the owner agreed to. Nothing is sent: connectors can only read. */
inbox.put('/:messageId/reply', requireOwner, async c => {
  const { reply } = await readBody(c, z.object({ reply: z.string().trim().min(1, 'Write a reply first').max(2000) }));
  const m = await findMessage(c);
  const at = new Date().toISOString();
  await batch(c.env.DB, [sql`UPDATE inbox_messages SET details_json = json_set(details_json, '$.reply', ${reply}, '$.reply_approved_at', ${at}) WHERE workspace_id = ${c.var.member.workspaceId} AND id = ${m.id}`]);
  return c.json({ reply_approved_at: at });
});
export default inbox;
