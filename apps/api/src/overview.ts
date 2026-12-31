import { Hono, type Context } from 'hono';
import { drizzle } from 'drizzle-orm/d1';
import { sql, type SQL } from 'drizzle-orm';
import { addDays, canManage, JOB_STATUSES, localDate, parseTime, PERIODS, type CostCategory, type InvoiceRow, type JobStatus, type Overview, type Period, type SearchResults, type WorkDay, type WorkDayJob } from '@tradegrid/shared';
import type { Env } from './env';
import { contains, fail } from './member';
import { activityRows, daysBetween, jobRows, localToday, OPEN, STATUS, teamRows, visibleJobs } from './queries';
import { invoiceRows, ISSUED_ON } from './invoices';
import { byCategory } from './money';

const overview = new Hono<Env>();

/** Every figure is counted from saved records. Each one's meaning is written next to it on the dashboard. */
overview.get('/overview', async c => {
  const id = (c.req.query('period') ?? '30d') as Period;
  if (!PERIODS.includes(id)) fail(400, 'Unknown period', 'period');
  const db = drizzle(c.env.DB);
  const member = c.var.member;
  const { timezone, currency } = await db.get<{ timezone: string; currency: string }>(sql`SELECT timezone, currency FROM workspaces WHERE id = ${member.workspaceId}`);
  const today = localToday(timezone);
  const from = { today, '7d': addDays(today, -6), '30d': addDays(today, -29), month: `${today.slice(0, 7)}-01` }[id];
  const period = daysBetween(from, today, timezone);
  const day = daysBetween(today, today, timezone);
  const week = daysBetween(today, addDays(today, 6), timezone);
  const now = new Date().toISOString();
  const live = sql`j.archived_at IS NULL`;
  const soon = sql`${live} AND ${STATUS} = 'scheduled' AND j.scheduled_start >= ${now} AND j.scheduled_start < ${week.end}`;
  const [counts, completed, upcomingCount, todayJobs, upcoming, requests, activity, team, sample] = await Promise.all([
    db.all<{ status: JobStatus; n: number }>(sql`SELECT ${STATUS} AS status, COUNT(*) AS n FROM jobs j WHERE ${visibleJobs(member)} AND ${live} GROUP BY 1`),
    db.get<{ n: number }>(sql`SELECT COUNT(*) AS n FROM jobs j WHERE ${visibleJobs(member)} AND ${STATUS} = 'completed' AND j.completed_at >= ${period.start} AND j.completed_at < ${period.end}`),
    db.get<{ n: number }>(sql`SELECT COUNT(*) AS n FROM jobs j WHERE ${visibleJobs(member)} AND ${soon}`),
    jobRows(db, member, sql`${live} AND ${STATUS} NOT IN ('cancelled', 'new_request') AND j.scheduled_start >= ${day.start} AND j.scheduled_start < ${day.end}`, sql`ORDER BY j.scheduled_start LIMIT 10`),
    jobRows(db, member, sql`${soon} AND j.scheduled_start >= ${day.end}`, sql`ORDER BY j.scheduled_start LIMIT 5`),
    jobRows(db, member, sql`${live} AND ${STATUS} = 'new_request'`, sql`ORDER BY j.number DESC LIMIT 5`),
    canManage(member.role) ? activityRows(db, member, 8) : [],
    canManage(member.role) ? teamRows(db, member.workspaceId, timezone) : null,
    db.get<{ found: number }>(sql`SELECT EXISTS (SELECT 1 FROM jobs WHERE workspace_id = ${member.workspaceId} AND substr(id, 1, 7) = 'sample-') OR EXISTS (SELECT 1 FROM job_costs WHERE workspace_id = ${member.workspaceId} AND substr(id, 1, 7) = 'sample-') AS found`),
  ]);
  const statusCounts = Object.fromEntries(JOB_STATUSES.map(s => [s, counts.find(r => r.status === s)?.n ?? 0])) as Overview['statusCounts'];
  return c.json<Overview>({
    period: { id, from, to: today }, statusCounts, today: todayJobs, upcoming, requests, activity, team, hasSample: !!sample.found,
    metrics: {
      activeJobs: statusCounts.scheduled + statusCounts.in_progress + statusCounts.on_hold, completedJobs: completed.n, upcoming: upcomingCount.n, newRequests: statusCounts.new_request,
      availableTeam: team && team.filter(m => m.today_jobs === 0).length,
    },
    money: member.role === 'owner' ? await moneyFor(c, currency, timezone, id === 'today' ? addDays(today, -6) : from, from, today) : null,
  });
});

