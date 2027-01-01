import { Hono, type Context } from 'hono';
import { drizzle } from 'drizzle-orm/d1';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { addDays, INVOICE_STATES, invoiceTotals, jobProfit, LINE_KINDS, MAX_CENTS, MAX_LINES, PAYMENT_METHODS, type BillingSettings, type Expense, type InvoiceDetail, type InvoiceRow, type InvoiceState, type InvoiceAssist, type InvoiceSuggestion, type JobProfit, type Page, type Party, type Tax, withoutContacts } from '@tradegrid/shared';
import type { Env } from './env';
import { batch } from './batch';
import { ProviderError } from './providerTypes';
import { providersOf, schemas, useProvider } from './providers';
import { needFeature } from './requests';
import { audit, contains, daySchema, fail, isSample, pageOf, readBody, requireOwner } from './member';
import { businessOf, centsSchema, csv, dollars, EXPENSES, EXPORT_LIMIT, moneyDay } from './money';
import { ADDRESS, labourOf, localToday } from './queries';
import { cleanJpeg } from './storage';

const PAID = sql.raw(`(SELECT COALESCE(SUM(p.amount_cents), 0) FROM payments p WHERE p.workspace_id = i.workspace_id AND p.invoice_id = i.id AND p.status = 'succeeded' AND p.currency = i.currency)`);
/** Records from before there was an issue date were issued on the day they were made. */
export const ISSUED_ON = sql.raw(`COALESCE(i.issue_date, substr(i.created_at, 1, 10))`);
const state = (today: string) => sql`CASE i.status WHEN 'draft' THEN 'draft' WHEN 'void' THEN 'cancelled' WHEN 'paid' THEN 'paid' ELSE CASE WHEN i.due_date < ${today} THEN 'overdue' WHEN i.status = 'partially_paid' THEN 'partially_paid' ELSE 'sent' END END`;
export const invoiceRows = (today: string, extra = sql``) => sql`SELECT i.id, i.number, ${state(today)} AS state, i.currency, i.total_cents, ${PAID} AS paid_cents, cu.name AS customer_name, i.job_id, j.title AS job_title, ${ISSUED_ON} AS issue_date, i.due_date, ${isSample('i.id')} AS sample${extra}
  FROM invoices i JOIN customers cu ON cu.workspace_id = i.workspace_id AND cu.id = i.customer_id JOIN jobs j ON j.workspace_id = i.workspace_id AND j.id = i.job_id`;

const invoices = new Hono<Env>();

const taxesSchema = z.array(z.object({ name: z.string().trim().min(1, 'Name the tax').max(40), rate: z.number({ invalid_type_error: 'Enter the tax rate' }).int('A tax rate has at most three decimals').min(1, 'Enter a rate above zero').max(100_000, 'A tax rate is at most 100%') })).max(3, 'An invoice can have up to three taxes');
const invoiceSchema = z.object({
  work: z.string().trim().max(2000), notes: z.string().trim().max(2000), issueDate: daySchema, dueDate: daySchema,
  items: z.array(z.object({
    kind: z.enum(LINE_KINDS), description: z.string().trim().min(1, 'Describe every line').max(200),
    quantity: z.number({ invalid_type_error: 'Enter a quantity' }).min(0.001, 'Enter a quantity above zero').max(1_000_000, 'That quantity is too large').refine(q => Math.abs(q * 1000 - Math.round(q * 1000)) < 1e-6, 'A quantity has at most three decimals'),
    unitCents: centsSchema,
  })).min(1, 'Add at least one line').max(MAX_LINES, `An invoice can have up to ${MAX_LINES} lines`),
  discountCents: centsSchema, discountRate: z.number().int().min(1, 'Enter a percentage above zero').max(100_000, 'A discount is at most 100%').nullable(), taxes: taxesSchema,
});
function priced(input: z.output<typeof invoiceSchema>) {
  if (input.dueDate < input.issueDate) fail(400, 'The due date is before the issue date', 'dueDate');
  const totals = invoiceTotals(input);
  if (totals.subtotalCents < 0) fail(400, 'The discount is more than the invoice', 'discountCents');
  if (totals.itemsCents > MAX_CENTS || totals.totalCents > MAX_CENTS) fail(400, 'The total is too large', 'items');
  return totals;
}
const saveItems = (workspaceId: string, invoiceId: string, items: z.output<typeof invoiceSchema>['items']) => sql`INSERT INTO invoice_items(id, workspace_id, invoice_id, position, kind, description, quantity_milli, unit_cents)
  SELECT ${invoiceId} || '-' || key, ${workspaceId}, ${invoiceId}, key, json_extract(value, '$.kind'), json_extract(value, '$.description'), json_extract(value, '$.milli'), json_extract(value, '$.unitCents')
  FROM json_each(${JSON.stringify(items.map(i => ({ ...i, milli: Math.round(i.quantity * 1000) })))})`;

