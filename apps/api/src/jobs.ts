import { Hono, type Context } from 'hono';
import { drizzle } from 'drizzle-orm/d1';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { canManage, FIELD_STATUSES, JOB_PRIORITIES, JOB_STATUSES, lineCents, MAX_CENTS, toInstant, type Expense, type JobDetail, type JobRow, type JobStatus, type Page } from '@tradegrid/shared';
import type { Env } from './env';
import { batch } from './batch';
import { audit, contains, daySchema, fail, pageOf, readBody, requireManager } from './member';
import { activityRows, daysBetween, jobRows, labourOf, STATUS, visibleJobs } from './queries';
import { addressSchema, customerSchema, newCustomer, useAddress } from './customers';
import { centsSchema, EXPENSES, removeCost } from './money';

const hours = z.number().min(0).max(10_000);
export const jobSchema = z.object({
  title: z.string().trim().min(1, 'Enter a job title').max(120),
  customerId: z.string().max(200).nullable(),
  newCustomer: customerSchema.nullable(),
  addressId: z.string().max(200).nullable(),
  newAddress: addressSchema.nullable(),
  category: z.string().trim().max(60),
  description: z.string().trim().max(4000),
  date: daySchema.nullable(),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Choose a start time').nullable(),
  durationMinutes: z.number().int().min(15, 'A visit lasts at least 15 minutes').max(1440, 'A visit lasts at most 24 hours'),
  priority: z.enum(JOB_PRIORITIES),
  status: z.enum(JOB_STATUSES),
  estimatedHours: hours.nullable(),
  actualHours: hours,
  assignees: z.array(z.string().max(200)).max(20),
});
const materialSchema = z.object({ name: z.string().trim().min(1, 'Enter the material').max(120), quantity: z.number().min(0.001, 'Enter a quantity above zero').max(1_000_000), unitCents: centsSchema.nullable().optional(), sellCents: centsSchema.nullable().optional() });

/** New request and On hold live in hold_state, everything else in status. Always write the two together. */
const statusColumns = (status: JobStatus) => (status === 'new_request' || status === 'on_hold' ? { status: 'scheduled', hold: status } : { status, hold: null });
const statusEvent = (c: Context<Env>, jobId: string, status: JobStatus) =>
  sql`INSERT INTO job_status_events(id, workspace_id, job_id, actor_user_id, status) VALUES (${crypto.randomUUID()}, ${c.var.member.workspaceId}, ${jobId}, ${c.var.user.id}, ${status})`;

type Found = { id: string; title: string; status: JobStatus; customer_id: string; scheduled_start: string | null; version: number; archived_at: string | null };
/** 404 for a job of another business, and for an employee's colleague's job. */
async function findJob(c: Context<Env>): Promise<Found> {
  return await drizzle(c.env.DB).get<Found | undefined>(sql`SELECT j.id, j.title, ${STATUS} AS status, j.customer_id, j.scheduled_start, j.version, j.archived_at FROM jobs j WHERE ${visibleJobs(c.var.member)} AND j.id = ${c.req.param('jobId')}`)
    ?? fail(404, 'Job not found');
}

