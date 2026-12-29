import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import { drizzle } from 'drizzle-orm/d1';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { fitsTeam, isEntitled, type Dashboard, type Financials, type Role } from '@tradegrid/shared';
import type { Env } from './env';
import { requireUser } from './auth';
import { batch } from './batch';
import { loadCatalog } from './catalog';

const validTimezone = (tz: string) => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; } };
const onboardingSchema = z.object({
  name: z.string().trim().min(1, 'Enter your business name').max(120),
  tradeId: z.string(),
  serviceArea: z.string().trim().max(200),
  timezone: z.string().max(64).refine(validTimezone, 'Choose a valid time zone'),
  currency: z.enum(['CAD', 'USD']),
  teamSize: z.number().int().min(1, 'Team size must be at least 1').max(10_000),
  monthlyJobs: z.number().int().min(0).max(100_000),
  planId: z.string(),
  featureIds: z.array(z.string()).max(50),
});

/** Every workspace query is scoped by the id proven here. Non-members get 404 so ids cannot be probed. */
const requireMember = createMiddleware<Env>(async (c, next) => {
  const workspaceId = c.req.param('workspaceId') ?? '';
  const member = await drizzle(c.env.DB).get<{ role: Role } | undefined>(sql`
    SELECT m.role FROM memberships m JOIN workspaces w ON w.id = m.workspace_id
    WHERE m.workspace_id = ${workspaceId} AND m.user_id = ${c.var.user.id} AND m.status = 'active' AND w.archived_at IS NULL`);
  if (!member) return c.json({ error: 'Not found' }, 404);
  c.set('member', { workspaceId, role: member.role });
  c.header('Cache-Control', 'no-store');
  await next();
});
/** Founder decision: revenue, wages and profit are strictly owner-only. Any route returning them must use this. */
const requireOwner = createMiddleware<Env>(async (c, next) => (c.var.member.role === 'owner' ? next() : c.json({ error: 'Owner access required' }, 403)));

const workspaces = new Hono<Env>();

workspaces.post('/', requireUser, async c => {
  const parsed = onboardingSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]!.message, field: parsed.error.issues[0]!.path[0] }, 400);
  const input = parsed.data;
  const db = drizzle(c.env.DB);
  const catalog = await loadCatalog(db);
  const plan = catalog.plans.find(p => p.id === input.planId);
  if (!plan || !catalog.trades.some(t => t.id === input.tradeId) || input.featureIds.some(id => !catalog.features.some(f => f.id === id))) return c.json({ error: 'Unknown industry, plan or feature' }, 400);
  if (!fitsTeam(plan, input.teamSize)) return c.json({ error: `${plan.name} supports up to ${plan.seat_limit} users` }, 422);
  const blocked = catalog.features.find(f => input.featureIds.includes(f.id) && !isEntitled(catalog.planFeatures, plan.id, f.id));
  if (blocked) return c.json({ error: `${blocked.name} is not included in ${plan.name}` }, 422);

  const user = c.var.user;
  // One owned business per account: the fixed key makes double-submits and races fail the whole batch.
  const membershipId = `owner:${user.id}`;
  const owned = () => db.get<{ workspace_id: string } | undefined>(sql`SELECT workspace_id FROM memberships WHERE id = ${membershipId}`);
  const conflict = (workspaceId: string) => c.json({ error: 'This account already owns a business', workspaceId }, 409);
  const existing = await owned();
  if (existing) return conflict(existing.workspace_id);

  const id = crypto.randomUUID();
  const start = new Date();
  // shortcut: 30-day demo period, use the billing provider's period when payments go live
  const [from, to] = [start.toISOString(), new Date(start.getTime() + 30 * 86_400_000).toISOString()];
  const statements = [
    sql`INSERT INTO workspaces(id, name, trade_id, timezone, currency, team_size, monthly_jobs) VALUES (${id}, ${input.name}, ${input.tradeId}, ${input.timezone}, ${input.currency}, ${input.teamSize}, ${input.monthlyJobs})`,
    sql`INSERT INTO memberships(id, workspace_id, user_id, role) VALUES (${membershipId}, ${id}, ${user.id}, 'owner')`,
    sql`INSERT INTO business_profiles(id, workspace_id, public_name, service_area) VALUES (${crypto.randomUUID()}, ${id}, ${input.name}, ${input.serviceArea || null})`,
    // Always 'demo': no payment has been taken, so a paid plan here is a selection, not a purchase.
    sql`INSERT INTO subscriptions(id, workspace_id, plan_id, status, period_start, period_end) VALUES (${crypto.randomUUID()}, ${id}, ${plan.id}, 'demo', ${from}, ${to})`,
    ...catalog.features.map(f => sql`INSERT INTO workspace_features(id, workspace_id, feature_id, enabled) VALUES (${crypto.randomUUID()}, ${id}, ${f.id}, ${input.featureIds.includes(f.id) ? 1 : 0})`),
    sql`INSERT INTO audit_logs(id, workspace_id, actor_user_id, action, entity_type, entity_id) VALUES (${crypto.randomUUID()}, ${id}, ${user.id}, 'workspace.created', 'workspace', ${id})`,
  ];
  // Enterprise credits are custom (NULL), so nothing is granted until they are agreed.
  if (plan.base_ai_credits) {
    const periodId = crypto.randomUUID();
    // shortcut: only Essential has approved presets, other plans keep one shared pool; store presets per plan once more are approved
    const preset = plan.id === 'essential' ? catalog.tradeFeatures.filter(t => t.trade_id === input.tradeId && input.featureIds.includes(t.feature_id)) : [];
    statements.push(
      sql`INSERT INTO ai_credit_periods(id, workspace_id, period_start, period_end, granted) VALUES (${periodId}, ${id}, ${from}, ${to}, ${plan.base_ai_credits})`,
      sql`INSERT INTO ai_credit_ledger(id, workspace_id, period_id, event_key, event_type, credit_amount) VALUES (${crypto.randomUUID()}, ${id}, ${periodId}, ${`grant:${periodId}`}, 'grant', ${plan.base_ai_credits})`,
      ...preset.map(a => sql`INSERT INTO ai_allocations(id, workspace_id, period_id, feature_id, allocated) VALUES (${crypto.randomUUID()}, ${id}, ${periodId}, ${a.feature_id}, ${a.allocation_weight})`),
    );
  }
  try {
    await batch(c.env.DB, statements);
  } catch (error) {
    const raced = await owned();
    if (raced) return conflict(raced.workspace_id);
    throw error;
  }
  return c.json({ workspaceId: id }, 201);
});