type Found = { id: string; job_id: string; version: number; status: string; parties_json: string | null };
const findInvoice = async (c: Context<Env>) => await drizzle(c.env.DB).get<Found | undefined>(sql`SELECT id, job_id, version, status, parties_json FROM invoices WHERE workspace_id = ${c.var.member.workspaceId} AND id = ${c.req.param('invoiceId')}`) ?? fail(404, 'Invoice not found');
/** Runs a write whose version turns NULL, which the column refuses, once the invoice is no longer as the owner saw it. Then nothing is saved. */
async function change(c: Context<Env>, statements: SQL[]) {
  await batch(c.env.DB, statements).catch(error => { if (String(error).includes('invoices.version')) fail(409, 'This invoice changed since you opened it. Reload it, then try again.'); throw error; });
}
const nextVersion = (version: number, allowed: SQL) => sql`version = CASE WHEN version = ${version} AND ${allowed} THEN version + 1 END`;
const versionSchema = z.object({ version: z.number().int() });

function invoiceFilter(c: Context<Env>, today: string): SQL {
  const query = (name: string) => (c.req.query(name) ?? '').trim().slice(0, 200);
  const [q, wanted, job] = [query('q'), query('state'), query('job')];
  if (wanted && wanted !== 'open' && !INVOICE_STATES.includes(wanted as InvoiceState)) fail(400, 'Unknown status', 'state');
  return sql.join([
    sql`i.workspace_id = ${c.var.member.workspaceId}`, ...(q ? [contains(['i.number', 'cu.name', 'cu.company_name', 'j.title', "printf('job-%04d', j.number)"], q)] : []),
    ...(wanted === 'open' ? [sql`i.status IN ('issued', 'partially_paid')`] : wanted ? [sql`${state(today)} = ${wanted}`] : []), ...(job ? [sql`i.job_id = ${job}`] : []),
  ], sql` AND `);
}
const NEWEST = sql`ORDER BY ${ISSUED_ON} DESC, i.rowid DESC`;
invoices.get('/invoices', requireOwner, async c => {
  const db = drizzle(c.env.DB);
  const today = localToday((await businessOf(c)).timezone);
  const where = invoiceFilter(c, today);
  const { page, pageSize, limit } = pageOf(c, 25);
  const [items, count] = await Promise.all([
    db.all<InvoiceRow>(sql`${invoiceRows(today)} WHERE ${where} ${NEWEST} ${limit}`),
    db.get<{ n: number }>(sql`SELECT COUNT(*) AS n FROM invoices i JOIN customers cu ON cu.workspace_id = i.workspace_id AND cu.id = i.customer_id JOIN jobs j ON j.workspace_id = i.workspace_id AND j.id = i.job_id WHERE ${where}`),
  ]);
  return c.json<Page<InvoiceRow>>({ items, total: count.n, page, pageSize });
});
invoices.get('/exports/invoices', requireOwner, async c => {
  const today = localToday((await businessOf(c)).timezone);
  const rows = await drizzle(c.env.DB).all<InvoiceRow & { subtotal_cents: number; tax_cents: number }>(sql`${invoiceRows(today, sql`, i.subtotal_cents, i.tax_cents`)} WHERE ${invoiceFilter(c, today)} ${NEWEST} LIMIT ${EXPORT_LIMIT + 1}`);
  if (rows.length > EXPORT_LIMIT) fail(422, `That is more than ${EXPORT_LIMIT} invoices. Choose one status.`);
  return csv(c, 'invoices', today, [['Number', 'Status', 'Issued', 'Due', 'Customer', 'Job', 'Before tax', 'Tax', 'Total', 'Received', 'Still owed', 'Currency', 'Sample'],
    ...rows.map(i => [i.number, i.state, i.issue_date, i.due_date, i.customer_name, i.job_title, dollars(i.subtotal_cents), dollars(i.tax_cents), dollars(i.total_cents), dollars(i.paid_cents), ['draft', 'cancelled'].includes(i.state) ? '' : dollars(i.total_cents - i.paid_cents), i.currency, i.sample ? 'yes' : ''])]);
});