async function moneyFor(c: Context<Env>, currency: string, timezone: string, trendFrom: string, from: string, today: string): Promise<Overview['money']> {
  const db = drizzle(c.env.DB);
  const { workspaceId } = c.var.member;
  const { start, end } = daysBetween(trendFrom < from ? trendFrom : from, today, timezone);
  const inRange = sql`workspace_id = ${workspaceId} AND currency = ${currency} AND datetime(created_at) >= datetime(${start}) AND datetime(created_at) < datetime(${end})`;
  const entries = (table: SQL) => db.all<{ created_at: string; cents: number }>(sql`SELECT created_at, SUM(amount_cents) AS cents FROM ${table} AND ${inRange} GROUP BY created_at`);
  const open = sql`i.workspace_id = ${workspaceId} AND i.status IN ('issued', 'partially_paid')`;
  const chosen = daysBetween(from, today, timezone);
  const [payments, costs, unpaid, other, invoiced, categories] = await Promise.all([
    entries(sql`payments WHERE status = 'succeeded'`),
    entries(sql`job_costs WHERE amount_cents > 0`),
    db.all<InvoiceRow>(sql`${invoiceRows(today)} WHERE ${open} AND i.currency = ${currency} ORDER BY i.due_date IS NULL, i.due_date, i.rowid`),
    db.get<{ found: number }>(sql`SELECT EXISTS (SELECT 1 FROM payments WHERE workspace_id = ${workspaceId} AND currency <> ${currency}) OR EXISTS (SELECT 1 FROM job_costs WHERE workspace_id = ${workspaceId} AND currency <> ${currency}) OR EXISTS (SELECT 1 FROM invoices i WHERE ${open} AND i.currency <> ${currency}) AS found`),
    db.get<{ cents: number }>(sql`SELECT COALESCE(SUM(i.total_cents), 0) AS cents FROM invoices i WHERE i.workspace_id = ${workspaceId} AND i.status NOT IN ('draft', 'void') AND i.currency = ${currency} AND ${ISSUED_ON} BETWEEN ${from} AND ${today}`),
    db.all<{ category: CostCategory; cents: number }>(sql`SELECT ${byCategory} AS category, SUM(k.amount_cents) AS cents FROM job_costs k WHERE k.workspace_id = ${workspaceId} AND k.currency = ${currency} AND k.amount_cents > 0 AND datetime(k.created_at) >= datetime(${chosen.start}) AND datetime(k.created_at) < datetime(${chosen.end}) GROUP BY 1 ORDER BY 2 DESC`),
  ]);
  const byDay = (rows: typeof payments) => {
    const sums = new Map<string, number>();
    for (const r of rows) { const d = localDate(parseTime(r.created_at), timezone); sums.set(d, (sums.get(d) ?? 0) + r.cents); }
    return sums;
  };
  const [paid, spent] = [byDay(payments), byDay(costs)];
  const trend: NonNullable<Overview['money']>['trend'] = [];
  for (let d = trendFrom; d <= today; d = addDays(d, 1)) trend.push({ date: d, revenue: paid.get(d) ?? 0, expenses: spent.get(d) ?? 0 });
  const owed = (rows: InvoiceRow[]) => ({ count: rows.length, cents: rows.reduce((sum, i) => sum + Math.max(i.total_cents - i.paid_cents, 0), 0) });
  const total = (key: 'revenue' | 'expenses') => trend.reduce((sum, t) => (t.date >= from ? sum + t[key] : sum), 0);
  return {
    currency, revenue: total('revenue'), expenses: total('expenses'), trend, otherCurrencies: !!other.found, invoices: unpaid.slice(0, 5), invoiced: invoiced.cents, byCategory: categories,
    outstanding: owed(unpaid), overdue: owed(unpaid.filter(i => i.state === 'overdue')),
  };
}

