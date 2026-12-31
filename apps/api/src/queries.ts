import { sql, type SQL } from 'drizzle-orm';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import { addDays, canManage, labourCost, localDate, parseTime, toInstant, type Activity, type JobRow, type TeamMember } from '@tradegrid/shared';
import type { Env } from './env';
import { isSample } from './member';

type Member = Env['Variables']['member'];

/** The status people see. New request and On hold are kept beside jobs.status, whose allowed values are fixed. */
export const STATUS = sql.raw(`COALESCE(j.hold_state, CASE j.status WHEN 'arrived' THEN 'in_progress' ELSE j.status END)`);
export const OPEN = sql`${STATUS} NOT IN ('completed', 'cancelled')`;
export const ADDRESS = sql.raw(`NULLIF(a.address_line || COALESCE(', ' || a.city, '') || COALESCE(', ' || a.region, '') || COALESCE(' ' || a.postal_code, ''), '')`);

/** Use in every query that reads jobs. It limits the rows to one business, and employees to their own jobs. */
export const visibleJobs = ({ id, workspaceId, role }: Member) => sql`j.workspace_id = ${workspaceId}${canManage(role) ? sql`` : sql` AND EXISTS (SELECT 1 FROM job_assignments mine WHERE mine.workspace_id = j.workspace_id AND mine.job_id = j.id AND mine.membership_id = ${id})`}`;

export const jobRows = (db: DrizzleD1Database, member: Member, where: SQL, tail: SQL, extra = sql``) => db.all<JobRow>(sql`
  SELECT j.id, j.number, j.title, ${STATUS} AS status, j.priority, j.category, j.customer_id, cu.name AS customer_name, ${ADDRESS} AS address, a.latitude, a.longitude,
    j.scheduled_start, j.scheduled_end, j.archived_at, ${isSample('j.id')} AS sample,
    (SELECT GROUP_CONCAT(u.display_name, ', ') FROM job_assignments ja JOIN memberships m ON m.id = ja.membership_id JOIN users u ON u.id = m.user_id WHERE ja.workspace_id = j.workspace_id AND ja.job_id = j.id) AS assignees${extra}
  FROM jobs j JOIN customers cu ON cu.workspace_id = j.workspace_id AND cu.id = j.customer_id LEFT JOIN customer_addresses a ON a.workspace_id = j.workspace_id AND a.id = j.address_id
  WHERE ${visibleJobs(member)} AND ${where} ${tail}`);

export const localToday = (timezone: string) => localDate(Date.now(), timezone);
/** The first and last instant of a run of local days. */
export const daysBetween = (from: string, to: string, timezone: string) => ({ start: toInstant(from, '00:00', timezone), end: toInstant(addDays(to, 1), '00:00', timezone) });

export const teamRows = (db: DrizzleD1Database, workspaceId: string, timezone: string) => {
  const today = localToday(timezone);
  const { start, end } = daysBetween(today, today, timezone);
  return db.all<TeamMember>(sql`
    SELECT m.id, m.user_id, u.display_name AS name, m.role, COUNT(j.id) AS open_jobs,
      COALESCE(SUM(${STATUS} = 'in_progress' OR (j.scheduled_start >= ${start} AND j.scheduled_start < ${end})), 0) AS today_jobs
    FROM memberships m JOIN users u ON u.id = m.user_id
    LEFT JOIN job_assignments ja ON ja.workspace_id = m.workspace_id AND ja.membership_id = m.id
    LEFT JOIN jobs j ON j.workspace_id = ja.workspace_id AND j.id = ja.job_id AND j.archived_at IS NULL AND ${OPEN}
    WHERE m.workspace_id = ${workspaceId} AND m.status = 'active' GROUP BY m.id ORDER BY m.role = 'owner' DESC, u.display_name`);
};

/** The + keeps SQLite off the by-time index when one job is wanted, where it would walk the whole history looking for that job. */
const newest = (jobId?: string) => sql.raw(`ORDER BY ${jobId ? '+' : ''}datetime(created_at) DESC, rowid DESC`);
/** What happened, newest first. Money entries are left out for everyone but the owner. Each half is cut to `limit` before joining, or every view would read the whole history. */
export const activityRows = (db: DrizzleD1Database, member: Member, limit: number, jobId?: string) => db.all<Activity>(sql`
  SELECT e.at, u.display_name AS actor, e.action, e.status, e.note, e.entity, e.entity_id, COALESCE(j.title, cu.name) AS label FROM (
    SELECT * FROM (SELECT created_at AS at, rowid AS seq, actor_user_id, 'job.status' AS action, status, note, 'job' AS entity, job_id AS entity_id FROM job_status_events
      WHERE workspace_id = ${member.workspaceId}${jobId ? sql` AND job_id = ${jobId}` : sql``} ${newest(jobId)} LIMIT ${limit})
    UNION ALL SELECT * FROM (SELECT created_at, rowid, actor_user_id, action, NULL, NULL, entity_type, entity_id FROM audit_logs
      WHERE workspace_id = ${member.workspaceId}${jobId ? sql` AND entity_type = 'job' AND entity_id = ${jobId}` : sql``}${member.role === 'owner' ? sql`` : sql` AND substr(action, 1, instr(action, '.')) NOT IN ('expense.', 'wage.', 'invoice.', 'payment.', 'billing.')`} ${newest(jobId)} LIMIT ${limit})
  ) e LEFT JOIN users u ON u.id = e.actor_user_id
    LEFT JOIN jobs j ON e.entity = 'job' AND j.workspace_id = ${member.workspaceId} AND j.id = e.entity_id
    LEFT JOIN customers cu ON e.entity = 'customer' AND cu.workspace_id = ${member.workspaceId} AND cu.id = e.entity_id
  ORDER BY datetime(e.at) DESC, e.seq DESC LIMIT ${limit}`);

/** Uses the rates that applied on the day of the work. */
export async function labourOf(db: DrizzleD1Database, workspaceId: string, jobId: string) {
  const job = await db.get<{ minutes: number; at: string | null; timezone: string }>(sql`SELECT j.total_labor_minutes AS minutes, COALESCE(j.completed_at, j.scheduled_start) AS at, w.timezone FROM jobs j JOIN workspaces w ON w.id = j.workspace_id WHERE j.workspace_id = ${workspaceId} AND j.id = ${jobId}`);
  const day = localDate(job.at ? parseTime(job.at) : Date.now(), job.timezone);
  return labourCost(job.minutes, await db.all<{ hourly_cents: number | null; currency: string | null }>(sql`SELECT p.hourly_cents, p.currency FROM job_assignments ja
    LEFT JOIN private_wages p ON p.workspace_id = ja.workspace_id AND p.membership_id = ja.membership_id
      AND p.effective_from = (SELECT MAX(x.effective_from) FROM private_wages x WHERE x.workspace_id = ja.workspace_id AND x.membership_id = ja.membership_id AND x.effective_from <= ${day})
    WHERE ja.workspace_id = ${workspaceId} AND ja.job_id = ${jobId}`));
}