type BillingRow = { email: string | null; phone: string | null; address: string | null; tax_number: string | null; labour_rate_cents: number | null; labour_rate_currency: string | null; taxes_json: string; terms_days: number; notes: string | null; logo: string | null };
async function billingOf(c: Context<Env>): Promise<BillingSettings> {
  const b = await drizzle(c.env.DB).get<BillingRow | undefined>(sql`SELECT * FROM billing_settings WHERE workspace_id = ${c.var.member.workspaceId}`);
  return { email: b?.email ?? '', phone: b?.phone ?? '', address: b?.address ?? '', taxNumber: b?.tax_number ?? '', labourRateCents: b?.labour_rate_cents ?? null, labourRateCurrency: b?.labour_rate_currency ?? null, taxes: JSON.parse(b?.taxes_json ?? '[]') as Tax[], termsDays: b?.terms_days ?? 30, notes: b?.notes ?? '', logo: b?.logo ?? null };
}
invoices.get('/billing', requireOwner, async c => c.json<BillingSettings>(await billingOf(c)));
invoices.put('/billing', requireOwner, async c => {
  const input = await readBody(c, z.object({
    email: z.string().trim().toLowerCase().max(200).refine(e => !e || z.string().email().safeParse(e).success, 'Enter a valid email address'), phone: z.string().trim().max(40).regex(/^[0-9+().\-\s x]*$/i, 'Enter a valid phone number'),
    address: z.string().trim().max(400), taxNumber: z.string().trim().max(60), labourRateCents: centsSchema.nullable(), taxes: taxesSchema, termsDays: z.number({ invalid_type_error: 'Enter a number of days' }).int().min(0).max(365, 'At most 365 days'), notes: z.string().trim().max(2000),
    logo: z.string().max(140_000, 'This logo is too large').regex(/^[A-Za-z0-9+/]+=*$/, 'This logo is not a picture').nullable(),
  }));
  let logo: string | null = null;
  if (input.logo) {
    let bytes = new Uint8Array();
    try { bytes = Uint8Array.from(atob(input.logo), ch => ch.charCodeAt(0)); } catch { /* refused just below */ }
    const jpeg = cleanJpeg(bytes) ?? fail(400, 'This logo is not a JPEG picture', 'logo');
    logo = btoa(Array.from(jpeg, b => String.fromCharCode(b)).join(''));
  }
  const { workspaceId } = c.var.member;
  await batch(c.env.DB, [
    sql`INSERT INTO billing_settings(workspace_id, email, phone, address, tax_number, labour_rate_cents, labour_rate_currency, taxes_json, terms_days, notes, logo)
      SELECT id, ${input.email || null}, ${input.phone || null}, ${input.address || null}, ${input.taxNumber || null}, ${input.labourRateCents}, currency, ${JSON.stringify(input.taxes)}, ${input.termsDays}, ${input.notes || null}, ${logo} FROM workspaces WHERE id = ${workspaceId}
      ON CONFLICT(workspace_id) DO UPDATE SET email = excluded.email, phone = excluded.phone, address = excluded.address, tax_number = excluded.tax_number, labour_rate_cents = excluded.labour_rate_cents, labour_rate_currency = excluded.labour_rate_currency, taxes_json = excluded.taxes_json, terms_days = excluded.terms_days, notes = excluded.notes, logo = excluded.logo`,
    audit(c, 'billing.updated', 'workspace', workspaceId),
  ]);
  return c.json({ id: workspaceId });
});