/** Turns the editor's answers into columns, and proves that every id in them belongs to this business. */
async function resolve(c: Context<Env>, input: z.output<typeof jobSchema>, current?: { id: string; customer_id: string }, newCustomerId?: string) {
  const db = drizzle(c.env.DB);
  const { workspaceId } = c.var.member;
  if (input.date && !input.time) fail(400, 'Choose a start time', 'time');
  if (input.status === 'scheduled' && !input.date) fail(400, 'Choose a date for a scheduled job', 'date');
  const { timezone } = await db.get<{ timezone: string }>(sql`SELECT timezone FROM workspaces WHERE id = ${workspaceId}`);
  const start = input.date && toInstant(input.date, input.time!, timezone);
  const statements: SQL[] = [];
  let customerId = input.customerId;
  let addressId = input.addressId;
  if (input.newCustomer) {
    const created = await newCustomer(c, input.newCustomer, newCustomerId);
    statements.push(...created.statements);
    [customerId, addressId] = [created.id, created.addressId];
  } else {
    const found = customerId && await db.get(sql`SELECT 1 FROM customers WHERE workspace_id = ${workspaceId} AND id = ${customerId} AND (archived_at IS NULL OR id = ${current?.customer_id ?? null})`);
    if (!found) fail(400, 'Choose a customer', 'customerId');
    if (addressId && !await db.get(sql`SELECT 1 FROM customer_addresses WHERE workspace_id = ${workspaceId} AND customer_id = ${customerId} AND id = ${addressId}`)) fail(400, 'Choose one of this customer’s addresses', 'addressId');
  }
  if (input.newAddress) {
    const address = await useAddress(c, customerId!, input.newAddress);
    // A new customer's own address may be the same one, and is not saved yet.
    if (!(input.newCustomer?.address && JSON.stringify(input.newCustomer.address) === JSON.stringify(input.newAddress))) {
      statements.push(...address.statements);
      addressId = address.id;
    }
  }
  const assignees = [...new Set(input.assignees)];
  // Someone who left stays on the finished jobs they did, and must not block a correction to one.
  const people = assignees.length ? await db.all<{ id: string; user_id: string }>(sql`SELECT id, user_id FROM memberships WHERE workspace_id = ${workspaceId} AND (status = 'active' OR id IN (SELECT membership_id FROM job_assignments WHERE workspace_id = ${workspaceId} AND job_id = ${current?.id ?? null})) AND id IN (${sql.join(assignees.map(a => sql`${a}`), sql`, `)})`) : [];
  if (people.length !== assignees.length) fail(400, 'Choose active team members', 'assignees');
  return { statements, customerId: customerId!, addressId, people, start, end: start && new Date(Date.parse(start) + input.durationMinutes * 60_000).toISOString() };
}
const assign = (c: Context<Env>, jobId: string, title: string, people: { id: string; user_id: string }[]) => people.flatMap(p => [
  sql`INSERT INTO job_assignments(id, workspace_id, job_id, membership_id) VALUES (${crypto.randomUUID()}, ${c.var.member.workspaceId}, ${jobId}, ${p.id})`,
  ...(p.user_id === c.var.user.id ? [] : [sql`INSERT INTO notifications(id, workspace_id, user_id, kind, body) VALUES (${crypto.randomUUID()}, ${c.var.member.workspaceId}, ${p.user_id}, 'job_assigned', ${`You were assigned to “${title}”.`})`]),
]);
const minutes = (h: number) => Math.round(h * 60);

const jobs = new Hono<Env>();

const SORTS: Record<string, SQL> = {
  schedule: sql`j.scheduled_start IS NULL, j.scheduled_start, j.number`, newest: sql`j.number DESC`, title: sql`j.title COLLATE NOCASE, j.number`, customer: sql`cu.name COLLATE NOCASE, j.number`,
  priority: sql`CASE j.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END, j.scheduled_start IS NULL, j.scheduled_start`,
};
jobs.get('/', async c => {
  const db = drizzle(c.env.DB);
  const query = (name: string) => (c.req.query(name) ?? '').trim().slice(0, 200);
  const [q, status, from, to, worker] = [query('q'), query('status'), query('from'), query('to'), query('worker')];
  for (const [field, date] of [['from', from], ['to', to]] as const) if (date && !daySchema.safeParse(date).success) fail(400, 'Choose a valid date', field);
  const { timezone } = await db.get<{ timezone: string }>(sql`SELECT timezone FROM workspaces WHERE id = ${c.var.member.workspaceId}`);
  const where = sql.join([
    query('archived') === '1' ? sql`j.archived_at IS NOT NULL` : sql`j.archived_at IS NULL`,
    ...(q ? [sql`(${contains(['j.title', 'cu.name', 'cu.company_name', 'j.category', 'a.address_line', "printf('job-%04d', j.number)"], q)})`] : []),
    ...(status === 'open' ? [sql`${STATUS} NOT IN ('completed', 'cancelled')`] : status ? [sql`${STATUS} = ${status}`] : []),
    ...(from ? [sql`j.scheduled_start >= ${daysBetween(from, from, timezone).start}`] : []),
    ...(to ? [sql`j.scheduled_start < ${daysBetween(to, to, timezone).end}`] : []),
    ...(worker ? [sql`EXISTS (SELECT 1 FROM job_assignments w WHERE w.workspace_id = j.workspace_id AND w.job_id = j.id AND w.membership_id = ${worker})`] : []),
  ], sql` AND `);
  // The calendar asks for one range of days and needs every job in it, not a first page.
  const { page, pageSize, limit } = pageOf(c, from && to ? 200 : 20);
  const [items, count] = await Promise.all([
    jobRows(db, c.var.member, where, sql`ORDER BY ${SORTS[query('sort')] ?? SORTS.schedule!} ${limit}`),
    db.get<{ n: number }>(sql`SELECT COUNT(*) AS n FROM jobs j JOIN customers cu ON cu.workspace_id = j.workspace_id AND cu.id = j.customer_id LEFT JOIN customer_addresses a ON a.workspace_id = j.workspace_id AND a.id = j.address_id WHERE ${visibleJobs(c.var.member)} AND ${where}`),
  ]);
  return c.json<Page<JobRow>>({ items, total: count.n, page, pageSize });
});

