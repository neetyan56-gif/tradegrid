import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import { drizzle } from 'drizzle-orm/d1';
import { sql } from 'drizzle-orm';
import { addDays, toInstant, type JobPriority, type PhotoCategory } from '@tradegrid/shared';
import type { Env } from './env';
import { batch } from './batch';
import { audit, fail, requireOwner } from './member';
import { localToday } from './queries';
import { requestDetails } from './receptionist';
import { callers, tradeServices } from './simulated';
import { networkData, networkRemoval } from './sampleNetwork';
import { seatFree } from './team';

/** Listed by address so that production, or any site added later, never has it by accident. */
const ALLOWED = /^https:\/\/tradegrid-staging\.pages\.dev$|^http:\/\/localhost(:\d+)?$/;
export const sampleDataAllowed = (origin: string) => ALLOWED.test(origin);
export const requireStaging = createMiddleware<Env>(async (c, next) => (sampleDataAllowed(c.env.APP_ORIGIN) ? next() : c.json({ error: 'This part of TradeGrid is not open yet.' }, 404)));

// Five open jobs, then five finished ones.
const TITLES: Record<string, string[]> = {
  plumbing: ['Kitchen faucet replacement', 'Bathroom plumbing repair', 'Water heater inspection', 'Scheduled maintenance', 'Drain inspection', 'Toilet replacement', 'Sump pump installation', 'Leak repair', 'Dishwasher hookup', 'Shut-off valve replacement'],
  electrical: ['Kitchen outlet replacement', 'Bathroom fan wiring', 'Panel inspection', 'Scheduled maintenance', 'Outdoor lighting check', 'Ceiling fan installation', 'EV charger installation', 'Breaker replacement', 'Smoke alarm wiring', 'Switch replacement'],
  hvac: ['Thermostat replacement', 'Furnace repair', 'Heat pump inspection', 'Scheduled maintenance', 'Duct inspection', 'Air filter service', 'Air conditioner installation', 'Blower motor repair', 'Humidifier hookup', 'Furnace tune-up'],
  roofing: ['Skylight reseal', 'Shingle repair', 'Roof inspection', 'Scheduled maintenance', 'Gutter inspection', 'Flashing replacement', 'Garage roof replacement', 'Leak repair', 'Vent installation', 'Downspout replacement'],
  construction: ['Kitchen cabinet installation', 'Bathroom drywall repair', 'Deck inspection', 'Scheduled maintenance', 'Foundation inspection', 'Interior door replacement', 'Basement framing', 'Stair repair', 'Window trim', 'Fence repair'],
  landscaping: ['Garden bed refresh', 'Lawn repair', 'Tree inspection', 'Scheduled maintenance', 'Drainage inspection', 'Hedge trimming', 'Patio installation', 'Sod replacement', 'Mulching', 'Irrigation repair'],
};
// Invented people. The 555-01xx phone numbers and example.com are reserved for fiction; the streets do not exist.
const CUSTOMERS = [
  ['Bob Sample', 'Bob’s House', '12 Sample Lane', 43.773, -79.257], ['Maya Maple', 'Maple Residence', '48 Example Crescent', 43.758, -79.232], ['Cedric Cedar', 'Cedar Property', '7 Placeholder Court', 43.79, -79.215],
  ['Olive Oakes', 'Oakview Office', '200 Fictional Drive', 43.745, -79.276], ['Nora North', 'Northside Residence', '31 Imaginary Road', 43.806, -79.243],
] as const;
/** day counts from today. Money is in cents. paid: how much of the invoice was received, and on which day. */
type SampleJob = { status: string; hold?: string; priority?: JobPriority; day: number | null; time?: string; hours: number; actual?: number; materials: [string, number, number][]; mileage?: number; invoice?: { total: number; day: number; paid?: number; paidDay?: number; terms?: number } };
const PHOTOS: [job: number, category: PhotoCategory, time: string, caption: string][] = [
  [1, 'before', '09:05', 'What we found on arrival'], [1, 'materials', '09:20', 'Parts laid out before starting'], [1, 'progress', '10:10', 'Old parts removed'],
  [6, 'before', '09:10', 'Before any work'], [6, 'after', '11:50', 'Finished and cleaned up'], [7, 'before', '08:10', 'Before any work'], [7, 'issue', '10:30', 'Damage found behind the panel'], [7, 'progress', '13:00', 'Halfway through'], [7, 'after', '15:45', 'Finished and tested'],
  [9, 'before', '11:05', 'Before any work'], [9, 'after', '14:40', 'Finished'], [10, 'inspection', '16:10', 'Checked with the customer'],
];
// Fictional team. They have no login, so nobody can sign in as them.
const PEOPLE = [['Morgan Manager', 'manager', 'Site manager', 4200], ['Alex Fielder', 'employee', 'Senior technician', 3200], ['Sam Porter', 'employee', 'Apprentice', 2400]] as const;
/** Who does each job: 0 is the owner who added the sample data, the rest are PEOPLE. */
const CREW = [[0, 2], [0, 3], [0, 2, 3], [0, 2], [], [2], [2, 3], [3], [2, 3], [2]];
const JOBS: SampleJob[] = [
  { status: 'in_progress', priority: 'high', day: 0, time: '09:00', hours: 2, actual: 1, materials: [['Main part', 1, 18900], ['Fittings', 2, 1450]] },
  { status: 'scheduled', day: 0, time: '14:00', hours: 3, materials: [['Repair kit', 1, 4200]] },
  { status: 'scheduled', day: 1, time: '10:30', hours: 1.5, materials: [] },
  { status: 'scheduled', priority: 'low', day: 3, time: '08:30', hours: 4, materials: [['Service supplies', 3, 1200]] },
  { status: 'scheduled', hold: 'new_request', priority: 'urgent', day: null, hours: 1, materials: [] },
  { status: 'completed', day: -26, time: '09:00', hours: 3, actual: 3.5, materials: [['Main part', 1, 21000]], mileage: 1800, invoice: { total: 68000, day: -25, paid: 68000, paidDay: -22 } },
  { status: 'completed', day: -18, time: '08:00', hours: 8, actual: 9, materials: [['Main part', 1, 46500], ['Fittings', 6, 1450]], mileage: 2400, invoice: { total: 184000, day: -17, paid: 184000, paidDay: -14 } },
  { status: 'completed', day: -11, time: '13:00', hours: 2, actual: 2, materials: [['Repair kit', 1, 4200]], invoice: { total: 42500, day: -10, paid: 42500, paidDay: -8 } },
  { status: 'completed', day: -5, time: '11:00', hours: 4, actual: 4.5, materials: [['Main part', 1, 15800], ['Sealant', 2, 950]], mileage: 1500, invoice: { total: 96000, day: -4, paid: 40000, paidDay: -3, terms: 3 } },
  { status: 'completed', day: -2, time: '15:00', hours: 1.5, actual: 1.5, materials: [['Fittings', 4, 1450]], invoice: { total: 38500, day: -1 } },
];

