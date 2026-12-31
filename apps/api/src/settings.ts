import { Hono } from 'hono';
import { drizzle } from 'drizzle-orm/d1';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { fitsTeam, type Notice, type Plan, type TeamMember } from '@tradegrid/shared';
import type { Env } from './env';
import { batch } from './batch';
import { audit, fail, readBody, requireManager, requireOwner, validTimezone } from './member';
import { teamRows } from './queries';

const settings = new Hono<Env>();

settings.get('/team', requireManager, async c => {
  const db = drizzle(c.env.DB);
  const { timezone } = await db.get<{ timezone: string }>(sql`SELECT timezone FROM workspaces WHERE id = ${c.var.member.workspaceId}`);
  return c.json<TeamMember[]>(await teamRows(db, c.var.member.workspaceId, timezone));
});

settings.put('/settings', requireOwner, async c => {
  const input = await readBody(c, z.object({
    name: z.string().trim().min(1, 'Enter your business name').max(120), tradeId: z.string().max(40), serviceArea: z.string().trim().max(200), description: z.string().trim().max(1000),
    currency: z.enum(['CAD', 'USD']), timezone: z.string().max(64).refine(validTimezone, 'Choose a valid time zone'), teamSize: z.number().int().min(1, 'Team size must be at least 1').max(10_000),
  }));
  const db = drizzle(c.env.DB);
  const { workspaceId } = c.var.member;
  if (!await db.get(sql`SELECT 1 FROM trades WHERE id = ${input.tradeId}`)) fail(400, 'Choose an industry', 'tradeId');
  const plan = await db.get<Plan>(sql`SELECT p.id, p.name, COALESCE(s.seat_limit_override, p.seat_limit) AS seat_limit FROM subscriptions s JOIN plans p ON p.id = s.plan_id WHERE s.workspace_id = ${workspaceId}`);
  if (!fitsTeam(plan, input.teamSize)) fail(422, `${plan.name} supports up to ${plan.seat_limit} users`, 'teamSize');
  await batch(c.env.DB, [
    sql`UPDATE workspaces SET name = ${input.name}, trade_id = ${input.tradeId}, timezone = ${input.timezone}, currency = ${input.currency}, team_size = ${input.teamSize} WHERE id = ${workspaceId}`,
    sql`INSERT INTO business_profiles(id, workspace_id, public_name, service_area, description) VALUES (${crypto.randomUUID()}, ${workspaceId}, ${input.name}, ${input.serviceArea || null}, ${input.description || null})
      ON CONFLICT(workspace_id) DO UPDATE SET public_name = excluded.public_name, service_area = excluded.service_area, description = excluded.description`,
    audit(c, 'workspace.updated', 'workspace', workspaceId),
  ]);
  return c.json({ id: workspaceId });
});

/** Turning a feature on sets aside its approved share of the credits, as onboarding does, but never more than is left. Off returns it. */
settings.put('/features/:featureId', requireOwner, async c => {
  const { enabled } = await readBody(c, z.object({ enabled: z.boolean() }));
  const db = drizzle(c.env.DB);
  const { workspaceId } = c.var.member;
  const featureId = c.req.param('featureId');
  const feature = await db.get<{ name: string; plan: string; entitled: number } | undefined>(sql`SELECT f.name, p.name AS plan, COALESCE(pf.enabled, 0) AS entitled
    FROM features f JOIN subscriptions s ON s.workspace_id = ${workspaceId} JOIN plans p ON p.id = s.plan_id LEFT JOIN plan_features pf ON pf.plan_id = p.id AND pf.feature_id = f.id WHERE f.id = ${featureId}`) ?? fail(404, 'Feature not found');
  if (enabled && !feature.entitled) fail(422, `${feature.name} is not included in ${feature.plan}`);
  const now = new Date().toISOString();
  const period = await db.get<{ id: string } | undefined>(sql`SELECT id FROM ai_credit_periods WHERE workspace_id = ${workspaceId} AND period_start <= ${now} AND period_end > ${now}`);
  await batch(c.env.DB, [
    sql`INSERT INTO workspace_features(id, workspace_id, feature_id, enabled) VALUES (${crypto.randomUUID()}, ${workspaceId}, ${featureId}, ${enabled ? 1 : 0}) ON CONFLICT(workspace_id, feature_id) DO UPDATE SET enabled = excluded.enabled`,
    ...(!period ? [] : enabled ? [sql`INSERT INTO ai_allocations(id, workspace_id, period_id, feature_id, allocated)
        SELECT ${crypto.randomUUID()}, w.id, cp.id, t.feature_id, MIN(t.credits, cp.granted - (SELECT COALESCE(SUM(allocated), 0) FROM ai_allocations a WHERE a.workspace_id = w.id AND a.period_id = cp.id AND a.feature_id <> t.feature_id))
        FROM workspaces w JOIN subscriptions s ON s.workspace_id = w.id JOIN ai_credit_periods cp ON cp.id = ${period.id} JOIN plan_trade_allocations t ON t.plan_id = s.plan_id AND t.trade_id = w.trade_id AND t.feature_id = ${featureId}
        WHERE w.id = ${workspaceId} ON CONFLICT(workspace_id, period_id, feature_id) DO NOTHING`]
      : [sql`DELETE FROM ai_allocations WHERE workspace_id = ${workspaceId} AND period_id = ${period.id} AND feature_id = ${featureId}`]),
    audit(c, enabled ? 'feature.enabled' : 'feature.disabled', 'workspace', workspaceId),
  ]);
  return c.json({ enabled });
});

settings.get('/notifications', async c => c.json<Notice[]>(await drizzle(c.env.DB).all<Notice>(sql`SELECT id, kind, body, read_at, created_at FROM notifications WHERE workspace_id = ${c.var.member.workspaceId} AND user_id = ${c.var.user.id} ORDER BY rowid DESC LIMIT 20`)));
settings.post('/notifications/read', async c => {
  await drizzle(c.env.DB).run(sql`UPDATE notifications SET read_at = CURRENT_TIMESTAMP WHERE workspace_id = ${c.var.member.workspaceId} AND user_id = ${c.var.user.id} AND read_at IS NULL`);
  return c.json({ ok: true });
});
export default settings;