type InvoiceJob = InvoiceSuggestion['job'] & { customer_id: string; description: string | null; minutes: number };
const findJob = async (c: Context<Env>, jobId: string) => await drizzle(c.env.DB).get<InvoiceJob | undefined>(sql`SELECT j.id, j.number, j.title, cu.name AS customer_name, j.customer_id, j.description, j.total_labor_minutes AS minutes FROM jobs j JOIN customers cu ON cu.workspace_id = j.workspace_id AND cu.id = j.customer_id WHERE j.workspace_id = ${c.var.member.workspaceId} AND j.id = ${jobId}`) ?? fail(404, 'Job not found');

/** Reads only what customers pay. Cost prices and wages never fill an invoice: where no customer price exists, the owner has to enter one. */
/** The draft, and for each line the record it came from. Only recorded work gets a line. */
async function suggest(c: Context<Env>, jobId: string) {
  const db = drizzle(c.env.DB);
  const { customer_id: _, description, minutes, ...job } = await findJob(c, jobId);
  const { workspaceId } = c.var.member;
  const { timezone, currency } = await businessOf(c);
  const today = localToday(timezone);
  const [billing, existing, costs, assistant] = await Promise.all([
    billingOf(c),
    db.all<InvoiceSuggestion['existing'][number]>(sql`SELECT i.id, i.number, ${state(today)} AS state FROM invoices i WHERE i.workspace_id = ${workspaceId} AND i.job_id = ${job.id} AND i.status <> 'void' ORDER BY i.rowid`),
    db.all<Expense>(sql`${EXPENSES} WHERE k.workspace_id = ${workspaceId} AND k.job_id = ${job.id} ORDER BY k.rowid`),
    db.get<{ enabled: number } | undefined>(sql`SELECT enabled FROM workspace_features WHERE workspace_id = ${workspaceId} AND feature_id = 'invoice'`),
  ]);
  const rate = billing.labourRateCurrency === currency ? billing.labourRateCents : null;
  const lines: { id: string; source: string; item: InvoiceSuggestion['draft']['items'][number] }[] = existing.length ? [] : [ // a second invoice starts empty, so no work is billed twice
    ...(minutes ? [{ id: 'labour', source: 'Hours recorded on the job', item: { kind: 'labour' as const, description: `Labour: ${job.title}`.slice(0, 200), quantity: Math.round(minutes / 60 * 1000) / 1000, unitCents: rate } }] : []),
    ...costs.filter(k => k.category === 'material').map(k => ({ id: k.id, source: 'Material recorded on the job', item: { kind: 'material' as const, description: k.description ?? 'Material', quantity: k.quantity ?? 1, unitCents: k.currency === currency ? k.sell_cents : null } })),
    ...costs.filter(k => k.category !== 'material' && k.sell_cents !== null).map(k => ({ id: k.id, source: 'Cost with a customer price', item: { kind: 'charge' as const, description: k.description ?? k.category[0]!.toUpperCase() + k.category.slice(1), quantity: 1, unitCents: k.currency === currency ? k.sell_cents : null } })),
  ].slice(0, MAX_LINES);
  const suggestion: InvoiceSuggestion = {
    job, currency, existing, labourRateSet: rate !== null, canAssist: !!assistant?.enabled && !!providersOf(c.env).language,
    draft: { work: [job.title, description].filter(Boolean).join('\n').slice(0, 2000), notes: billing.notes, issueDate: today, dueDate: addDays(today, billing.termsDays), items: lines.map(l => l.item), discountCents: 0, discountRate: null, taxes: billing.taxes },
  };
  return { suggestion, lines, description: description ?? '', unbilled: costs.filter(k => k.category !== 'material' && k.sell_cents === null).length };
}
invoices.get('/jobs/:jobId/invoice-draft', requireOwner, async c => c.json<InvoiceSuggestion>((await suggest(c, c.req.param('jobId'))).suggestion));