const keyFor = (workspaceId: string) => (kind: string, n: number | string) => `sample-${workspaceId}-${kind}-${n}`;

const sample = new Hono<Env>();
sample.use('*', requireStaging, requireOwner);

sample.get('/', async c => c.json(await drizzle(c.env.DB).get(sql`SELECT COUNT(*) AS jobs, (SELECT COUNT(*) FROM requests WHERE workspace_id = ${c.var.member.workspaceId} AND substr(id, 1, 7) = 'sample-') + (SELECT COUNT(*) FROM inbox_messages WHERE workspace_id = ${c.var.member.workspaceId} AND substr(id, 1, 7) = 'sample-') AS results
  FROM jobs WHERE workspace_id = ${c.var.member.workspaceId} AND substr(id, 1, 7) = 'sample-'`)));

/** Every sample id is fixed for its business, so adding twice adds nothing and existing records are never overwritten. */
sample.post('/', async c => {
  const { workspaceId, id: me } = c.var.member;
  const db = drizzle(c.env.DB);
  const { name, trade_id, timezone, currency, last } = await db.get<{ name: string; trade_id: string; timezone: string; currency: string; last: number }>(sql`SELECT name, trade_id, timezone, currency, (SELECT COALESCE(MAX(number), 0) FROM jobs WHERE workspace_id = w.id) AS last FROM workspaces w WHERE id = ${workspaceId}`);
  const titles = TITLES[trade_id] ?? fail(422, 'There is no sample data for this industry yet');
  const today = localToday(timezone);
  const at = (day: number, time = '12:00') => toInstant(addDays(today, day), time, timezone);
  const key = keyFor(workspaceId);
  const user = c.var.user.id;
  // One statement per table, whatever the number of rows, to stay well inside the free plan's limit per request.
  const insert = (table: string, columns: string[], rows: unknown[][]) => sql`INSERT OR IGNORE INTO ${sql.raw(`${table}(${columns.join(', ')}) SELECT ${columns.map((_, i) => `json_extract(value, '$[${i}]')`).join(', ')}`)} FROM json_each(${JSON.stringify(rows)}) ORDER BY key`;
  if (!await db.get(sql`SELECT 1 FROM memberships WHERE id = ${key('member', 1)}`) && !(await db.get<{ ok: number }>(sql`SELECT ${seatFree(workspaceId, new Date().toISOString(), PEOPLE.length)} AS ok`)).ok) fail(422, `Sample data includes ${PEOPLE.length} fictional team members, and your plan has too few free seats for them.`);
  const customerOf = (i: number) => key('customer', i % 5 + 1);
  const RATE = 9500;
  const created = (j: SampleJob) => at(Math.min((j.day ?? 0) - 3, -1), '10:00');
  await batch(c.env.DB, [
    insert('users', ['id', 'email_normalized', 'display_name'], PEOPLE.map(([name], i) => [key('user', i + 1), `${key('user', i + 1)}@example.invalid`, name])),
    insert('memberships', ['id', 'workspace_id', 'user_id', 'role', 'job_title', 'phone'], PEOPLE.map(([, role, title], i) => [key('member', i + 1), workspaceId, key('user', i + 1), role, title, `416-555-011${i + 1}`])),
    insert('private_wages', ['id', 'workspace_id', 'membership_id', 'hourly_cents', 'currency', 'effective_from'], PEOPLE.map(([, , , cents], i) => [key('wage', i + 1), workspaceId, key('member', i + 1), cents, currency, addDays(today, -60)])),
    insert('customers', ['id', 'workspace_id', 'name', 'company_name', 'email', 'phone', 'notes', 'primary_address_id'], CUSTOMERS.map(([name, company], i) => [key('customer', i + 1), workspaceId, name, company, `${name.split(' ')[0]!.toLowerCase()}@example.com`, `416-555-010${i + 1}`, 'Fictional customer for demonstrations.', key('address', i + 1)])),
    insert('customer_addresses', ['id', 'workspace_id', 'customer_id', 'address_line', 'city', 'region', 'country', 'latitude', 'longitude'], CUSTOMERS.map(([, , line, lat, lon], i) => [key('address', i + 1), workspaceId, key('customer', i + 1), line, 'Sampleton', 'ON', 'CA', lat, lon])),
    insert('jobs', ['id', 'workspace_id', 'number', 'customer_id', 'address_id', 'title', 'description', 'category', 'priority', 'status', 'hold_state', 'scheduled_start', 'scheduled_end', 'estimated_labor_minutes', 'total_labor_minutes', 'completed_at', 'created_at'], JOBS.map((j, i) => {
      const start = j.day === null ? null : at(j.day, j.time);
      const end = start && new Date(Date.parse(start) + j.hours * 3_600_000).toISOString();
      return [key('job', i + 1), workspaceId, last + i + 1, customerOf(i), key('address', i % 5 + 1), `${CUSTOMERS[i % 5]![1]} — ${titles[i]}`, 'Fictional job for demonstrations.', titles[i]!.includes('nspection') ? 'Inspection' : titles[i]!.includes('maintenance') ? 'Maintenance' : 'Service call', j.priority ?? 'normal', j.status, j.hold ?? null, start, end, j.hours * 60, (j.actual ?? 0) * 60, j.status === 'completed' ? end : null, created(j)];
    })),
    insert('job_assignments', ['id', 'workspace_id', 'job_id', 'membership_id'], CREW.flatMap((crew, i) => crew.map(p => [key('assignment', `${i + 1}-${p}`), workspaceId, key('job', i + 1), p ? key('member', p) : me]))),
    insert('job_status_events', ['id', 'workspace_id', 'job_id', 'actor_user_id', 'status', 'created_at'], JOBS.map((j, i) => [key('event', i + 1), workspaceId, key('job', i + 1), user, j.hold ?? j.status, j.status === 'completed' ? at(j.day!, '17:00') : created(j)])),
    insert('job_notes', ['id', 'workspace_id', 'job_id', 'author_user_id', 'body', 'created_at'], [[key('note', 1), workspaceId, key('job', 1), user, 'Customer asked us to use the side door.', created(JOBS[0]!)]]),
    insert('job_costs', ['id', 'workspace_id', 'job_id', 'category', 'amount_cents', 'currency', 'description', 'quantity_milli', 'unit_cents', 'created_at', 'kind', 'supplier', 'sell_cents'], JOBS.flatMap((j, i) => {
      const when = at(Math.min(j.day ?? 0, 0), '08:00');
      return [...j.materials.map(([name, quantity, unit], m) => [key('cost', `${i + 1}-${m + 1}`), workspaceId, key('job', i + 1), 'material', quantity * unit, currency, name, quantity * 1000, unit, when, null, 'Sampleton Supply', Math.round(unit * 1.25)]),
        ...(j.mileage ? [[key('cost', `${i + 1}-mileage`), workspaceId, key('job', i + 1), 'mileage', j.mileage, currency, 'Travel to site', null, null, when, 'travel', null, null]] : [])];
    })),
    insert('files', ['id', 'workspace_id', 'object_key', 'mime_type', 'size_bytes', 'uploaded_by', 'status', 'visibility'], PHOTOS.map((_, i) => [key('photo', i + 1), workspaceId, `sample:${workspaceId}/${i + 1}`, 'image/svg+xml', 0, user, 'ready', 'assigned_team'])),
    insert('job_files', ['id', 'workspace_id', 'job_id', 'file_id', 'category', 'caption', 'taken_at'], PHOTOS.map(([n, category, time, caption], i) => [key('photo', i + 1), workspaceId, key('job', n), key('photo', i + 1), category, caption, at(Math.min(JOBS[n - 1]!.day!, -1), time)])),
    insert('invoices', ['id', 'workspace_id', 'job_id', 'customer_id', 'number', 'status', 'currency', 'subtotal_cents', 'tax_cents', 'total_cents', 'created_at', 'issue_date', 'due_date', 'work'], JOBS.flatMap(({ invoice: v }, i) => (v ? [[key('invoice', i + 1), workspaceId, key('job', i + 1), customerOf(i), `SAMPLE-${i + 1}`, !v.paid ? 'issued' : v.paid < v.total ? 'partially_paid' : 'paid', currency, v.total, 0, v.total, at(v.day), addDays(today, v.day), addDays(today, v.day + (v.terms ?? 30)), titles[i]]] : []))),
    // Hours at a made-up customer rate, and the rest of the fixed total as parts.
    insert('invoice_items', ['id', 'workspace_id', 'invoice_id', 'position', 'kind', 'description', 'quantity_milli', 'unit_cents'], JOBS.flatMap(({ invoice: v, actual = 0 }, i) => (v ? [['labour', `Labour: ${titles[i]}`, actual * 1000, RATE], ['material', 'Parts and supplies', 1000, v.total - actual * RATE]].map((line, n) => [key('item', `${i + 1}-${n}`), workspaceId, key('invoice', i + 1), n, ...line]) : []))),
    insert('payments', ['id', 'workspace_id', 'invoice_id', 'provider_reference', 'amount_cents', 'currency', 'status', 'created_at'], JOBS.flatMap(({ invoice: v }, i) => (v?.paid ? [[key('payment', i + 1), workspaceId, key('invoice', i + 1), key('payment', i + 1), v.paid, currency, 'succeeded', at(v.paidDay!)]] : []))),
    // Two requests as the AI demonstrations write them, so the review queue has something in it from the start.
    insert('requests', ['id', 'workspace_id', 'source', 'source_event_key', 'description', 'status', 'urgent', 'details_json', 'created_at'], callers(trade_id).slice(0, 2).map((p, i) => {
      const details = requestDetails({ services: tradeServices(trade_id), areas: [] }, p.problem, { kind: 'request', service: tradeServices(trade_id)[i]!, urgency: i ? 'normal' : 'urgent', summary: p.problem, reply: '' }, { name: ['Frankie Fable', 'Robin Pretend'][i]!, phone: `416-555-015${i}`, email: '', address: { line: `${i + 3} Storybook Lane`, city: 'Sampleton', region: 'ON', postalCode: '' } });
      return [key('request', `ai-${i + 1}`), workspaceId, i ? 'vision' : 'phone', key('request', `ai-${i + 1}`), p.problem, 'needs_review', i ? 0 : 1, JSON.stringify(details), at(-1, p.time)];
    })),
    ...networkData({ workspaceId, name, trade: trade_id, currency, timezone, today, user, at, insert }),
    audit(c, 'sample.added', 'workspace', workspaceId),
  ]);
  return c.json({ jobs: JOBS.length }, 201);
});

