import { Hono, type Context } from 'hono';
import { drizzle } from 'drizzle-orm/d1';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { JobReport, ReportText } from '@tradegrid/shared';
import type { Env } from './env';
import { batch } from './batch';
import { audit, fail, readBody } from './member';
import { visibleJobs } from './queries';

const text = z.string().trim().max(6000, 'Keep each section under 6,000 characters');
const reportSchema = z.object({
  text: z.object({ summary: text.min(1, 'Write a project summary'), completed: text, outstanding: text, issues: text, materials: text, nextSteps: text }),
  photoIds: z.array(z.string().max(200)).max(60, 'A report holds up to 60 photos'),
  checked: z.literal(true, { message: 'Confirm that you have read and checked the report' }),
});
const findJob = async (c: Context<Env>) => (await drizzle(c.env.DB).get<{ id: string } | undefined>(sql`SELECT j.id FROM jobs j WHERE ${visibleJobs(c.var.member)} AND j.id = ${c.req.param('jobId')}`) ?? fail(404, 'Job not found')).id;
const photosOf = async (c: Context<Env>, jobId: string) => new Set((await drizzle(c.env.DB).all<{ id: string }>(sql`SELECT p.id FROM job_files p JOIN files f ON f.id = p.file_id WHERE p.workspace_id = ${c.var.member.workspaceId} AND p.job_id = ${jobId} AND f.status = 'ready'`)).map(p => p.id));

/** Walkthrough reports a person has approved. Mounted under one job. */
const reports = new Hono<Env>();
reports.get('/', async c => {
  const jobId = await findJob(c);
  const [rows, existing] = await Promise.all([
    drizzle(c.env.DB).all<{ id: string; approved_by: string; created_at: string; content_json: string }>(sql`SELECT r.id, u.display_name AS approved_by, r.created_at, r.content_json FROM job_reports r JOIN users u ON u.id = r.approved_by WHERE r.workspace_id = ${c.var.member.workspaceId} AND r.job_id = ${jobId} ORDER BY r.rowid DESC LIMIT 50`),
    photosOf(c, jobId),
  ]);
  return c.json(rows.map(({ content_json, ...r }): JobReport => {
    const content = JSON.parse(content_json) as { text: ReportText; photoIds: string[] };
    // Only this job's own finished photos are shown. One still waiting on a phone joins the report when it arrives.
    const photoIds = content.photoIds.filter(id => existing.has(id));
    return { ...r, text: content.text, photoIds, missingPhotos: content.photoIds.length - photoIds.length };
  }));
});
reports.post('/', async c => {
  const { text: sections, photoIds } = await readBody(c, reportSchema);
  const jobId = await findJob(c);
  const id = crypto.randomUUID();
  await batch(c.env.DB, [
    sql`INSERT INTO job_reports(id, workspace_id, job_id, approved_by, content_json) VALUES (${id}, ${c.var.member.workspaceId}, ${jobId}, ${c.var.user.id}, ${JSON.stringify({ text: sections, photoIds })})`,
    audit(c, 'report.approved', 'job', jobId),
  ]);
  return c.json({ id }, 201);
});
export default reports;