/** AI may reword a recorded line. It cannot add one, drop one, or bring in a number that no record has. */
export function checkedWords(words: { work: string; lines: { recordId: string; description: string }[] }, records: { id: string; text: string }[], known: string) {
  const numbers = (s: string) => s.match(/\d+([.,]\d+)?/g) ?? [];
  const real = new Set(numbers([known, ...records.map(r => r.text)].join(' ')));
  const sameLines = words.lines.length === records.length && records.every(r => words.lines.filter(l => l.recordId === r.id).length === 1);
  if (!sameLines || numbers([words.work, ...words.lines.map(l => l.description)].join(' ')).some(n => !real.has(n))) throw new ProviderError('invalid_output', 'invented work');
  return { work: words.work, descriptions: records.map(r => words.lines.find(l => l.recordId === r.id)!.description) };
}
/** Saves nothing. The owner checks every line, and only then saves the draft through the normal route. */
invoices.post('/jobs/:jobId/invoice-assist', requireOwner, async c => {
  const { key } = await readBody(c, z.object({ key: z.string().uuid() }));
  const { language } = providersOf(c.env);
  if (!language) fail(404, 'Not found');
  await needFeature(c, 'invoice');
  const { suggestion, lines, description, unbilled } = await suggest(c, c.req.param('jobId'));
  const { draft, job } = suggestion;
  if (suggestion.existing.length) return c.json<InvoiceAssist>({ ...suggestion, assist: { sources: [], missing: [] } });
  const records = lines.map(l => ({ id: l.id, text: l.item.description }));
  const { work, descriptions } = await useProvider(c, language, { featureId: 'invoice', units: 1, key: `invoice:${key}` }, schemas.invoiceWords, signal => language.invoiceWords({ title: job.title, description: withoutContacts(description), records }, signal), words => checkedWords(words, records, `${job.title} ${description}`));
  const done = (await drizzle(c.env.DB).get<{ status: string }>(sql`SELECT status FROM jobs WHERE workspace_id = ${c.var.member.workspaceId} AND id = ${job.id}`)).status === 'completed';
  const has = (kind: string) => draft.items.some(i => i.kind === kind);
  const unpriced = draft.items.filter(i => i.kind !== 'labour' && i.unitCents === null).length;
  return c.json<InvoiceAssist>({ ...suggestion, draft: { ...draft, work, items: draft.items.map((i, n) => ({ ...i, description: descriptions[n]! })) }, assist: { sources: lines.map(l => l.source), missing: [
    ...(done ? [] : ['This job is not marked as completed. Charge only for work that was done.']), ...(has('labour') ? [] : ['No hours are recorded, so there is no labour line.']), ...(has('labour') && !suggestion.labourRateSet ? ['You have not set what customers pay per hour.'] : []),
    ...(has('material') ? [] : ['No materials are recorded.']), ...(unpriced ? [`${unpriced} recorded ${unpriced === 1 ? 'item has' : 'items have'} no customer price.`] : []), ...(unbilled ? [`${unbilled} other ${unbilled === 1 ? 'cost has' : 'costs have'} no customer price, so ${unbilled === 1 ? 'it was' : 'they were'} left out.`] : []),
  ] } });
});

