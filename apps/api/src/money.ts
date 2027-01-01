import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { drizzle } from 'drizzle-orm/d1';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { COST_CATEGORIES, csvCell, localDate, MAX_CENTS, parseTime, PHOTO_MAX_BYTES, toInstant, type CostCategory, type Expense, type ExpenseTotal, type Page, type ReceiptReading, type ReceiptSetup } from '@tradegrid/shared';
import type { Env } from './env';
import { batch } from './batch';
import { audit, contains, daySchema, fail, isSample, pageOf, readBody, requireOwner } from './member';
import { daysBetween, localToday } from './queries';
import { PAPERS } from './receipts';
import { providersOf, schemas, useProvider } from './providers';
import { cleanJpeg, photoStore } from './storage';

export const centsSchema = z.number({ invalid_type_error: 'Enter an amount' }).int('Enter an amount with at most two decimals').min(0).max(MAX_CENTS, 'That amount is too large');
/** The category people see. The newer ones are kept beside job_costs.category, whose allowed values are fixed. */
const CATEGORY = sql.raw(`COALESCE(k.kind, CASE k.category WHEN 'mileage' THEN 'travel' ELSE k.category END)`);
const categoryColumns = (c: CostCategory) => (c === 'equipment' || c === 'subcontractor' ? { category: 'other', kind: c } : c === 'fuel' || c === 'travel' ? { category: 'mileage', kind: c } : { category: c, kind: null });
export const EXPENSES = sql`SELECT k.id, k.job_id, j.title AS job_title, ${CATEGORY} AS category, k.description, k.supplier, k.amount_cents, k.tax_cents, k.sell_cents, k.quantity_milli / 1000.0 AS quantity, k.currency, k.created_at,
  k.receipt_file_id IS NOT NULL AS receipt, k.category = 'material' AND k.unit_cents IS NULL AS unpriced, ${isSample('k.id')} AS sample FROM job_costs k JOIN jobs j ON j.workspace_id = k.workspace_id AND j.id = k.job_id`;
export const byCategory = CATEGORY;

export const businessOf = (c: Context<Env>) => drizzle(c.env.DB).get<{ timezone: string; currency: string }>(sql`SELECT timezone, currency FROM workspaces WHERE id = ${c.var.member.workspaceId}`);
/** Money is dated by the day it moved: today keeps the real time, an earlier day gets noon there. */
export function moneyDay(date: string, timezone: string, field: string) {
  const today = localToday(timezone);
  if (date > today) fail(400, 'This date is in the future', field);
  return date === today ? new Date().toISOString() : toInstant(date, '12:00', timezone);
}
export const EXPORT_LIMIT = 5000;
export const csv = (c: Context<Env>, name: string, today: string, rows: (string | number | null)[][]) =>
  // The mark in front tells Excel that accents are UTF-8.
  c.body(`\ufeff${rows.map(r => r.map(csvCell).join(',')).join('\r\n')}\r\n`, 200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}-${today}.csv"`, 'X-Content-Type-Options': 'nosniff' });
export const dollars = (cents: number) => (cents / 100).toFixed(2);

const money = new Hono<Env>();