workspaces.get('/:workspaceId/dashboard', requireUser, requireMember, async c => {
  const { workspaceId, role } = c.var.member;
  const db = drizzle(c.env.DB);
  const now = new Date().toISOString();
  const [workspace, subscription, seats, features, credits] = await Promise.all([
    db.get<Dashboard['workspace']>(sql`SELECT w.id, w.name, t.name AS trade_name, b.service_area, w.team_size, w.timezone, w.currency
      FROM workspaces w JOIN trades t ON t.id = w.trade_id LEFT JOIN business_profiles b ON b.workspace_id = w.id WHERE w.id = ${workspaceId}`),
    db.get<Dashboard['subscription']>(sql`SELECT s.plan_id, p.name AS plan_name, s.status, COALESCE(s.seat_limit_override, p.seat_limit) AS seat_limit
      FROM subscriptions s JOIN plans p ON p.id = s.plan_id WHERE s.workspace_id = ${workspaceId}`),
    db.get<{ n: number }>(sql`SELECT COUNT(*) AS n FROM memberships WHERE workspace_id = ${workspaceId} AND status = 'active'`),
    // enabled requires the plan too, so a later downgrade switches a feature off by itself
    db.all<Dashboard['features'][number]>(sql`SELECT f.id, f.name, COALESCE(pf.enabled, 0) AS entitled,
        (COALESCE(wf.enabled, 0) AND COALESCE(pf.enabled, 0)) AS enabled, COALESCE(a.allocated, 0) AS allocated, r.credits_per_unit, r.unit
      FROM features f JOIN subscriptions s ON s.workspace_id = ${workspaceId}
      LEFT JOIN plan_features pf ON pf.plan_id = s.plan_id AND pf.feature_id = f.id
      LEFT JOIN workspace_features wf ON wf.workspace_id = s.workspace_id AND wf.feature_id = f.id
      LEFT JOIN ai_credit_periods cp ON cp.workspace_id = s.workspace_id AND cp.period_start <= ${now} AND cp.period_end > ${now}
      LEFT JOIN ai_allocations a ON a.workspace_id = s.workspace_id AND a.period_id = cp.id AND a.feature_id = f.id
      JOIN ai_rates r ON r.feature_id = f.id AND r.effective_from = (SELECT MAX(effective_from) FROM ai_rates WHERE feature_id = f.id AND effective_from <= date('now'))
      ORDER BY f.rowid`),
    db.get<Dashboard['credits'] | undefined>(sql`SELECT granted, reserved, spent, period_end FROM ai_credit_periods WHERE workspace_id = ${workspaceId} AND period_start <= ${now} AND period_end > ${now}`),
  ]);
  return c.json<Dashboard>({ workspace, role, subscription, seatsUsed: seats.n, features, credits: credits ?? null });
});

workspaces.get('/:workspaceId/financials', requireUser, requireMember, requireOwner, async c => {
  const db = drizzle(c.env.DB);
  const { workspaceId } = c.var.member;
  const [revenue, wages] = await Promise.all([
    db.all<Financials['revenue'][number]>(sql`SELECT currency, SUM(amount_cents) AS cents FROM payments WHERE workspace_id = ${workspaceId} AND status = 'succeeded' GROUP BY currency`),
    db.all<Financials['wages'][number]>(sql`SELECT membership_id, hourly_cents, currency FROM private_wages WHERE workspace_id = ${workspaceId} ORDER BY effective_from DESC`),
  ]);
  return c.json<Financials>({ revenue, wages });
});

export default workspaces;