/** extra runs in the same all-or-nothing write. sample marks the job and a new customer as sample data. */
export async function createJob(c: Context<Env>, input: z.output<typeof jobSchema>, from?: { requestId: string; sample: boolean; extra: (jobId: string) => SQL[] }) {
  const { workspaceId } = c.var.member;
  const newId = (kind: string) => `${from?.sample ? `sample-${workspaceId}-${kind}-` : ''}${crypto.randomUUID()}`;
  const r = await resolve(c, input, undefined, newId('customer'));
  const id = newId('job');
  const { status, hold } = statusColumns(input.status);
  await batch(c.env.DB, [
    ...r.statements,
    sql`INSERT INTO jobs(id, workspace_id, request_id, number, customer_id, address_id, title, description, category, priority, status, hold_state, scheduled_start, scheduled_end, estimated_labor_minutes, total_labor_minutes, completed_at)
      VALUES (${id}, ${workspaceId}, ${from?.requestId ?? null}, (SELECT COALESCE(MAX(number), 0) + 1 FROM jobs WHERE workspace_id = ${workspaceId}), ${r.customerId}, ${r.addressId}, ${input.title}, ${input.description || null}, ${input.category || null}, ${input.priority},
        ${status}, ${hold}, ${r.start}, ${r.end}, ${input.estimatedHours === null ? null : minutes(input.estimatedHours)}, ${minutes(input.actualHours)}, ${input.status === 'completed' ? new Date().toISOString() : null})`,
    ...assign(c, id, input.title, r.people),
    audit(c, 'job.created', 'job', id),
    statusEvent(c, id, input.status),
    ...(from?.extra(id) ?? []),
  ]);
  return id;
}
jobs.post('/', requireManager, async c => c.json({ id: await createJob(c, await readBody(c, jobSchema)) }, 201));

jobs.get('/:jobId', async c => {
  const db = drizzle(c.env.DB);
  const { id } = await findJob(c);
  const { workspaceId, role } = c.var.member;
  const owner = role === 'owner';
  const extra = sql`, j.description, j.address_id, j.estimated_labor_minutes, j.total_labor_minutes, j.version, j.created_at, COALESCE(j.updated_at, j.created_at) AS updated_at, cu.email AS customer_email, cu.phone AS customer_phone`;
  const [rows, team, notes, materials, costs, activity, labour] = await Promise.all([
    jobRows(db, c.var.member, sql`j.id = ${id}`, sql``, extra),
    db.all<JobDetail['team'][number]>(sql`SELECT m.id, u.display_name AS name, m.role FROM job_assignments ja JOIN memberships m ON m.id = ja.membership_id JOIN users u ON u.id = m.user_id WHERE ja.workspace_id = ${workspaceId} AND ja.job_id = ${id} ORDER BY u.display_name`),
    db.all<JobDetail['notes'][number]>(sql`SELECT n.id, n.body, u.display_name AS author, n.created_at FROM job_notes n JOIN users u ON u.id = n.author_user_id WHERE n.workspace_id = ${workspaceId} AND n.job_id = ${id} ORDER BY n.rowid DESC`),
    db.all<{ id: string; name: string; quantity: number; unit_cents: number | null; amount_cents: number; currency: string; sell_cents: number | null }>(sql`SELECT id, description AS name, COALESCE(quantity_milli, 1000) / 1000.0 AS quantity, unit_cents, amount_cents, currency, sell_cents FROM job_costs WHERE workspace_id = ${workspaceId} AND job_id = ${id} AND category = 'material' ORDER BY rowid`),
    owner ? db.all<Expense>(sql`${EXPENSES} WHERE k.workspace_id = ${workspaceId} AND k.job_id = ${id} ORDER BY k.rowid`) : null,
    activityRows(db, c.var.member, 50, id),
    owner ? labourOf(db, workspaceId, id) : null,
  ]);
  return c.json<JobDetail>({
    job: rows[0] as JobDetail['job'], team, notes, activity, costs, labour,
    materials: materials.map(({ unit_cents, amount_cents, currency, sell_cents, ...m }) => (owner ? { ...m, unit_cents, amount_cents, currency, ...(sell_cents === null ? {} : { sell_cents }) } : m)),
  });
});