invoices.post('/invoices', requireOwner, async c => {
  const input = await readBody(c, invoiceSchema.extend({ jobId: z.string().min(1, 'Choose a job').max(200), another: z.boolean() }));
  const job = await findJob(c, input.jobId);
  const totals = priced(input);
  const { workspaceId } = c.var.member;
  const id = crypto.randomUUID();
  await batch(c.env.DB, [
    // The currency turns NULL, which the column refuses, when the job already has an invoice and the owner did not ask for another.
    sql`INSERT INTO invoices(id, workspace_id, job_id, customer_id, number, status, currency, issue_date, due_date, work, notes, discount_rate, discount_cents, taxes_json, subtotal_cents, tax_cents, total_cents)
      SELECT ${id}, w.id, ${job.id}, ${job.customer_id}, (SELECT printf('INV-%04d', COALESCE(MAX(CAST(substr(number, 5) AS INTEGER)), 0) + 1) FROM invoices WHERE workspace_id = w.id AND substr(number, 1, 4) = 'INV-'), 'draft',
        CASE WHEN ${input.another ? 1 : 0} OR NOT EXISTS (SELECT 1 FROM invoices x WHERE x.workspace_id = w.id AND x.job_id = ${job.id} AND x.status <> 'void') THEN w.currency END,
        ${input.issueDate}, ${input.dueDate}, ${input.work || null}, ${input.notes || null}, ${input.discountRate}, ${totals.discountCents}, ${JSON.stringify(input.taxes)}, ${totals.subtotalCents}, ${totals.taxCents}, ${totals.totalCents} FROM workspaces w WHERE w.id = ${workspaceId}`,
    saveItems(workspaceId, id, input.items),
    audit(c, 'invoice.created', 'job', job.id),
  ]).catch(error => { if (String(error).includes('invoices.currency')) fail(409, 'This job already has an invoice. Open it, or choose to create another.', 'another'); throw error; });
  return c.json({ id }, 201);
});