/** One person's own work, for anyone in the business: an owner sees only the jobs they are assigned to here, like everybody else. */
overview.get('/my-day', async c => {
  const db = drizzle(c.env.DB);
  const member = c.var.member;
  const { timezone } = await db.get<{ timezone: string }>(sql`SELECT timezone FROM workspaces WHERE id = ${member.workspaceId}`);
  const today = localToday(timezone);
  const { start, end } = daysBetween(today, today, timezone);
  const count = (table: string, only = '') => sql.raw(`(SELECT COUNT(*) FROM ${table} x WHERE x.workspace_id = j.workspace_id AND x.job_id = j.id ${only})`);
  const extra = sql`, j.description, cu.phone AS customer_phone, ${count('job_notes')} AS notes, ${count('job_costs', "AND x.category = 'material'")} AS materials,
    (SELECT COUNT(*) FROM job_files x JOIN files f ON f.id = x.file_id WHERE x.workspace_id = j.workspace_id AND x.job_id = j.id AND x.category IS NOT NULL AND f.status = 'ready' AND f.visibility = 'assigned_team') AS photos`;
  const own = { ...member, role: 'employee' as const };
  const live = sql`j.archived_at IS NULL`;
  const [open, upcoming, done] = await Promise.all([
    // Unfinished work from earlier days stays on the list until someone closes it.
    jobRows(db, own, sql`${live} AND (${STATUS} IN ('in_progress', 'on_hold') OR (${STATUS} = 'scheduled' AND j.scheduled_start < ${end}))`, sql`ORDER BY j.scheduled_start IS NULL, j.scheduled_start LIMIT 50`, extra),
    jobRows(db, own, sql`${live} AND ${STATUS} = 'scheduled' AND j.scheduled_start >= ${end}`, sql`ORDER BY j.scheduled_start LIMIT 10`, extra),
    jobRows(db, own, sql`${live} AND ${STATUS} = 'completed' AND j.completed_at >= ${start} AND j.completed_at < ${end}`, sql`ORDER BY j.completed_at DESC LIMIT 20`),
  ]);
  return c.json<WorkDay>({ today, open: open as WorkDayJob[], upcoming: upcoming as WorkDayJob[], done });
});

overview.get('/search', async c => {
  const q = (c.req.query('q') ?? '').trim().slice(0, 100);
  if (q.length < 2) return c.json<SearchResults>({ jobs: [], customers: [] });
  const db = drizzle(c.env.DB);
  const { workspaceId, role } = c.var.member;
  const [jobs, customers] = await Promise.all([
    db.all<SearchResults['jobs'][number]>(sql`SELECT j.id, j.number, j.title, cu.name AS customer_name, ${STATUS} AS status FROM jobs j JOIN customers cu ON cu.workspace_id = j.workspace_id AND cu.id = j.customer_id
      WHERE ${visibleJobs(c.var.member)} AND j.archived_at IS NULL AND ${contains(['j.title', 'cu.name', 'j.category', "printf('job-%04d', j.number)"], q)} ORDER BY ${OPEN} DESC, j.number DESC LIMIT 6`),
    canManage(role) ? db.all<SearchResults['customers'][number]>(sql`SELECT id, name, company_name FROM customers WHERE workspace_id = ${workspaceId} AND archived_at IS NULL AND ${contains(['name', 'company_name', 'email', 'phone'], q)} ORDER BY name COLLATE NOCASE LIMIT 6`) : [],
  ]);
  return c.json<SearchResults>({ jobs, customers });
});
export default overview;