jobs.put('/:jobId', requireManager, async c => {
  const input = await readBody(c, jobSchema.extend({ version: z.number().int() }));
  const job = await findJob(c);
  const stale = () => fail(409, 'Someone else changed this job. Reload it, then make your change again.');
  if (job.version !== input.version) stale();
  const r = await resolve(c, input, job);
  const { workspaceId } = c.var.member;
  const { status, hold } = statusColumns(input.status);
  const before = await drizzle(c.env.DB).all<{ membership_id: string }>(sql`SELECT membership_id FROM job_assignments WHERE workspace_id = ${workspaceId} AND job_id = ${job.id}`);
  const keep = new Set(r.people.map(p => p.id));
  const removed = before.filter(b => !keep.has(b.membership_id));
  // Someone may save between the check above and this write. The version then becomes NULL, which the column refuses, and the whole batch is undone.
  await batch(c.env.DB, [
    ...r.statements,
    sql`UPDATE jobs SET customer_id = ${r.customerId}, address_id = ${r.addressId}, title = ${input.title}, description = ${input.description || null}, category = ${input.category || null}, priority = ${input.priority}, status = ${status}, hold_state = ${hold},
      scheduled_start = ${r.start}, scheduled_end = ${r.end}, estimated_labor_minutes = ${input.estimatedHours === null ? null : minutes(input.estimatedHours)}, total_labor_minutes = ${minutes(input.actualHours)},
      completed_at = CASE WHEN ${input.status} = 'completed' THEN COALESCE(completed_at, ${new Date().toISOString()}) END, version = CASE WHEN version = ${input.version} THEN version + 1 END, updated_at = CURRENT_TIMESTAMP WHERE workspace_id = ${workspaceId} AND id = ${job.id}`,
    ...removed.map(b => sql`DELETE FROM job_assignments WHERE workspace_id = ${workspaceId} AND job_id = ${job.id} AND membership_id = ${b.membership_id}`),
    ...assign(c, job.id, input.title, r.people.filter(p => !before.some(b => b.membership_id === p.id))),
    audit(c, r.start !== job.scheduled_start ? (r.start ? 'job.scheduled' : 'job.unscheduled') : 'job.updated', 'job', job.id),
    ...(input.status === job.status ? [] : [statusEvent(c, job.id, input.status)]),
  ]).catch(error => { if (String(error).includes('jobs.version')) stale(); throw error; });
  return c.json({ id: job.id });
});

jobs.post('/:jobId/status', async c => {
  const { status: next } = await readBody(c, z.object({ status: z.enum(JOB_STATUSES) }));
  const job = await findJob(c);
  if (!canManage(c.var.member.role) && !FIELD_STATUSES.includes(next)) fail(403, 'Ask a manager to make this change');
  if (next === 'scheduled' && !job.scheduled_start) fail(400, 'Choose a date for this job first', 'date');
  if (next !== job.status) {
    const { status, hold } = statusColumns(next);
    await batch(c.env.DB, [
      sql`UPDATE jobs SET status = ${status}, hold_state = ${hold}, completed_at = ${next === 'completed' ? new Date().toISOString() : null}, version = version + 1, updated_at = CURRENT_TIMESTAMP WHERE workspace_id = ${c.var.member.workspaceId} AND id = ${job.id}`,
      statusEvent(c, job.id, next),
    ]);
  }
  return c.json({ status: next });
});