const partiesOf = async (c: Context<Env>, invoiceId: string): Promise<{ from: Party; to: Party }> => {
  const [billing, row] = await Promise.all([billingOf(c), drizzle(c.env.DB).get<{ business: string; name: string; company: string | null; email: string | null; phone: string | null; address: string | null }>(sql`SELECT w.name AS business, cu.name, cu.company_name AS company, cu.email, cu.phone, ${ADDRESS} AS address
    FROM invoices i JOIN workspaces w ON w.id = i.workspace_id JOIN customers cu ON cu.workspace_id = i.workspace_id AND cu.id = i.customer_id LEFT JOIN customer_addresses a ON a.workspace_id = cu.workspace_id AND a.id = cu.primary_address_id WHERE i.workspace_id = ${c.var.member.workspaceId} AND i.id = ${invoiceId}`)]);
  const { business, ...to } = row;
  return { from: { name: business, company: null, email: billing.email || null, phone: billing.phone || null, address: billing.address || null, taxNumber: billing.taxNumber || null }, to: { ...to, taxNumber: null } };
};
invoices.get('/invoices/:invoiceId', requireOwner, async c => {
  const db = drizzle(c.env.DB);
  const { workspaceId } = c.var.member;
  const { id, parties_json } = await findInvoice(c);
  const today = localToday((await businessOf(c)).timezone);
  const [{ taxes_json, ...invoice }, items, payments, parties, billing] = await Promise.all([
    db.get<InvoiceDetail['invoice'] & { taxes_json: string }>(sql`${invoiceRows(today, sql`, j.number AS job_number, i.customer_id, i.version, i.work, i.notes, i.subtotal_cents, i.tax_cents, i.discount_cents, i.discount_rate, i.taxes_json`)} WHERE i.workspace_id = ${workspaceId} AND i.id = ${id}`),
    db.all<InvoiceDetail['items'][number]>(sql`SELECT kind, description, quantity_milli / 1000.0 AS quantity, unit_cents AS unitCents FROM invoice_items WHERE workspace_id = ${workspaceId} AND invoice_id = ${id} ORDER BY position, rowid`),
    db.all<InvoiceDetail['payments'][number]>(sql`SELECT id, amount_cents, created_at AS received_at, method, note, provider_reference IS NULL AS manual FROM payments WHERE workspace_id = ${workspaceId} AND invoice_id = ${id} AND status = 'succeeded' ORDER BY datetime(created_at), rowid`),
    parties_json ? JSON.parse(parties_json) as { from: Party; to: Party } : partiesOf(c, id),
    billingOf(c),
  ]);
  return c.json<InvoiceDetail>({ invoice, items, taxes: JSON.parse(taxes_json) as Tax[], payments, ...parties, logo: billing.logo });
});
/** Only a draft can be edited. Once it is with the customer, a mistake is cancelled and invoiced again. */
invoices.put('/invoices/:invoiceId', requireOwner, async c => {
  const input = await readBody(c, invoiceSchema.merge(versionSchema));
  const { id, job_id, status } = await findInvoice(c);
  if (status !== 'draft') fail(409, 'Only a draft can be changed. Cancel this invoice and create a new one instead.');
  const totals = priced(input);
  const { workspaceId } = c.var.member;
  await change(c, [
    sql`UPDATE invoices SET ${nextVersion(input.version, sql`status = 'draft'`)}, customer_id = (SELECT customer_id FROM jobs WHERE workspace_id = ${workspaceId} AND id = ${job_id}), issue_date = ${input.issueDate}, due_date = ${input.dueDate}, work = ${input.work || null}, notes = ${input.notes || null},
      discount_rate = ${input.discountRate}, discount_cents = ${totals.discountCents}, taxes_json = ${JSON.stringify(input.taxes)}, subtotal_cents = ${totals.subtotalCents}, tax_cents = ${totals.taxCents}, total_cents = ${totals.totalCents} WHERE workspace_id = ${workspaceId} AND id = ${id}`,
    sql`DELETE FROM invoice_items WHERE workspace_id = ${workspaceId} AND invoice_id = ${id}`,
    saveItems(workspaceId, id, input.items),
    audit(c, 'invoice.updated', 'job', job_id),
  ]);
  return c.json({ id });
});
/** Records that the owner passed the invoice on. TradeGrid delivers nothing, and says so. */
invoices.post('/invoices/:invoiceId/sent', requireOwner, async c => {
  const { version } = await readBody(c, versionSchema);
  const { id, job_id } = await findInvoice(c);
  const { total } = await drizzle(c.env.DB).get<{ total: number }>(sql`SELECT total_cents AS total FROM invoices WHERE id = ${id}`);
  if (!total) fail(422, 'An invoice for nothing cannot be sent. Add an amount first.');
  await change(c, [
    sql`UPDATE invoices SET ${nextVersion(version, sql`status = 'draft'`)}, status = 'issued', parties_json = ${JSON.stringify(await partiesOf(c, id))} WHERE workspace_id = ${c.var.member.workspaceId} AND id = ${id}`,
    audit(c, 'invoice.sent', 'job', job_id),
  ]);
  return c.json({ id });
});
invoices.post('/invoices/:invoiceId/cancel', requireOwner, async c => {
  const { version } = await readBody(c, versionSchema);
  const { id, job_id, status } = await findInvoice(c);
  if (status === 'partially_paid' || status === 'paid') fail(422, 'This invoice has payments. Remove them first if they were entered by mistake.');
  await change(c, [
    sql`UPDATE invoices SET ${nextVersion(version, sql`status IN ('draft', 'issued') AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.invoice_id = invoices.id AND p.status = 'succeeded')`)}, status = 'void' WHERE workspace_id = ${c.var.member.workspaceId} AND id = ${id}`,
    audit(c, 'invoice.cancelled', 'job', job_id),
  ]);
  return c.json({ id });
});

