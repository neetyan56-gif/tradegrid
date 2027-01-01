import { Hono, type Context } from 'hono';
import { drizzle, type DrizzleD1Database } from 'drizzle-orm/d1';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import type { RequestDetails, RequestRow, RequestSource } from '@tradegrid/shared';
import type { Env } from './env';
import { batch } from './batch';
import { audit, fail, isSample, readBody, requireManager, requireOwner } from './member';
import { createJob, jobSchema } from './jobs';

/** The plan must include the feature and the owner must have turned it on, for simulations too. */
export async function needFeature(c: Context<Env>, featureId: string, on = true) {
  const f = await drizzle(c.env.DB).get<{ name: string; plan: string; entitled: number; enabled: number; rate: number }>(sql`SELECT f.name, p.name AS plan, COALESCE(pf.enabled, 0) AS entitled, COALESCE(wf.enabled, 0) AS enabled,
      (SELECT credits_per_unit FROM ai_rates WHERE feature_id = f.id AND effective_from <= date('now') ORDER BY effective_from DESC LIMIT 1) AS rate
    FROM features f JOIN subscriptions s ON s.workspace_id = ${c.var.member.workspaceId} JOIN plans p ON p.id = s.plan_id LEFT JOIN plan_features pf ON pf.plan_id = p.id AND pf.feature_id = f.id
    LEFT JOIN workspace_features wf ON wf.workspace_id = s.workspace_id AND wf.feature_id = f.id WHERE f.id = ${featureId}`);
  if (!f.entitled) fail(422, `${f.name} is not included in ${f.plan}`);
  if (on && !f.enabled) fail(422, `Turn on ${f.name} first`);
  return f;
}

/** Simulated results get a sample id, so they are labelled everywhere and leave together with the sample data. */
export const sampleId = (c: Context<Env>, kind: string, key: string) => `sample-${c.var.member.workspaceId}-${kind}-${key}`;
export const insertRequest = (c: Context<Env>, id: string, r: { source: RequestSource; key: string; description: string; details: RequestDetails }, workspaceId = c.var.member.workspaceId) =>
  sql`INSERT INTO requests(id, workspace_id, source, source_event_key, description, status, urgent, details_json, created_at) VALUES (${id}, ${workspaceId}, ${r.source}, ${r.key}, ${r.description}, 'needs_review', ${r.details.urgency === 'normal' ? 0 : 1}, ${JSON.stringify(r.details)}, ${new Date().toISOString()})`;

export async function requestRows(db: DrizzleD1Database, workspaceId: string, where: SQL = sql`1`) {
  const known = (column: string) => sql`(SELECT ${sql.raw(column)} FROM customers k WHERE k.workspace_id = r.workspace_id AND k.archived_at IS NULL AND ${isSample('k.id')} = ${isSample('r.id')}
    AND ((k.phone <> '' AND k.phone = json_extract(r.details_json, '$.phone')) OR (k.email <> '' AND k.email = json_extract(r.details_json, '$.email'))) ORDER BY k.rowid LIMIT 1)`;
  const rows = await db.all<Omit<RequestRow, 'details' | 'match'> & { details_json: string; known_id: string | null; known_name: string | null }>(sql`SELECT r.id, r.source, r.status, r.description, r.created_at, ${isSample('r.id')} AS sample, r.details_json, j.id AS job_id, (SELECT b.status FROM bookings b WHERE b.workspace_id = r.workspace_id AND b.request_id = r.id) AS booking, ${known('k.id')} AS known_id, ${known('k.name')} AS known_name
    FROM requests r LEFT JOIN jobs j ON j.workspace_id = r.workspace_id AND j.request_id = r.id WHERE r.workspace_id = ${workspaceId} AND r.details_json IS NOT NULL AND ${where}
    ORDER BY r.status = 'needs_review' DESC, r.urgent DESC, r.created_at DESC, r.rowid DESC LIMIT 50`);
  return rows.map(({ details_json, known_id, known_name, ...r }): RequestRow => ({ ...r, details: JSON.parse(details_json) as RequestDetails, match: known_id && known_name ? { id: known_id, name: known_name } : null }));
}
const findRequest = async (c: Context<Env>) => (await requestRows(drizzle(c.env.DB), c.var.member.workspaceId, sql`r.id = ${c.req.param('requestId')}`))[0] ?? fail(404, 'Request not found');

const requests = new Hono<Env>();
requests.use('*', requireManager);
requests.get('/', async c => c.json(await requestRows(drizzle(c.env.DB), c.var.member.workspaceId)));

requests.get('/:requestId', async c => c.json(await findRequest(c)));

/** The owner has read the request and decided what the job says. The request can become one job only, also when two windows try at once. */
requests.post('/:requestId/convert', requireOwner, async c => {
  const input = await readBody(c, jobSchema);
  const request = await findRequest(c);
  const taken = () => fail(409, 'This request was already decided. Reload the page to see it.');
  if (request.status !== 'needs_review') taken();
  if (request.source === 'marketplace' && !await drizzle(c.env.DB).get(sql`SELECT 1 FROM bookings WHERE workspace_id = ${c.var.member.workspaceId} AND request_id = ${request.id} AND status = 'accepted'`)) fail(409, 'Accept this request in the Marketplace first');
  const id = await createJob(c, input, { requestId: request.id, sample: !!request.sample, extra: jobId => [
    sql`UPDATE requests SET status = CASE WHEN status = 'needs_review' THEN 'converted' END, decided_by = ${c.var.user.id}, decided_at = CURRENT_TIMESTAMP WHERE workspace_id = ${c.var.member.workspaceId} AND id = ${request.id}`,
    audit(c, 'request.converted', 'job', jobId),
  ] }).catch(error => { if (/requests\.status|jobs\.request_id/.test(String(error))) taken(); throw error; });
  return c.json({ id }, 201);
});
requests.post('/:requestId/status', requireOwner, async c => {
  const { status } = await readBody(c, z.object({ status: z.enum(['needs_review', 'rejected']) }));
  const request = await findRequest(c);
  if (request.status === 'converted') fail(409, 'This request is already a job');
  if (request.source === 'marketplace') fail(409, 'Answer this request in the Marketplace, so the customer hears about it');
  await batch(c.env.DB, [sql`UPDATE requests SET status = ${status}, decided_by = ${c.var.user.id}, decided_at = CURRENT_TIMESTAMP WHERE workspace_id = ${c.var.member.workspaceId} AND id = ${request.id} AND status <> 'converted'`]);
  return c.json({ status });
});
export default requests;