/** Removes only generated records. A sample job or customer that someone attached their own records to stays, and is counted. */
sample.delete('/', async c => {
  const { workspaceId } = c.var.member;
  const db = drizzle(c.env.DB);
  const key = keyFor(workspaceId);
  const mine = sql`workspace_id = ${workspaceId} AND substr(id, 1, 7) = 'sample-'`;
  const added = (table: string) => sql.raw(`EXISTS (SELECT 1 FROM ${table} x WHERE x.workspace_id = jobs.workspace_id AND x.job_id = jobs.id AND substr(x.id, 1, 7) <> 'sample-')`);
  const { name, trade_id } = await db.get<{ name: string; trade_id: string }>(sql`SELECT name, trade_id FROM workspaces WHERE id = ${workspaceId}`);
  const removable = sql`SELECT id FROM jobs WHERE ${mine} AND NOT (${sql.join(['job_notes', 'job_costs', 'job_files', 'job_reports', 'receipts', 'quotes', 'invoices'].map(added), sql` OR `)})`;
  const removeFrom = (table: string) => sql`DELETE FROM ${sql.raw(table)} WHERE workspace_id = ${workspaceId} AND job_id IN (${removable})`;
  const unusedCustomer = sql`SELECT id FROM customers c WHERE c.workspace_id = ${workspaceId} AND substr(c.id, 1, 7) = 'sample-' AND NOT EXISTS (SELECT 1 FROM jobs j WHERE j.workspace_id = c.workspace_id AND j.customer_id = c.id)`;
  await batch(c.env.DB, [
    ...['payments', 'invoice_items'].map(table => sql`DELETE FROM ${sql.raw(table)} WHERE workspace_id = ${workspaceId} AND substr(invoice_id, 1, 7) = 'sample-'`), // also payments someone tried out on a sample invoice
    sql`DELETE FROM invoices WHERE ${mine}`,
    sql`DELETE FROM job_costs WHERE ${mine}`,
    sql`DELETE FROM job_notes WHERE ${mine}`,
    sql`DELETE FROM job_files WHERE ${mine}`,
    sql`DELETE FROM files WHERE ${mine}`,
    removeFrom('job_status_events'),
    removeFrom('job_assignments'),
    sql`DELETE FROM jobs WHERE workspace_id = ${workspaceId} AND id IN (${removable})`,
    // Everything the AI demonstrations made. A sample job that stays only loses its link to the request.
    sql`UPDATE jobs SET request_id = NULL WHERE workspace_id = ${workspaceId} AND substr(request_id, 1, 7) = 'sample-'`,
    ...networkRemoval(workspaceId, name, trade_id),
    ...['vision_sessions', 'call_sessions', 'inbox_messages', 'requests'].map(table => sql`DELETE FROM ${sql.raw(table)} WHERE ${mine}`),
    sql`DELETE FROM notifications WHERE workspace_id = ${workspaceId} AND kind IN ('simulated_call', 'simulated_market')`,
    sql`DELETE FROM customer_addresses WHERE workspace_id = ${workspaceId} AND customer_id IN (${unusedCustomer})`,
    sql`DELETE FROM customers WHERE workspace_id = ${workspaceId} AND id IN (${unusedCustomer})`,
    // The fictional team goes completely, also from real jobs they were tried out on.
    ...['job_assignments', 'private_wages'].map(table => sql`DELETE FROM ${sql.raw(table)} WHERE workspace_id = ${workspaceId} AND substr(membership_id, 1, 7) = 'sample-'`),
    sql`DELETE FROM notifications WHERE workspace_id = ${workspaceId} AND substr(user_id, 1, 7) = 'sample-'`,
    sql`DELETE FROM memberships WHERE ${mine}`,
    sql`DELETE FROM users WHERE substr(id, 1, ${key('user', '').length}) = ${key('user', '')}`,
    audit(c, 'sample.removed', 'workspace', workspaceId),
  ]);
  return c.json(await db.get(sql`SELECT (SELECT COUNT(*) FROM jobs WHERE ${mine}) AS keptJobs, (SELECT COUNT(*) FROM customers WHERE ${mine}) AS keptCustomers`));
});
export default sample;