/** Sets the status from the payments that exist, in the same write that changed them. */
const settle = (workspaceId: string, id: string) => sql`UPDATE invoices AS i SET version = version + 1, status = CASE WHEN ${PAID} >= total_cents THEN 'paid' WHEN ${PAID} > 0 THEN 'partially_paid' ELSE 'issued' END WHERE workspace_id = ${workspaceId} AND id = ${id}`;
/** Writes down money the owner already received some other way. No money moves here. */
invoices.post('/invoices/:invoiceId/payments', requireOwner, async c => {
  const input = await readBody(c, z.object({ amountCents: centsSchema.refine(n => n > 0, 'Enter an amount above zero'), date: daySchema, method: z.enum(PAYMENT_METHODS, { message: 'Choose how it was paid' }), note: z.string().trim().max(200) }));
  const { id, job_id } = await findInvoice(c);
  const at = moneyDay(input.date, (await businessOf(c)).timezone, 'date');
  const { workspaceId } = c.var.member;
  const paymentId = crypto.randomUUID();
  // The amount turns NULL, which the column refuses, when less is owed than that, so two people cannot record the same payment twice.
  await batch(c.env.DB, [
    sql`INSERT INTO payments(id, workspace_id, invoice_id, amount_cents, currency, status, method, note, created_at)
      SELECT ${paymentId}, i.workspace_id, i.id, CASE WHEN i.status IN ('issued', 'partially_paid') AND i.total_cents - ${PAID} >= ${input.amountCents} THEN ${input.amountCents} END, i.currency, 'succeeded', ${input.method}, ${input.note || null}, ${at} FROM invoices i WHERE i.workspace_id = ${workspaceId} AND i.id = ${id}`,
    settle(workspaceId, id),
    audit(c, 'payment.recorded', 'job', job_id),
  ]).catch(error => { if (String(error).includes('payments.amount_cents')) fail(409, 'That is more than is still owed on this invoice, or it is not marked as sent.', 'amountCents'); throw error; });
  return c.json({ id: paymentId }, 201);
});
invoices.delete('/invoices/:invoiceId/payments/:paymentId', requireOwner, async c => {
  const { id, job_id } = await findInvoice(c);
  const { workspaceId } = c.var.member;
  const payment = sql`workspace_id = ${workspaceId} AND invoice_id = ${id} AND id = ${c.req.param('paymentId')} AND provider_reference IS NULL`;
  if (!await drizzle(c.env.DB).get(sql`SELECT 1 FROM payments WHERE ${payment}`)) fail(404, 'Payment not found');
  await batch(c.env.DB, [sql`DELETE FROM payments WHERE ${payment}`, settle(workspaceId, id), audit(c, 'payment.removed', 'job', job_id)]);
  return c.json({ id });
});

invoices.get('/jobs/:jobId/profit', requireOwner, async c => {
  const db = drizzle(c.env.DB);
  const { id } = await findJob(c, c.req.param('jobId'));
  const { workspaceId } = c.var.member;
  const { timezone, currency } = await businessOf(c);
  const [sent, costs, labour] = await Promise.all([
    db.all<InvoiceRow & { subtotal_cents: number; tax_cents: number }>(sql`${invoiceRows(localToday(timezone), sql`, i.subtotal_cents, i.tax_cents`)} WHERE i.workspace_id = ${workspaceId} AND i.job_id = ${id} ORDER BY i.rowid`),
    db.all<Expense>(sql`${EXPENSES} WHERE k.workspace_id = ${workspaceId} AND k.job_id = ${id}`),
    labourOf(db, workspaceId, id),
  ]);
  return c.json<JobProfit & { invoices: InvoiceRow[] }>({ ...jobProfit({ currency, labour, invoices: sent, costs }), invoices: sent.map(({ subtotal_cents: _s, tax_cents: _t, ...i }) => i) });
});
export default invoices;
