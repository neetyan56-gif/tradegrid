import { drizzle } from 'drizzle-orm/d1';
import { sql } from 'drizzle-orm';
import { batch } from './batch';

/** The same day n months later, or the last day of a shorter month. Counted from the start each time, so the 31st comes back after February. */
export function addMonths(iso: string, n: number) {
  const d = new Date(iso);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  return d.toISOString();
}

type Period = { id: string; granted: number; reserved: number; spent: number; period_end: string };
/**
 * The credit period that covers this moment, started if the last one ran out. Periods are a month long, join up without a gap, and are
 * counted from the end of the first one. Unused credits end with their period. Months in which nobody came by are not granted afterwards.
 * It runs when someone opens the business or an AI feature needs credits, so no timer is involved.
 * shortcut: a demo plan renews by itself, use the billing provider's paid periods once payments go live.
 */
export async function ensurePeriod(d1: D1Database, workspaceId: string, now = new Date()): Promise<Period | null> {
  const db = drizzle(d1);
  const at = now.toISOString();
  const current = async () => await db.get<Period | undefined>(sql`SELECT id, granted, reserved, spent, period_end FROM ai_credit_periods WHERE workspace_id = ${workspaceId} AND period_start <= ${at} AND period_end > ${at}`) ?? null;
  const found = await current();
  if (found) return found;
  const plan = await db.get<{ anchor: string | null; latest: string | null; credits: number | null; plan_id: string; trade_id: string } | undefined>(sql`SELECT (SELECT MIN(period_end) FROM ai_credit_periods WHERE workspace_id = w.id) AS anchor, (SELECT MAX(period_end) FROM ai_credit_periods WHERE workspace_id = w.id) AS latest,
    p.base_ai_credits AS credits, p.id AS plan_id, w.trade_id FROM workspaces w JOIN subscriptions s ON s.workspace_id = w.id JOIN plans p ON p.id = s.plan_id WHERE w.id = ${workspaceId} AND s.status IN ('demo', 'trial', 'active')`);
  // Enterprise credits are agreed by hand, and a business without any period never had credits to renew.
  if (!plan?.credits || !plan.anchor || plan.latest! > at) return null;
  let n = 0;
  while (addMonths(plan.anchor, n + 1) <= at) n++;
  const id = crypto.randomUUID();
  const start = addMonths(plan.anchor, n);
  try {
    await batch(d1, [
      sql`INSERT INTO ai_credit_periods(id, workspace_id, period_start, period_end, granted) VALUES (${id}, ${workspaceId}, ${start}, ${addMonths(plan.anchor, n + 1)}, ${plan.credits})`,
      sql`INSERT INTO ai_credit_ledger(id, workspace_id, period_id, event_key, event_type, credit_amount) VALUES (${crypto.randomUUID()}, ${workspaceId}, ${id}, ${`renew:${start}`}, 'grant', ${plan.credits})`,
      sql`INSERT INTO ai_allocations(id, workspace_id, period_id, feature_id, allocated) SELECT lower(hex(randomblob(16))), ${workspaceId}, ${id}, t.feature_id, t.credits FROM plan_trade_allocations t
        JOIN workspace_features wf ON wf.workspace_id = ${workspaceId} AND wf.feature_id = t.feature_id AND wf.enabled = 1 WHERE t.plan_id = ${plan.plan_id} AND t.trade_id = ${plan.trade_id}`,
    ]);
  } catch (error) {
    // Two visits at once: the other one renewed it first, and this whole attempt was undone.
    if (!String(error).includes('UNIQUE')) throw error;
  }
  return current();
}

export type CreditProblem = 'not_entitled' | 'switched_off' | 'not_enough' | 'duplicate' | 'too_fast';
export class CreditError extends Error { constructor(readonly code: CreditProblem) { super(code); } }

/** Paid AI actions one business may start in a minute. */
export const RUNS_PER_MINUTE = 30;
const HOLD_MINUTES = 60;

/**
 * Sets credits aside before a paid AI action. One all-or-nothing write checks the plan's credits and every other feature's share, so two
 * requests at once can never spend the same credits. A feature uses its own share first, then the credits nobody set aside.
 */