/** Jobs are hidden, never deleted, so their history and costs stay. */
jobs.post('/:jobId/archive', requireManager, async c => {
  const { archived } = await readBody(c, z.object({ archived: z.boolean() }));
  const job = await findJob(c);
  await batch(c.env.DB, [
    sql`UPDATE jobs SET archived_at = ${archived ? new Date().toISOString() : null}, version = version + 1, updated_at = CURRENT_TIMESTAMP WHERE workspace_id = ${c.var.member.workspaceId} AND id = ${job.id}`,
    audit(c, archived ? 'job.archived' : 'job.restored', 'job', job.id),
  ]);
  return c.json({ archived });
});

jobs.post('/:jobId/notes', async c => {
  const { body } = await readBody(c, z.object({ body: z.string().trim().min(1, 'Write a note first').max(4000) }));
  const job = await findJob(c);
  const id = crypto.randomUUID();
  await batch(c.env.DB, [sql`INSERT INTO job_notes(id, workspace_id, job_id, author_user_id, body) VALUES (${id}, ${c.var.member.workspaceId}, ${job.id}, ${c.var.user.id}, ${body})`, audit(c, 'note.added', 'job', job.id)]);
  return c.json({ id }, 201);
});

const amount = (unitCents: number | null, quantity: number) => { const cents = lineCents(quantity, unitCents ?? 0); return cents > MAX_CENTS ? fail(400, 'That amount is too large', 'unitCents') : cents; };
const ownerPrices = (c: Context<Env>, ...prices: (number | null | undefined)[]) => { if (prices.some(p => p !== undefined) && c.var.member.role !== 'owner') fail(403, 'Only the owner can enter prices', 'unitCents'); };
jobs.post('/:jobId/materials', async c => {
  const { name, quantity, unitCents, sellCents } = await readBody(c, materialSchema);
  ownerPrices(c, unitCents, sellCents);
  const job = await findJob(c);
  const [id, milli, unit] = [crypto.randomUUID(), Math.round(quantity * 1000), unitCents ?? null];
  await batch(c.env.DB, [
    sql`INSERT INTO job_costs(id, workspace_id, job_id, category, amount_cents, currency, description, quantity_milli, unit_cents, sell_cents) SELECT ${id}, id, ${job.id}, 'material', ${amount(unit, quantity)}, currency, ${name}, ${milli}, ${unit}, ${sellCents ?? null} FROM workspaces WHERE id = ${c.var.member.workspaceId}`,
    audit(c, 'material.added', 'job', job.id),
  ]);
  return c.json({ id }, 201);
});
const findMaterial = async (c: Context<Env>, jobId: string) => await drizzle(c.env.DB).get<{ id: string; unit_cents: number | null; sell_cents: number | null; quantity_milli: number | null; amount_cents: number } | undefined>(sql`SELECT id, unit_cents, sell_cents, quantity_milli, amount_cents FROM job_costs WHERE workspace_id = ${c.var.member.workspaceId} AND job_id = ${jobId} AND id = ${c.req.param('materialId')} AND category = 'material'`) ?? fail(404, 'Material not found');
jobs.put('/:jobId/materials/:materialId', async c => {
  const { name, quantity, unitCents, sellCents } = await readBody(c, materialSchema);
  ownerPrices(c, unitCents, sellCents);
  const job = await findJob(c);
  const material = await findMaterial(c, job.id);
  const [milli, unit] = [Math.round(quantity * 1000), unitCents === undefined ? material.unit_cents : unitCents];
  // A total copied from a receipt can differ by a cent from quantity times unit price. Renaming the material must not change it.
  const same = unit === material.unit_cents && milli === (material.quantity_milli ?? 1000);
  await batch(c.env.DB, [
    sql`UPDATE job_costs SET description = ${name}, quantity_milli = ${milli}, unit_cents = ${unit}, amount_cents = ${same ? material.amount_cents : amount(unit, quantity)}, sell_cents = ${sellCents === undefined ? material.sell_cents : sellCents} WHERE workspace_id = ${c.var.member.workspaceId} AND id = ${material.id}`,
    audit(c, 'material.updated', 'job', job.id),
  ]);
  return c.json({ id: material.id });
});
jobs.delete('/:jobId/materials/:materialId', requireManager, async c => {
  const job = await findJob(c);
  const material = await findMaterial(c, job.id);
  if (material.unit_cents !== null && c.var.member.role !== 'owner') fail(403, 'Only the owner can remove a priced material');
  await removeCost(c, material.id, job.id, 'material.removed');
  return c.json({ id: material.id });
});
export default jobs;
