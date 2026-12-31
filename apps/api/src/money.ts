import { Hono } from 'hono';
import { drizzle } from 'drizzle-orm/d1';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { COST_CATEGORIES, type Expense, type InvoiceRow, type Page } from '@tradegrid/shared';
import type { Env } from './env';
import { batch } from './batch';
import { audit, fail, isSample, pageOf, readBody, requireOwner } from './member';

export const centsSchema = z.number({ invalid_type_error: 'Enter an amount' }).int('Enter an amount with at most two decimals').min(0).max(1_000_000_000, 'That amount is too large');
export const EXPENSES = sql`SELECT k.id, k.job_id, j.title AS job_title, k.category, k.description, k.amount_cents, k.currency, k.created_at, ${isSample('k.id')} AS sample FROM job_costs k JOIN jobs j ON j.workspace_id = k.workspace_id AND j.id = k.job_id`;
const PAID = sql.raw(`(SELECT COALESCE(SUM(p.amount_cents), 0) FROM payments p WHERE p.workspace_id = i.workspace_id AND p.invoice_id = i.id AND p.status = 'succeeded' AND p.currency = i.currency)`);
export const INVOICES = sql`SELECT i.id, i.number, i.status, i.currency, i.total_cents, ${PAID} AS paid_cents, cu.name AS customer_name, i.job_id, j.title AS job_title, i.created_at, ${isSample('i.id')} AS sample
  FROM invoices i JOIN customers cu ON cu.workspace_id = i.workspace_id AND cu.id = i.customer_id JOIN jobs j ON j.workspace_id = i.workspace_id AND j.id = i.job_id`;

const money = new Hono<Env>();

money.get('/invoices', requireOwner, async c => {
  const db = drizzle(c.env.DB);
  const { page, pageSize, limit } = pageOf(c, 25);
  const [items, count] = await Promise.all([
    db.all<InvoiceRow>(sql`${INVOICES} WHERE i.workspace_id = ${c.var.member.workspaceId} ORDER BY datetime(i.created_at) DESC, i.rowid DESC ${limit}`),
    db.get<{ n: number }>(sql`SELECT COUNT(*) AS n FROM invoices WHERE workspace_id = ${c.var.member.workspaceId}`),
  ]);
  return c.json<Page<InvoiceRow>>({ items, total: count.n, page, pageSize });
});

money.get('/expenses', requireOwner, async c => {
  const db = drizzle(c.env.DB);
  const { page, pageSize, limit } = pageOf(c, 25);
  const [items, count] = await Promise.all([
    db.all<Expense>(sql`${EXPENSES} WHERE k.workspace_id = ${c.var.member.workspaceId} ORDER BY datetime(k.created_at) DESC, k.rowid DESC ${limit}`),
    db.get<{ n: number }>(sql`SELECT COUNT(*) AS n FROM job_costs WHERE workspace_id = ${c.var.member.workspaceId}`),
  ]);
  return c.json<Page<Expense>>({ items, total: count.n, page, pageSize });
});
money.post('/expenses', requireOwner, async c => {
  const input = await readBody(c, z.object({
    jobId: z.string().min(1, 'Choose a job').max(200),
    category: z.enum(COST_CATEGORIES).refine(x => x !== 'material', 'Add materials on the job, where they have a quantity'),
    description: z.string().trim().max(200), amountCents: centsSchema.refine(n => n > 0, 'Enter an amount above zero'),
  }));
  const { workspaceId } = c.var.member;
  if (!await drizzle(c.env.DB).get(sql`SELECT 1 FROM jobs WHERE workspace_id = ${workspaceId} AND id = ${input.jobId}`)) fail(400, 'Choose a job', 'jobId');
  const id = crypto.randomUUID();
  await batch(c.env.DB, [
    sql`INSERT INTO job_costs(id, workspace_id, job_id, category, amount_cents, currency, description) SELECT ${id}, id, ${input.jobId}, ${input.category}, ${input.amountCents}, currency, ${input.description || null} FROM workspaces WHERE id = ${workspaceId}`,
    audit(c, 'expense.added', 'job', input.jobId),
  ]);
  return c.json({ id }, 201);
});
money.delete('/expenses/:expenseId', requireOwner, async c => {
  const { workspaceId } = c.var.member;
  const expense = await drizzle(c.env.DB).get<{ id: string; job_id: string } | undefined>(sql`SELECT id, job_id FROM job_costs WHERE workspace_id = ${workspaceId} AND id = ${c.req.param('expenseId')}`) ?? fail(404, 'Expense not found');
  await batch(c.env.DB, [sql`DELETE FROM job_costs WHERE workspace_id = ${workspaceId} AND id = ${expense.id}`, audit(c, 'expense.removed', 'job', expense.job_id)]);
  return c.json({ id: expense.id });
});
export default money;