export async function reserve(d1: D1Database, workspaceId: string, { featureId, units, key }: { featureId: string; units: number; key: string }, now = new Date()) {
  if (!Number.isInteger(units) || units < 1) throw new RangeError('units must be a whole number of at least 1');
  const db = drizzle(d1);
  const f = await db.get<{ entitled: number; enabled: number; rate_id: string; rate: number } | undefined>(sql`SELECT COALESCE(pf.enabled, 0) AS entitled, COALESCE(wf.enabled, 0) AS enabled, r.id AS rate_id, r.credits_per_unit AS rate
    FROM subscriptions s LEFT JOIN plan_features pf ON pf.plan_id = s.plan_id AND pf.feature_id = ${featureId} LEFT JOIN workspace_features wf ON wf.workspace_id = s.workspace_id AND wf.feature_id = ${featureId}
    JOIN ai_rates r ON r.feature_id = ${featureId} AND r.effective_from = (SELECT MAX(effective_from) FROM ai_rates WHERE feature_id = ${featureId} AND effective_from <= date(${now.toISOString()})) WHERE s.workspace_id = ${workspaceId}`);
  if (!f?.entitled) throw new CreditError('not_entitled');
  if (!f.enabled) throw new CreditError('switched_off');
  const period = await ensurePeriod(d1, workspaceId, now);
  if (!period) throw new CreditError('not_enough');
  await releaseForgotten(d1, workspaceId, now);
  const id = crypto.randomUUID();
  const credits = units * f.rate;
  const free = sql`(SELECT cp.granted - COALESCE((SELECT SUM(allocated) FROM ai_allocations WHERE workspace_id = cp.workspace_id AND period_id = cp.id), 0)
      - COALESCE((SELECT SUM(MAX(0, u.used - COALESCE(a.allocated, 0))) FROM (SELECT feature_id, SUM(used) AS used FROM (
          SELECT feature_id, COALESCE(actual_credits, reserved_credits) AS used FROM ai_runs WHERE workspace_id = ${workspaceId} AND period_id = ${period.id} AND status IN ('reserved', 'running', 'completed')
          UNION ALL SELECT ${featureId}, ${credits}) GROUP BY feature_id) u LEFT JOIN ai_allocations a ON a.workspace_id = ${workspaceId} AND a.period_id = ${period.id} AND a.feature_id = u.feature_id), 0)
    FROM ai_credit_periods cp WHERE cp.id = ${period.id})`;
  const lastMinute = sql`(SELECT COUNT(*) FROM ai_runs WHERE workspace_id = ${workspaceId} AND created_at > ${new Date(now.getTime() - 60_000).toISOString()})`;
  try {
    // Columns that may not be empty stop the whole write: status when credits are short, reserved_credits when it goes too fast.
    await batch(d1, [
      sql`INSERT INTO ai_runs(id, workspace_id, period_id, feature_id, rate_id, idempotency_key, status, reserved_credits, created_at)
        VALUES (${id}, ${workspaceId}, ${period.id}, ${featureId}, ${f.rate_id}, ${key}, CASE WHEN ${free} >= 0 THEN 'reserved' END, CASE WHEN ${lastMinute} < ${RUNS_PER_MINUTE} THEN ${credits} END, ${now.toISOString()})`,
      sql`UPDATE ai_credit_periods SET reserved = reserved + ${credits} WHERE id = ${period.id}`,
      sql`INSERT INTO ai_credit_ledger(id, workspace_id, run_id, period_id, event_key, event_type, credit_amount) VALUES (${crypto.randomUUID()}, ${workspaceId}, ${id}, ${period.id}, ${`reserve:${id}`}, 'reserve', ${credits})`,
    ]);
  } catch (error) {
    const text = String(error);
    if (text.includes('ai_runs.idempotency_key')) throw new CreditError('duplicate');
    if (text.includes('ai_runs.status') || text.includes('CHECK')) throw new CreditError('not_enough');
    if (text.includes('ai_runs.reserved_credits')) throw new CreditError('too_fast');
    throw error;
  }
  return { id, credits, rate: f.rate };
}

/** Ends a run exactly once. The credits it used are spent, and the rest goes back. Never more than was set aside. Returns false when it had already ended. */
async function settle(d1: D1Database, workspaceId: string, runId: string, end: { status: 'completed' | 'failed' | 'released'; credits: number; reference?: string; error?: string }) {
  const db = drizzle(d1);
  const run = await db.get<{ period_id: string; reserved_credits: number } | undefined>(sql`SELECT period_id, reserved_credits FROM ai_runs WHERE workspace_id = ${workspaceId} AND id = ${runId}`);
  if (!run) return false;
  const spent = Math.min(end.credits, run.reserved_credits);
  const back = run.reserved_credits - spent;
  const entry = (type: 'finalize' | 'release', amount: number) => (amount > 0 ? [sql`INSERT INTO ai_credit_ledger(id, workspace_id, run_id, period_id, event_key, event_type, credit_amount) VALUES (${crypto.randomUUID()}, ${workspaceId}, ${runId}, ${run.period_id}, ${`${type}:${runId}`}, ${type}, ${amount})`] : []);
  try {
    await batch(d1, [
      sql`UPDATE ai_runs SET status = CASE WHEN status IN ('reserved', 'running') THEN ${end.status} END, actual_credits = ${spent}, provider_reference = ${end.reference ?? null}, error_code = ${end.error ?? null} WHERE workspace_id = ${workspaceId} AND id = ${runId}`,
      sql`UPDATE ai_credit_periods SET reserved = reserved - ${run.reserved_credits}, spent = spent + ${spent} WHERE id = ${run.period_id}`,
      ...entry('finalize', spent), ...entry('release', back),
    ]);
    return true;
  } catch (error) {
    if (String(error).includes('ai_runs.status')) return false;
    throw error;
  }
}
export const finalize = (d1: D1Database, workspaceId: string, run: { id: string; rate: number }, units: number, reference?: string) => settle(d1, workspaceId, run.id, { status: 'completed', credits: units * run.rate, reference });
/** A failed action costs nothing. */
export const release = (d1: D1Database, workspaceId: string, runId: string, error: string) => settle(d1, workspaceId, runId, { status: 'failed', credits: 0, error });
/** Gives back credits held by actions that never reported an end, for example after a crash. */
async function releaseForgotten(d1: D1Database, workspaceId: string, now: Date) {
  const old = await drizzle(d1).all<{ id: string }>(sql`SELECT id FROM ai_runs WHERE workspace_id = ${workspaceId} AND status IN ('reserved', 'running') AND created_at < ${new Date(now.getTime() - HOLD_MINUTES * 60_000).toISOString()} LIMIT 10`);
  for (const { id } of old) await settle(d1, workspaceId, id, { status: 'released', credits: 0, error: 'no_answer' });
}