async function expenseFilter(c: Context<Env>): Promise<SQL> {
  const query = (name: string) => (c.req.query(name) ?? '').trim().slice(0, 200);
  const [q, category, job, from, to] = [query('q'), query('category'), query('job'), query('from'), query('to')];
  for (const [field, date] of [['from', from], ['to', to]] as const) if (date && !daySchema.safeParse(date).success) fail(400, 'Choose a valid date', field);
  const { timezone } = await businessOf(c);
  return sql.join([
    sql`k.workspace_id = ${c.var.member.workspaceId}`,
    ...(q ? [contains(['k.description', 'k.supplier', 'j.title', "printf('job-%04d', j.number)"], q)] : []),
    ...(category ? [sql`${CATEGORY} = ${category}`] : []), ...(job ? [sql`k.job_id = ${job}`] : []),
    ...(from ? [sql`datetime(k.created_at) >= datetime(${daysBetween(from, from, timezone).start})`] : []),
    ...(to ? [sql`datetime(k.created_at) < datetime(${daysBetween(to, to, timezone).end})`] : []),
  ], sql` AND `);
}
const NEWEST = sql`ORDER BY datetime(k.created_at) DESC, k.rowid DESC`;
money.get('/expenses', requireOwner, async c => {
  const db = drizzle(c.env.DB);
  const where = await expenseFilter(c);
  const { page, pageSize, limit } = pageOf(c, 25);
  const [items, sums] = await Promise.all([
    db.all<Expense>(sql`${EXPENSES} WHERE ${where} ${NEWEST} ${limit}`),
    db.all<ExpenseTotal & { n: number }>(sql`SELECT k.currency, SUM(k.amount_cents) AS cents, SUM(k.tax_cents) AS tax_cents, COUNT(*) AS n FROM job_costs k JOIN jobs j ON j.workspace_id = k.workspace_id AND j.id = k.job_id WHERE ${where} GROUP BY k.currency ORDER BY k.currency`),
  ]);
  return c.json<Page<Expense> & { totals: ExpenseTotal[] }>({ items, total: sums.reduce((n, s) => n + s.n, 0), page, pageSize, totals: sums.map(({ n: _, ...total }) => total) });
});
money.get('/exports/expenses', requireOwner, async c => {
  const { timezone } = await businessOf(c);
  const rows = await drizzle(c.env.DB).all<Expense>(sql`${EXPENSES} WHERE ${await expenseFilter(c)} ${NEWEST} LIMIT ${EXPORT_LIMIT + 1}`);
  if (rows.length > EXPORT_LIMIT) fail(422, `That is more than ${EXPORT_LIMIT} expenses. Choose a shorter period.`);
  return csv(c, 'expenses', localToday(timezone), [['Date', 'Category', 'Supplier', 'Description', 'Job', 'Amount', 'Tax included', 'Currency', 'Sample'],
    ...rows.map(k => [localDate(parseTime(k.created_at), timezone), k.category, k.supplier, k.description, k.job_title, k.unpriced ? '' : dollars(k.amount_cents), dollars(k.tax_cents), k.currency, k.sample ? 'yes' : ''])]);
});

const expenseSchema = z.object({
  jobId: z.string().min(1, 'Choose a job').max(200), category: z.enum(COST_CATEGORIES, { message: 'Choose a category' }),
  description: z.string().trim().max(200), supplier: z.string().trim().max(120).default(''), date: daySchema.optional(),
  amountCents: centsSchema.refine(n => n > 0, 'Enter an amount above zero'), taxCents: centsSchema.default(0), chargeCents: centsSchema.nullable().default(null),
});
async function checked(c: Context<Env>, input: z.output<typeof expenseSchema>) {
  if (input.taxCents > input.amountCents) fail(400, 'The tax is part of the amount, so it cannot be more', 'taxCents');
  if (!await drizzle(c.env.DB).get(sql`SELECT 1 FROM jobs WHERE workspace_id = ${c.var.member.workspaceId} AND id = ${input.jobId}`)) fail(400, 'Choose a job', 'jobId');
  const { timezone, currency } = await businessOf(c);
  return { timezone, currency, at: moneyDay(input.date ?? localToday(timezone), timezone, 'date') };
}
/** Two rows that look like one purchase: the same amount for materials on one job, or from one supplier on one day. */
const twin = (c: Context<Env>, input: z.output<typeof expenseSchema>, currency: string, at: string, timezone: string) => {
  const day = localDate(parseTime(at), timezone);
  const { start, end } = daysBetween(day, day, timezone);
  return drizzle(c.env.DB).get<{ description: string | null } | undefined>(sql`SELECT description FROM job_costs WHERE workspace_id = ${c.var.member.workspaceId} AND amount_cents = ${input.amountCents} AND currency = ${currency}
    AND ((${input.category} = 'material' AND category = 'material' AND job_id = ${input.jobId}) OR (${input.supplier} <> '' AND lower(supplier) = lower(${input.supplier}) AND datetime(created_at) >= datetime(${start}) AND datetime(created_at) < datetime(${end})))`);
};
/** A bought material is one row that both the job and this list show, so it is never counted twice. */
money.post('/expenses', requireOwner, async c => {
  const input = await readBody(c, expenseSchema.extend({ materialId: z.string().max(200).nullable().default(null), confirmed: z.boolean().default(false), paperId: z.string().max(40).nullable().default(null) }));
  const { workspaceId } = c.var.member;
  const { timezone, currency, at } = await checked(c, input);
  if (input.materialId && input.category !== 'material') fail(400, 'Only a material can be matched to the job’s material list', 'category');
  if (input.paperId && !providersOf(c.env).receipts) fail(404, 'Not found');
  if (!input.confirmed) {
    const same = await twin(c, input, currency, at, timezone);
    if (same) return c.json({ error: `This looks like a purchase that is already recorded${same.description ? ` (${same.description})` : ''}. Adding it again would count it twice.`, field: 'duplicate' }, 409);
  }
  if (input.materialId) {
    const found = await drizzle(c.env.DB).get<{ id: string; quantity_milli: number | null } | undefined>(sql`SELECT id, quantity_milli FROM job_costs WHERE workspace_id = ${workspaceId} AND job_id = ${input.jobId} AND id = ${input.materialId} AND category = 'material' AND unit_cents IS NULL`) ?? fail(400, 'Choose a material without a price', 'materialId');
    await batch(c.env.DB, [
      // The price was still empty a moment ago. If someone filled it meanwhile, nothing matches and their price stays.
      sql`UPDATE job_costs SET unit_cents = ${perUnit(input.amountCents, found.quantity_milli)}, amount_cents = ${input.amountCents}, tax_cents = ${input.taxCents}, supplier = ${input.supplier || null}, currency = ${currency}, created_at = ${at} WHERE workspace_id = ${workspaceId} AND id = ${found.id} AND unit_cents IS NULL`,
      audit(c, 'expense.updated', 'job', input.jobId),
    ]);
    return c.json({ id: found.id }, 201);
  }
  // A fictional receipt gives a sample expense, so it is labelled and leaves together with the other sample records.
  const id = input.paperId ? `sample-${workspaceId}-scan-${crypto.randomUUID()}` : crypto.randomUUID();
  const { category, kind } = categoryColumns(input.category);
  const material = category === 'material';
  await batch(c.env.DB, [
    sql`INSERT INTO job_costs(id, workspace_id, job_id, category, kind, amount_cents, tax_cents, sell_cents, currency, description, supplier, quantity_milli, unit_cents, created_at)
      VALUES (${id}, ${workspaceId}, ${input.jobId}, ${category}, ${kind}, ${input.amountCents}, ${input.taxCents}, ${input.chargeCents}, ${currency}, ${input.description || (material ? 'Materials' : null)}, ${input.supplier || null}, ${material ? 1000 : null}, ${material ? input.amountCents : null}, ${at})`,
    audit(c, 'expense.added', 'job', input.jobId),
  ]);
  return c.json({ id }, 201);
});
const perUnit = (cents: number, milli: number | null) => Math.round(cents * 1000 / (milli ?? 1000));

