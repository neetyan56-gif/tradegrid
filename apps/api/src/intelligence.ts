import { Hono } from 'hono';
import { drizzle } from 'drizzle-orm/d1';
import { sql } from 'drizzle-orm';
import type { CreditHistory, IntelligenceInfo, ProcessingRow } from '@tradegrid/shared';
import type { Env } from './env';
import { ensurePeriod } from './credits';
import { requireManager } from './member';
import { providerList, providersOf } from './providers';

const intelligence = new Hono<Env>();
intelligence.use('*', requireManager);
intelligence.get('/', async c => {
  const db = drizzle(c.env.DB);
  const ws = c.var.member.workspaceId;
  const [waiting, history] = await Promise.all([
    db.get<{ n: number }>(sql`SELECT COUNT(*) AS n FROM requests WHERE workspace_id = ${ws} AND status = 'needs_review' AND details_json IS NOT NULL`),
    // Each part is cut short before joining, so a long history is never read in full.
    db.all<ProcessingRow>(sql`SELECT * FROM (
      SELECT * FROM (SELECT created_at AS at, 'receptionist' AS kind, 'Call: ' || json_extract(details_json, '$.title') AS label, 'Request written' AS outcome, 0 AS credits, 1 AS simulated FROM call_sessions WHERE workspace_id = ${ws} AND details_json IS NOT NULL ORDER BY created_at DESC LIMIT 15)
      UNION ALL SELECT * FROM (SELECT created_at, 'vision', 'Session: ' || json_extract(details_json, '$.title'), 'Checked by you', 0, 1 FROM vision_sessions WHERE workspace_id = ${ws} AND details_json IS NOT NULL ORDER BY created_at DESC LIMIT 15)
      UNION ALL SELECT * FROM (SELECT MAX(created_at), 'inbox', COUNT(*) || ' messages sorted', SUM(json_extract(details_json, '$.kind') = 'request') || ' requests found', 0, 1 FROM inbox_messages WHERE workspace_id = ${ws} AND details_json IS NOT NULL HAVING COUNT(*) > 0)
      UNION ALL SELECT * FROM (SELECT r.created_at, 'report', 'Report: ' || j.title, 'Approved', 0, 1 FROM job_reports r JOIN jobs j ON j.workspace_id = r.workspace_id AND j.id = r.job_id WHERE r.workspace_id = ${ws} ORDER BY r.rowid DESC LIMIT 15)
      UNION ALL SELECT * FROM (SELECT a.created_at, 'run', f.name, CASE a.status WHEN 'completed' THEN 'Done' WHEN 'failed' THEN 'Failed, no charge' WHEN 'released' THEN 'Stopped, no charge' ELSE 'Working' END, COALESCE(a.actual_credits, 0), 0 FROM ai_runs a JOIN features f ON f.id = a.feature_id WHERE a.workspace_id = ${ws} ORDER BY a.created_at DESC LIMIT 15)
    ) ORDER BY datetime(at) DESC LIMIT 15`),
  ]);
  return c.json<IntelligenceInfo>({ simulation: !!providersOf(c.env).language, waiting: waiting.n, providers: providerList(c.env), history });
});
intelligence.get('/credits', async c => {
  const db = drizzle(c.env.DB);
  const ws = c.var.member.workspaceId;
  await ensurePeriod(c.env.DB, ws);
  const [periods, entries] = await Promise.all([
    db.all<CreditHistory['periods'][number]>(sql`SELECT period_start, period_end, granted, spent, reserved FROM ai_credit_periods WHERE workspace_id = ${ws} ORDER BY period_start DESC LIMIT 12`),
    db.all<CreditHistory['entries'][number]>(sql`SELECT l.created_at AS at, l.event_type AS type, l.credit_amount AS credits, f.name AS feature FROM ai_credit_ledger l LEFT JOIN ai_runs r ON r.workspace_id = l.workspace_id AND r.id = l.run_id LEFT JOIN features f ON f.id = r.feature_id WHERE l.workspace_id = ${ws} ORDER BY l.rowid DESC LIMIT 50`),
  ]);
  return c.json<CreditHistory>({ periods, entries });
});
export default intelligence;
