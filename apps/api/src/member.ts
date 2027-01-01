import { createMiddleware } from 'hono/factory';
import { HTTPException } from 'hono/http-exception';
import { drizzle } from 'drizzle-orm/d1';
import { sql } from 'drizzle-orm';
import type { Context } from 'hono';
import { z } from 'zod';
import { canManage, type Role } from '@tradegrid/shared';
import type { Env } from './env';

/** Every workspace query is scoped by the id proven here. Non-members get 404 so ids cannot be probed. */
export const requireMember = createMiddleware<Env>(async (c, next) => {
  const workspaceId = c.req.param('workspaceId') ?? '';
  const member = await drizzle(c.env.DB).get<{ id: string; role: Role } | undefined>(sql`
    SELECT m.id, m.role FROM memberships m JOIN workspaces w ON w.id = m.workspace_id
    WHERE m.workspace_id = ${workspaceId} AND m.user_id = ${c.var.user.id} AND m.status = 'active' AND w.archived_at IS NULL`);
  if (!member) return c.json({ error: 'Not found' }, 404);
  c.set('member', { id: member.id, workspaceId, role: member.role });
  c.header('Cache-Control', 'no-store');
  await next();
});
/** Founder decision: revenue, wages, costs and profit are strictly owner-only. Any route returning them must use this. */
export const requireOwner = createMiddleware<Env>(async (c, next) => (c.var.member.role === 'owner' ? next() : c.json({ error: 'Owner access required' }, 403)));
/** Owners and managers run the office: all jobs and the customer list. Employees see only jobs they are assigned to. */
export const requireManager = createMiddleware<Env>(async (c, next) => (canManage(c.var.member.role) ? next() : c.json({ error: 'Manager access required' }, 403)));

/** Stops the request with the same error shape as every other route. */
export function fail(status: 400 | 403 | 404 | 409 | 410 | 422 | 429 | 502 | 503, error: string, field?: string): never {
  throw new HTTPException(status, { res: Response.json({ error, field }, { status, headers: { 'Cache-Control': 'no-store' } }) });
}
export async function readBody<T extends z.ZodTypeAny>(c: Context<Env>, schema: T): Promise<z.output<T>> {
  const parsed = schema.safeParse(await c.req.json().catch(() => null));
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0]!;
  return fail(400, issue.message, issue.path.join('.'));
}
export const pageOf = (c: Context<Env>, size: number) => {
  const page = Math.min(Math.max(Math.trunc(Number(c.req.query('page'))) || 1, 1), 10_000);
  return { page, pageSize: size, limit: sql`LIMIT ${size} OFFSET ${(page - 1) * size}` };
};
export const daySchema = z.string().regex(/^20\d\d-\d\d-\d\d$/, 'Choose a valid date').refine(d => !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d), 'Choose a valid date');
export const validTimezone = (tz: string) => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; } };
/** A plain "contains" search. Unlike LIKE, typing % or _ finds those characters. */
export const contains = (columns: string[], text: string) => sql`(${sql.join(columns.map(column => sql`instr(lower(COALESCE(${sql.raw(column)}, '')), ${text.toLowerCase()}) > 0`), sql` OR `)})`;
export const isSample = (column: string) => sql.raw(`(substr(${column}, 1, 7) = 'sample-')`);
export const audit = (c: Context<Env>, action: string, entity: 'job' | 'customer' | 'workspace', entityId: string) =>
  sql`INSERT INTO audit_logs(id, workspace_id, actor_user_id, action, entity_type, entity_id) VALUES (${crypto.randomUUID()}, ${c.var.member.workspaceId}, ${c.var.user.id}, ${action}, ${entity}, ${entityId})`;