const findExpense = async (c: Context<Env>) => await drizzle(c.env.DB).get<{ id: string; job_id: string; category: string; quantity_milli: number | null; sell_cents: number | null; created_at: string; receipt_file_id: string | null; sample: number } | undefined>(sql`SELECT id, job_id, category, quantity_milli, sell_cents, created_at, receipt_file_id, ${isSample('id')} AS sample FROM job_costs WHERE workspace_id = ${c.var.member.workspaceId} AND id = ${c.req.param('expenseId')}`) ?? fail(404, 'Expense not found');
/** The currency stays the one it was paid in. A material keeps its quantity, and its customer price is set on the job. */
money.put('/expenses/:expenseId', requireOwner, async c => {
  const input = await readBody(c, expenseSchema);
  const expense = await findExpense(c);
  const { timezone, at } = await checked(c, input);
  const { category, kind } = categoryColumns(input.category);
  const [was, is] = [expense.category === 'material', category === 'material'];
  const milli = is ? (was ? expense.quantity_milli ?? 1000 : 1000) : null;
  const sameDay = !input.date || localDate(parseTime(expense.created_at), timezone) === input.date;
  await batch(c.env.DB, [
    sql`UPDATE job_costs SET job_id = ${input.jobId}, category = ${category}, kind = ${kind}, amount_cents = ${input.amountCents}, tax_cents = ${input.taxCents}, sell_cents = ${was && is ? expense.sell_cents : input.chargeCents},
      description = ${input.description || (is ? 'Materials' : null)}, supplier = ${input.supplier || null}, quantity_milli = ${milli}, unit_cents = ${is ? perUnit(input.amountCents, milli) : null}, created_at = ${sameDay ? expense.created_at : at}
      WHERE workspace_id = ${c.var.member.workspaceId} AND id = ${expense.id}`,
    audit(c, 'expense.updated', 'job', input.jobId),
  ]);
  return c.json({ id: expense.id });
});

/** Deletes a cost and its receipt. The records go first: a file that could not be erased is then out of everyone's reach. */
export async function removeCost(c: Context<Env>, costId: string, jobId: string, action: string) {
  const { workspaceId } = c.var.member;
  const file = await drizzle(c.env.DB).get<{ id: string; object_key: string } | undefined>(sql`SELECT f.id, f.object_key FROM job_costs k JOIN files f ON f.id = k.receipt_file_id WHERE k.workspace_id = ${workspaceId} AND k.id = ${costId}`);
  await batch(c.env.DB, [
    sql`DELETE FROM job_costs WHERE workspace_id = ${workspaceId} AND id = ${costId}`,
    ...(file ? [sql`UPDATE files SET status = 'deleted' WHERE workspace_id = ${workspaceId} AND id = ${file.id}`] : []),
    audit(c, action, 'job', jobId),
  ]);
  if (file) await photoStore(c.env)?.remove([file.object_key]).catch(() => console.error('Receipt storage failed: remove'));
}
money.delete('/expenses/:expenseId', requireOwner, async c => {
  const expense = await findExpense(c);
  await removeCost(c, expense.id, expense.job_id, 'expense.removed');
  return c.json({ id: expense.id });
});

/** Receipt pictures are owner-only files. They never appear among the work photos. */
money.put('/expenses/:expenseId/receipt', requireOwner, bodyLimit({ maxSize: PHOTO_MAX_BYTES, onError: c => c.json({ error: 'This picture is too large. The limit is 10 MB.' }, 413) }), async c => {
  const store = photoStore(c.env);
  if (!store) return c.json({ error: 'Picture storage is not switched on for this site yet.' }, 503);
  const expense = await findExpense(c);
  if (expense.sample) fail(422, 'Sample expenses cannot hold a real receipt');
  const jpeg = cleanJpeg(new Uint8Array(await c.req.arrayBuffer())) ?? fail(400, 'This file is not a JPEG picture');
  const { workspaceId } = c.var.member;
  const db = drizzle(c.env.DB);
  const old = expense.receipt_file_id ? await db.get<{ object_key: string }>(sql`SELECT object_key FROM files WHERE workspace_id = ${workspaceId} AND id = ${expense.receipt_file_id}`) : null;
  const id = crypto.randomUUID();
  const key = `${workspaceId}/receipt-${id}`;
  await batch(c.env.DB, [sql`INSERT INTO files(id, workspace_id, object_key, mime_type, size_bytes, uploaded_by, status, visibility) VALUES (${id}, ${workspaceId}, ${key}, 'image/jpeg', ${jpeg.length}, ${c.var.user.id}, 'pending', 'owner_only')`]);
  try { await store.put(key, jpeg); }
  catch { console.error('Receipt storage failed: put'); return c.json({ error: 'The receipt could not be stored. The expense is saved; try the picture again.' }, 503); }
  await batch(c.env.DB, [
    sql`UPDATE files SET status = 'ready' WHERE id = ${id}`,
    sql`UPDATE job_costs SET receipt_file_id = ${id} WHERE workspace_id = ${workspaceId} AND id = ${expense.id}`,
    ...(expense.receipt_file_id ? [sql`UPDATE files SET status = 'deleted' WHERE workspace_id = ${workspaceId} AND id = ${expense.receipt_file_id}`] : []),
  ]);
  if (old) await store.remove([old.object_key]).catch(() => console.error('Receipt storage failed: remove'));
  return c.json({ id });
});
money.get('/expenses/:expenseId/receipt', requireOwner, async c => {
  const expense = await findExpense(c);
  const file = await drizzle(c.env.DB).get<{ object_key: string } | undefined>(sql`SELECT object_key FROM files WHERE workspace_id = ${c.var.member.workspaceId} AND id = ${expense.receipt_file_id} AND status = 'ready'`);
  const body = file && await photoStore(c.env)?.get(file.object_key);
  return body ? c.body(body, 200, { 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Content-Disposition': 'inline; filename="receipt.jpg"' }) : fail(404, 'This receipt is not available');
});

money.get('/receipts/setup', requireOwner, async c => {
  const reader = providersOf(c.env).receipts;
  const { timezone } = await businessOf(c);
  return c.json<ReceiptSetup>({ reader: reader && { simulated: reader.simulated }, papers: reader?.simulated ? PAPERS(localToday(timezone)) : [], storage: !!photoStore(c.env) });
});
/** Reads, and saves nothing: the owner checks the answer and saves the expense. No credits are used while the reader is simulated. */
money.post('/receipts/read', requireOwner, async c => {
  const { paperId, key } = await readBody(c, z.object({ paperId: z.string().max(40), key: z.string().uuid().optional() }));
  const { timezone } = await businessOf(c);
  const today = localToday(timezone);
  const reader = providersOf(c.env).receipts;
  if (!reader || !PAPERS(today).some(p => p.id === paperId)) fail(404, 'Receipt not found');
  return c.json<ReceiptReading>(await useProvider(c, reader, { featureId: 'receipt', units: 1, key: key ?? crypto.randomUUID() }, schemas.receipt, signal => reader.read({ picture: { paperId }, today }, signal), reading => reading));
});
export default money;
