import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, csvCell, invoiceTotals, jobProfit, lineCents, localDate, rateCents, type BillingSettings, type Dashboard, type Expense, type ExpenseTotal, type InvoiceDetail, type InvoiceRow, type InvoiceSuggestion, type JobDetail, type JobProfit, type Overview, type Page, type ReceiptReading, type ReceiptSetup } from '@tradegrid/shared';
import { createWorkspace, financialLeaks, ORIGIN, register, send, setup } from './helpers';

const TZ = 'America/Toronto';
const today = localDate(Date.now(), TZ);
let t: Awaited<ReturnType<typeof setup>>;
type Person = Awaited<ReturnType<typeof register>>;
let manager: Person, worker: Person;
let people = 0;

beforeAll(async () => { t = await setup(); [manager, worker] = [await register(t.env, 'Max Manager'), await register(t.env, 'Wes Worker')]; });
afterAll(() => t?.close());

const customer = { name: 'Pat Example', companyName: 'Example Homes', email: 'pat@example.com', phone: '416-555-0100', notes: '', address: { line: '1 Test Street', city: 'Toronto', region: 'ON', postalCode: '' } };
const jobInput = { title: 'Fix the sink', customerId: null as string | null, newCustomer: customer as typeof customer | null, addressId: null, newAddress: null, category: '', description: 'Trap leaks', date: null as string | null, time: null as string | null, durationMinutes: 90, priority: 'normal', status: 'new_request', estimatedHours: null, actualHours: 0, assignees: [] as string[] };
const line = (o: object = {}) => ({ kind: 'charge', description: 'Work', quantity: 1, unitCents: 10_000, ...o });
const draft = (o: object = {}) => ({ work: 'Fixed it', notes: '', issueDate: today, dueDate: addDays(today, 30), items: [line()], discountCents: 0, discountRate: null, taxes: [], another: false, ...o });
const billing = { email: '', phone: '', address: '', taxNumber: '', labourRateCents: null as number | null, taxes: [] as { name: string; rate: number }[], termsDays: 30, notes: '', logo: null as string | null };

/** A business of its own for each test, so figures never depend on another test. */
async function shop() {
  const owner = await register(t.env, `Owner ${++people}`);
  const id = await createWorkspace(t.env, owner.cookie, { planId: 'essential' });
  const call = (path: string, body?: unknown, method?: string, who = owner) => send(t.env, `/workspaces/${id}${path}`, { cookie: who.cookie, body, method });
  const get = async <T>(path: string, who = owner) => { const res = await call(path, undefined, 'GET', who); expect(res.status, path).toBe(200); return await res.json() as T; };
  const made = async (path: string, body: unknown) => { const res = await call(path, body); expect(res.status, await res.clone().text()).toBe(201); return (await res.json() as { id: string }).id; };
  const refused = async (path: string, body?: unknown, method?: string) => { const res = await call(path, body, method); return [res.status, (await res.json() as { field?: string }).field]; };
  const job = (o: Partial<typeof jobInput> = {}) => made('/jobs', { ...jobInput, ...o });
  const invoice = async (jobId: string, o: object = {}) => made('/invoices', { ...draft(o), jobId });
  const detail = (invoiceId: string) => get<InvoiceDetail>(`/invoices/${invoiceId}`);
  const act = async (invoiceId: string, what: 'sent' | 'cancel') => call(`/invoices/${invoiceId}/${what}`, { version: (await detail(invoiceId)).invoice.version });
  const sent = async (jobId: string, o: object = {}) => { const i = await invoice(jobId, o); expect((await act(i, 'sent')).status).toBe(200); return i; };
  const pay = (invoiceId: string, amountCents: number, o: object = {}) => call(`/invoices/${invoiceId}/payments`, { amountCents, date: today, method: 'cash', note: '', ...o });
  const expense = (jobId: string, o: object = {}) => ({ jobId, category: 'other', description: 'Thing', supplier: '', date: today, amountCents: 1000, taxCents: 0, chargeCents: null, ...o });
  const overview = async (period = '30d') => (await get<Overview>(`/overview?period=${period}`)).money!;
  return { owner, id, call, get, made, refused, job, invoice, detail, act, sent, pay, expense, overview };
}
const join = (ws: string) => t.env.DB.batch([[manager.id, 'manager'], [worker.id, 'employee']].map(([user, role]) => t.env.DB.prepare('INSERT INTO memberships(id, workspace_id, user_id, role) VALUES (?, ?, ?, ?)').bind(`${ws}-${role}`, ws, user, role)));

describe('invoice arithmetic', () => {
  const totals = (o: object) => invoiceTotals({ items: [], discountCents: 0, discountRate: null, taxes: [], ...o });
  it('multiplies and rounds halves up to the cent, without floating point errors', () => {
    expect([lineCents(1.005, 1000), lineCents(0.333, 10_000), lineCents(2.5, 333), lineCents(3, 1450), lineCents(0.001, 499), lineCents(0.001, 500)]).toEqual([1005, 3330, 833, 4350, 0, 1]);
    expect(lineCents(0.1, 3) + lineCents(0.2, 3)).toBe(1); // 0.3 and 0.6 cents
    expect(lineCents(999_999.999, 1000)).toBe(999_999_999);
    expect([rateCents(50, 1000), rateCents(49, 1000), rateCents(1_000_000_000, 99_999)]).toEqual([1, 0, 999_990_000]);
  });
  it('takes the discount off before tax', () => {
    expect(totals({ items: [{ quantity: 2, unitCents: 5000 }, { quantity: 1, unitCents: 2500 }], discountRate: 10_000, taxes: [{ name: 'HST', rate: 13_000 }] })).toMatchObject({ itemsCents: 12_500, discountCents: 1250, subtotalCents: 11_250, taxCents: 1463, totalCents: 12_713 });
    expect(totals({ items: [{ quantity: 1, unitCents: 10_000 }], discountCents: 2500, taxes: [{ name: 'HST', rate: 13_000 }] })).toMatchObject({ subtotalCents: 7500, taxCents: 975, totalCents: 8475 });
  });
  it('works out each tax on the same amount, never one on top of the other', () => {
    const r = totals({ items: [{ quantity: 1, unitCents: 10_001 }], taxes: [{ name: 'GST', rate: 5000 }, { name: 'QST', rate: 9975 }] });
    expect(r.taxes.map(x => x.cents)).toEqual([500, 998]);
    expect(r.totalCents).toBe(11_499);
  });
  it('charges no tax unless one is given', () => { expect(totals({ items: [{ quantity: 1, unitCents: 999 }] })).toMatchObject({ taxCents: 0, totalCents: 999 }); });
});

describe('job profit', () => {
  const paid = { state: 'paid' as const, subtotal_cents: 100_000, tax_cents: 13_000, total_cents: 113_000, paid_cents: 113_000, currency: 'CAD' };
  const cost = (category: Expense['category'], amount_cents: number, o: object = {}) => ({ category, amount_cents, currency: 'CAD', unpriced: 0, ...o });
  const wages = (low: number, high = low) => ({ known: true as const, low_cents: low, high_cents: high, currency: 'CAD' });
  const run = (o: object) => jobProfit({ currency: 'CAD', invoices: [paid], costs: [cost('material', 20_000), cost('permit', 5000)], labour: wages(15_000), ...o });
  it('leaves collected tax out of the profit', () => {
    expect(run({})).toMatchObject({ revenue_cents: 100_000, tax_cents: 13_000, invoiced_cents: 113_000, received_cents: 113_000, outstanding_cents: 0, materials_cents: 20_000, other_cents: 5000, labour: { source: 'wages' }, profit: { low_cents: 60_000, high_cents: 60_000, low_margin: 60, high_margin: 60 }, gaps: [] });
  });
  it('gives a range when wages are a range, and uses what was really paid over an estimate', () => {
    expect(run({ labour: wages(10_000, 30_000) }).profit).toEqual({ low_cents: 45_000, high_cents: 65_000, low_margin: 45, high_margin: 65 });
    expect(run({ labour: wages(10_000, 30_000), costs: [cost('labor', 12_000)] })).toMatchObject({ labour: { source: 'recorded', low_cents: 12_000 }, profit: { low_cents: 88_000, high_cents: 88_000 } });
  });
  it.each<[string, object, string[]]>([
    ['nothing is invoiced', { invoices: [{ ...paid, state: 'draft' }] }, ['not_invoiced']],
    ['a material has no price', { costs: [cost('material', 0, { unpriced: 1 })] }, ['unpriced_materials']],
    ['no hours are entered', { labour: { known: false, reason: 'no_hours' } }, ['no_hours']],
    ['a wage is missing', { labour: { known: false, reason: 'missing_rate' } }, ['missing_rate']],
    ['a cost is in another currency', { costs: [cost('permit', 100, { currency: 'USD' })] }, ['currencies']],
    ['wages are in another currency', { labour: { ...wages(5), currency: 'USD' } }, ['currencies']],
  ])('gives no profit while %s', (_, o, gaps) => { expect(run(o)).toMatchObject({ profit: null, gaps }); });
  it('shows a loss as a loss, and no margin without revenue', () => {
    expect(run({ costs: [cost('material', 150_000)] }).profit).toMatchObject({ low_cents: -65_000, low_margin: -65 });
    expect(run({ invoices: [{ ...paid, subtotal_cents: 0, tax_cents: 0, total_cents: 0, paid_cents: 0 }] }).profit).toMatchObject({ low_margin: null });
  });
});

describe('invoices', () => {
  it('starts from the job: hours at the customer rate, customer prices, billed charges and the chosen taxes', async () => {
    const s = await shop();
    const jobId = await s.job({ actualHours: 1.5, assignees: [] });
    await s.made(`/jobs/${jobId}/materials`, { name: 'Tap', quantity: 2, unitCents: 4000, sellCents: 6500 });
    await s.made(`/jobs/${jobId}/materials`, { name: 'Washer', quantity: 3, unitCents: 111 });
    await s.made('/expenses', s.expense(jobId, { category: 'permit', description: 'City permit', amountCents: 5000, chargeCents: 5500 }));
    await s.made('/expenses', s.expense(jobId, { category: 'fuel', description: 'Fuel', amountCents: 2222 }));
    const before = await s.get<InvoiceSuggestion>(`/jobs/${jobId}/invoice-draft`);
    expect(before.draft.taxes).toEqual([]); // never guessed from where the business is
    expect(before.draft.items[0]).toMatchObject({ kind: 'labour', unitCents: null });
    expect((await s.call('/billing', { ...billing, labourRateCents: 9500, taxes: [{ name: 'HST', rate: 13_000 }], termsDays: 15, notes: 'Thank you' }, 'PUT')).status).toBe(200);
    const { draft: d, job, existing } = await s.get<InvoiceSuggestion>(`/jobs/${jobId}/invoice-draft`);
    expect([job.customer_name, existing, d.work, d.notes, d.issueDate, d.dueDate]).toEqual(['Pat Example', [], 'Fix the sink\nTrap leaks', 'Thank you', today, addDays(today, 15)]);
    expect(d.items).toEqual([
      { kind: 'labour', description: 'Labour: Fix the sink', quantity: 1.5, unitCents: 9500 }, { kind: 'material', description: 'Tap', quantity: 2, unitCents: 6500 },
      { kind: 'material', description: 'Washer', quantity: 3, unitCents: null }, // no customer price: the cost price is not used in its place
      { kind: 'charge', description: 'City permit', quantity: 1, unitCents: 5500 },
    ]);
    expect(d.taxes).toEqual([{ name: 'HST', rate: 13_000 }]);
    // The office's own costs and wages appear nowhere in what a customer could be shown.
    const text = JSON.stringify(d);
    for (const secret of ['"unitCents":4000', '"unitCents":111', '2222', 'Fuel']) expect(text).not.toContain(secret);
  });

  it('numbers invoices by itself, also when several are saved at once', async () => {
    const s = await shop();
    const jobs = await Promise.all([1, 2, 3, 4].map(() => s.job()));
    const ids = await Promise.all(jobs.map(j => s.invoice(j)));
    expect((await Promise.all(ids.map(s.detail))).map(d => d.invoice.number).sort()).toEqual(['INV-0001', 'INV-0002', 'INV-0003', 'INV-0004']);
    const other = await shop();
    expect((await other.detail(await other.invoice(await other.job()))).invoice.number).toBe('INV-0001');
    expect((await s.act(ids[3]!, 'cancel')).status).toBe(200);
    expect((await s.detail(await s.invoice(await s.job()))).invoice.number).toBe('INV-0005'); // a cancelled number is not given out again
  });

  it('refuses an accidental second invoice, also from a double click, and allows a deliberate one', async () => {
    const s = await shop();
    const jobId = await s.job({ actualHours: 1 });
    const both = await Promise.all([1, 2].map(() => s.call('/invoices', { ...draft(), jobId })));
    expect(both.map(r => r.status).sort()).toEqual([201, 409]);
    expect((await s.get<Page<InvoiceRow>>('/invoices')).total).toBe(1);
    expect(await s.refused('/invoices', { ...draft(), jobId })).toEqual([409, 'another']);
    const again = await s.get<InvoiceSuggestion>(`/jobs/${jobId}/invoice-draft`);
    expect([again.existing.map(i => i.number), again.draft.items]).toEqual([['INV-0001'], []]);
    await s.invoice(jobId, { another: true });
    const lone = await s.job();
    await s.act(await s.invoice(lone), 'cancel');
    await s.invoice(lone); // a cancelled invoice is not in the way
  });

  it('works out the totals itself and keeps the lines in order', async () => {
    const s = await shop();
    const id = await s.invoice(await s.job(), { items: [line({ kind: 'labour', description: 'Hours', quantity: 1.75, unitCents: 9999 }), line({ kind: 'material', description: 'Pipe', quantity: 0.333, unitCents: 1000 }), line({ description: 'Permit', unitCents: 5000 })], discountRate: 5000, taxes: [{ name: 'GST', rate: 5000 }, { name: 'QST', rate: 9975 }], totalCents: 1 });
    const d = await s.detail(id);
    expect(d.items.map(i => [i.kind, i.description, i.quantity])).toEqual([['labour', 'Hours', 1.75], ['material', 'Pipe', 0.333], ['charge', 'Permit', 1]]);
    // 17498 + 333 + 5000 = 22831, less 5% (1142) = 21689, GST 1084, QST 2163
    expect(d.invoice).toMatchObject({ state: 'draft', currency: 'CAD', discount_cents: 1142, discount_rate: 5000, subtotal_cents: 21_689, tax_cents: 3247, total_cents: 24_936, paid_cents: 0 });
  });
  it.each<[string, object, string]>([
    ['no lines', { items: [] }, 'items'], ['a line without words', { items: [line({ description: ' ' })] }, 'items.0.description'], ['a line without a price', { items: [line({ unitCents: null })] }, 'items.0.unitCents'], ['half a cent', { items: [line({ unitCents: 0.5 })] }, 'items.0.unitCents'],
    ['a negative price', { items: [line({ unitCents: -1 })] }, 'items.0.unitCents'], ['no quantity', { items: [line({ quantity: 0 })] }, 'items.0.quantity'], ['four decimals', { items: [line({ quantity: 1.0001 })] }, 'items.0.quantity'], ['a discount above the total', { discountCents: 10_001 }, 'discountCents'],
    ['a due date before the issue date', { dueDate: addDays(today, -1) }, 'dueDate'], ['an impossible date', { issueDate: '2027-02-30' }, 'issueDate'], ['a tax above 100%', { taxes: [{ name: 'X', rate: 100_001 }] }, 'taxes.0.rate'], ['a nameless tax', { taxes: [{ name: '', rate: 5000 }] }, 'taxes.0.name'],
    ['a total beyond the limit', { items: [line({ quantity: 1000, unitCents: 999_999_999 })] }, 'items'],
  ])('refuses %s', async (_, bad, field) => {
    const s = await shared();
    expect(await s.refused('/invoices', { ...draft(bad), jobId: s.jobId })).toEqual([400, field]);
  });
  let one: Promise<Awaited<ReturnType<typeof shop>> & { jobId: string }> | undefined;
  const shared = () => (one ??= shop().then(async s => ({ ...s, jobId: await s.job() })));

  it('edits a draft, stops two editors overwriting each other, and locks it once sent', async () => {
    const s = await shop();
    const id = await s.invoice(await s.job());
    const { another: _, ...body } = draft({ items: [line({ unitCents: 20_000 })] });
    expect((await s.call(`/invoices/${id}`, { ...body, version: 1 }, 'PUT')).status).toBe(200);
    expect((await s.call(`/invoices/${id}`, { ...body, version: 1 }, 'PUT')).status).toBe(409);
    expect((await s.call(`/invoices/${id}/sent`, { version: 1 })).status).toBe(409); // the owner must have seen what they mark as sent
    const before = await s.detail(id);
    expect([before.invoice.total_cents, before.items.length]).toEqual([20_000, 1]);
    expect((await s.act(id, 'sent')).status).toBe(200);
    expect((await s.detail(id)).invoice.state).toBe('sent');
    expect((await s.call(`/invoices/${id}`, { ...body, version: 3 }, 'PUT')).status).toBe(409);
    expect((await s.act(id, 'sent')).status).toBe(409);
  });
  it('keeps the names and addresses an invoice was sent with', async () => {
    const s = await shop();
    await s.call('/billing', { ...billing, phone: '416-555-0111', taxNumber: 'TEST 123' }, 'PUT');
    const jobId = await s.job();
    const id = await s.sent(jobId);
    const { from, to, invoice } = await s.detail(id);
    expect([from.name, from.phone, from.taxNumber, to.name, to.company, to.address]).toEqual(['Sample Plumbing Co', '416-555-0111', 'TEST 123', 'Pat Example', 'Example Homes', '1 Test Street, Toronto, ON']);
    await s.call('/billing', { ...billing, phone: '416-555-0199' }, 'PUT');
    await s.call(`/customers/${invoice.customer_id}`, { ...customer, name: 'Pat Renamed' }, 'PUT');
    expect(await s.detail(id)).toMatchObject({ from: { phone: '416-555-0111' }, to: { name: 'Pat Example' } });
    expect((await s.detail(await s.invoice(jobId, { another: true })))).toMatchObject({ from: { phone: '416-555-0199' }, to: { name: 'Pat Renamed' } }); // a draft follows
  });

  it('follows partial payments to paid, and back', async () => {
    const s = await shop();
    const id = await s.invoice(await s.job(), { items: [line({ unitCents: 10_000 })] });
    expect((await s.pay(id, 100)).status).toBe(409); // a draft is not owed
    await s.act(id, 'sent');
    expect((await s.pay(id, 4000)).status).toBe(201);
    expect((await s.detail(id)).invoice).toMatchObject({ state: 'partially_paid', paid_cents: 4000 });
    expect((await s.overview()).outstanding).toEqual({ count: 1, cents: 6000 });
    expect((await s.pay(id, 6001)).status).toBe(409);
    for (const [bad, field] of [[{ date: addDays(today, 1) }, 'date'], [{ method: 'gold' }, 'method'], [{ amountCents: 0 }, 'amountCents']] as const) expect(await s.refused(`/invoices/${id}/payments`, Object.assign({ amountCents: 5, date: today, method: 'cash', note: '' }, bad))).toEqual([400, field]);
    const race = await Promise.all([s.pay(id, 6000), s.pay(id, 6000)]);
    expect(race.map(r => r.status).sort()).toEqual([201, 409]);
    const done = await s.detail(id);
    expect([done.invoice.state, done.invoice.paid_cents, done.payments.map(p => [p.amount_cents, p.method, p.manual])]).toEqual(['paid', 10_000, [[4000, 'cash', 1], [6000, 'cash', 1]]]);
    expect((await s.overview()).outstanding).toEqual({ count: 0, cents: 0 });
    expect((await s.act(id, 'cancel')).status).toBe(422);
    for (const p of done.payments) expect((await s.call(`/invoices/${id}/payments/${p.id}`, undefined, 'DELETE')).status).toBe(200);
    expect((await s.detail(id)).invoice).toMatchObject({ state: 'sent', paid_cents: 0 });
    expect((await s.act(id, 'cancel')).status).toBe(200);
    expect((await s.detail(id)).invoice.state).toBe('cancelled');
    expect((await s.overview()).outstanding).toEqual({ count: 0, cents: 0 });
  });
  it('calls an invoice overdue only after its due date, while money is owed', async () => {
    const s = await shop();
    const old = { issueDate: addDays(today, -40), dueDate: addDays(today, -1) };
    const [late, dueToday, paid, unsent] = [await s.sent(await s.job(), old), await s.sent(await s.job(), { ...old, dueDate: today }), await s.sent(await s.job(), old), await s.invoice(await s.job(), old)];
    await s.pay(paid, 10_000); await s.pay(late, 1000);
    expect(await Promise.all([late, dueToday, paid, unsent].map(async i => (await s.detail(i)).invoice.state))).toEqual(['overdue', 'sent', 'paid', 'draft']);
    expect((await s.get<Page<InvoiceRow>>('/invoices?state=overdue')).items.map(i => i.id)).toEqual([late]);
    expect((await s.get<Page<InvoiceRow>>('/invoices?state=open')).total).toBe(2);
    expect(await s.overview()).toMatchObject({ overdue: { count: 1, cents: 9000 }, outstanding: { count: 2, cents: 19_000 } });
    expect((await s.call('/invoices?state=lost', undefined, 'GET')).status).toBe(400);
  });
  it('keeps the currency an invoice was made in', async () => {
    const s = await shop();
    const id = await s.sent(await s.job());
    await t.env.DB.prepare("UPDATE workspaces SET currency = 'USD' WHERE id = ?").bind(s.id).run();
    await s.pay(id, 10_000);
    expect((await s.detail(id)).invoice).toMatchObject({ currency: 'CAD', state: 'paid' });
    expect((await s.detail(await s.invoice(await s.job()))).invoice.currency).toBe('USD');
    expect(await s.overview()).toMatchObject({ currency: 'USD', revenue: 0, otherCurrencies: true });
  });
  it('saves billing details, checks a logo by its content, and drops a customer rate from another currency', async () => {
    const s = await shop();
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 6, 71, 80, 83, 33, 0xff, 0xc0, 0, 11, 8, 0, 1, 0, 1, 1, 1, 0x11, 0, 0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0, 1, 0xff, 0xd9]).toString('base64');
    expect((await s.call('/billing', { ...billing, email: 'Office@Example.com', labourRateCents: 9500, logo: jpeg }, 'PUT')).status).toBe(200);
    const saved = await s.get<BillingSettings>('/billing');
    expect(saved).toMatchObject({ email: 'office@example.com', labourRateCents: 9500, labourRateCurrency: 'CAD' });
    expect(Buffer.from(saved.logo!, 'base64').includes('GPS!')).toBe(false); // hidden details are stripped
    for (const [bad, field] of [[{ logo: Buffer.from('<svg onload=alert(1)>').toString('base64') }, 'logo'], [{ logo: 'data:text/html,x' }, 'logo'], [{ email: 'nope' }, 'email'], [{ termsDays: 366 }, 'termsDays'], [{ labourRateCents: -5 }, 'labourRateCents']] as const) expect(await s.refused('/billing', { ...billing, ...bad }, 'PUT')).toEqual([400, field]);
    const jobId = await s.job({ actualHours: 1 });
    await t.env.DB.prepare("UPDATE workspaces SET currency = 'USD' WHERE id = ?").bind(s.id).run();
    expect((await s.get<InvoiceSuggestion>(`/jobs/${jobId}/invoice-draft`))).toMatchObject({ labourRateSet: false, draft: { items: [{ unitCents: null }] } });
  });
});

describe('expenses', () => {
  type Listed = Page<Expense> & { totals: ExpenseTotal[] };
  it('are added with a supplier, date and tax, edited, filtered and totalled', async () => {
    const s = await shop();
    const jobId = await s.job();
    const fuel = await s.made('/expenses', s.expense(jobId, { category: 'fuel', description: 'Van', supplier: 'Gas Bar', amountCents: 6386, taxCents: 735, date: addDays(today, -10) }));
    await s.made('/expenses', s.expense(jobId, { category: 'subcontractor', description: 'Electrician', amountCents: 30_000 }));
    const list = (query = '') => s.get<Listed>(`/expenses${query}`);
    expect((await list('?category=fuel')).items).toMatchObject([{ id: fuel, category: 'fuel', supplier: 'Gas Bar', amount_cents: 6386, tax_cents: 735, currency: 'CAD', receipt: 0, sample: 0 }]);
    expect((await list('?q=gas')).items).toHaveLength(1);
    expect(await list(`?from=${addDays(today, -1)}`)).toMatchObject({ total: 1, totals: [{ currency: 'CAD', cents: 30_000 }] });
    expect(await list(`?from=${addDays(today, -10)}&to=${addDays(today, -10)}`)).toMatchObject({ total: 1, totals: [{ cents: 6386, tax_cents: 735 }] });
    expect((await list()).totals).toEqual([{ currency: 'CAD', cents: 36_386, tax_cents: 735 }]);
    expect((await s.overview('7d')).expenses).toBe(30_000);
    expect((await s.call(`/expenses/${fuel}`, s.expense(jobId, { category: 'equipment', description: 'Rental', amountCents: 7000, taxCents: 100, date: today }), 'PUT')).status).toBe(200);
    expect(await s.overview('7d')).toMatchObject({ expenses: 37_000, byCategory: [{ category: 'subcontractor', cents: 30_000 }, { category: 'equipment', cents: 7000 }] });
    expect((await s.get<JobDetail>(`/jobs/${jobId}`)).activity.map(a => a.action)).toContain('expense.updated');
    for (const [bad, field] of [[{ taxCents: 1001 }, 'taxCents'], [{ date: addDays(today, 1) }, 'date'], [{ category: 'party' }, 'category'], [{ jobId: 'nope' }, 'jobId'], [{ amountCents: 0 }, 'amountCents']] as const) {
      expect(await s.refused('/expenses', s.expense(jobId, bad))).toEqual([400, field]);
      expect(await s.refused(`/expenses/${fuel}`, s.expense(jobId, bad), 'PUT')).toEqual([400, field]);
    }
    expect((await s.call('/expenses?from=soon', undefined, 'GET')).status).toBe(400);
  });
  it('never count one material purchase twice', async () => {
    const s = await shop();
    const jobId = await s.job();
    const costs = async () => (await s.get<JobDetail>(`/jobs/${jobId}`)).costs!.map(k => [k.description, k.amount_cents]);
    // Written down on site without a price, then the receipt arrives: the same row gets the price.
    const pipe = await s.made(`/jobs/${jobId}/materials`, { name: 'Pipe', quantity: 3 });
    expect(await s.made('/expenses', { ...s.expense(jobId, { category: 'material', description: 'x', supplier: 'Pipe Supply', amountCents: 10_000 }), materialId: pipe })).toBe(pipe);
    expect(await costs()).toEqual([['Pipe', 10_000]]);
    // Renaming it must not turn 3 x 33.33 into 99.99.
    await s.call(`/jobs/${jobId}/materials/${pipe}`, { name: 'Copper pipe', quantity: 3 }, 'PUT');
    expect(await costs()).toEqual([['Copper pipe', 10_000]]);
    expect(await s.refused('/expenses', s.expense(jobId, { category: 'material', amountCents: 10_000 }))).toEqual([409, 'duplicate']);
    expect(await s.refused('/expenses', { ...s.expense(jobId, { category: 'material' }), materialId: pipe })).toEqual([400, 'materialId']); // it has a price already
    await s.made('/expenses', { ...s.expense(jobId, { category: 'material', amountCents: 10_000 }), confirmed: true });
    // A material bought as an expense is on the job's own list too, and in the totals once.
    const bought = await s.made('/expenses', s.expense(jobId, { category: 'material', description: 'Glue', amountCents: 500 }));
    expect((await s.get<JobDetail>(`/jobs/${jobId}`)).materials.find(m => m.id === bought)).toMatchObject({ name: 'Glue', quantity: 1, unit_cents: 500 });
    expect((await s.overview()).expenses).toBe(20_500);
    await s.made('/expenses', s.expense(jobId, { supplier: 'Gas Bar', category: 'fuel', amountCents: 6000 }));
    expect(await s.refused('/expenses', s.expense(jobId, { supplier: 'GAS BAR', category: 'fuel', amountCents: 6000 }))).toEqual([409, 'duplicate']);
    await s.made('/expenses', s.expense(jobId, { supplier: 'Gas Bar', category: 'fuel', amountCents: 6000, date: addDays(today, -1) }));
  });
  it('keep a receipt picture for the owner alone, and erase it with the expense', async () => {
    const s = await shop();
    await join(s.id);
    const id = await s.made('/expenses', s.expense(await s.job({ assignees: [`${s.id}-employee`] })));
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, 0, 1, 0, 1, 1, 1, 0x11, 0, 0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0, 1, 0xff, 0xd9]);
    const app = (await import('../src/index')).default;
    const put = (bytes: BodyInit, who = s.owner) => app.request(`/api/v1/workspaces/${s.id}/expenses/${id}/receipt`, { method: 'PUT', headers: { Origin: ORIGIN, Cookie: who.cookie, 'Content-Type': 'image/jpeg' }, body: bytes }, t.env);
    expect((await put('not a picture')).status).toBe(400);
    expect((await put(jpeg, manager)).status).toBe(403);
    expect((await put(jpeg)).status).toBe(200);
    const stored = () => t.env.PHOTOS!.list({ prefix: `${s.id}/receipt-` }).then(l => l.objects.length);
    expect((await put(jpeg)).status).toBe(200); // a second one replaces the first
    expect(await stored()).toBe(1);
    expect((await s.get<Listed>('/expenses')).items[0]!.receipt).toBe(1);
    const picture = await s.call(`/expenses/${id}/receipt`, undefined, 'GET');
    expect([picture.status, picture.headers.get('Content-Type'), (await picture.arrayBuffer()).byteLength]).toEqual([200, 'image/jpeg', jpeg.length]);
    for (const who of [manager, worker]) expect((await s.call(`/expenses/${id}/receipt`, undefined, 'GET', who)).status).toBe(403);
    expect((await s.get<Page<unknown>>('/photos')).total).toBe(0);
    const { file } = (await t.env.DB.prepare('SELECT receipt_file_id AS file FROM job_costs WHERE id = ?').bind(id).first<{ file: string }>())!;
    expect((await s.call(`/photos/${file}/content`, undefined, 'GET')).status).toBe(404);
    const without = await app.request(`/api/v1/workspaces/${s.id}/expenses/${id}/receipt`, { method: 'PUT', headers: { Origin: ORIGIN, Cookie: s.owner.cookie }, body: jpeg }, { ...t.env, PHOTOS: undefined });
    expect(without.status).toBe(503);
    expect((await s.call(`/expenses/${id}`, undefined, 'DELETE')).status).toBe(200);
    expect(await stored()).toBe(0);
  });
  it('are exported safely', async () => {
    const s = await shop();
    const jobId = await s.job();
    await s.made('/expenses', s.expense(jobId, { description: '=HYPERLINK("http://x")', supplier: 'A, "B"', amountCents: 123_456 }));
    await s.sent(jobId);
    const res = await s.call('/exports/expenses', undefined, 'GET');
    expect([res.headers.get('Content-Type'), res.headers.get('Content-Disposition')]).toEqual(['text/csv; charset=utf-8', `attachment; filename="expenses-${today}.csv"`]);
    expect((await res.text()).split('\r\n')[1]).toBe(`${today},other,"A, ""B""","'=HYPERLINK(""http://x"")",Fix the sink,1234.56,0.00,CAD,`);
    expect((await (await s.call('/exports/invoices?state=sent', undefined, 'GET')).text()).split('\r\n')[1]).toBe(`INV-0001,sent,${today},${addDays(today, 30)},Pat Example,Fix the sink,100.00,0.00,100.00,0.00,100.00,CAD,`);
    expect(['+1', '-1', '@x', '\tx', 'ok', null, -5].map(csvCell)).toEqual(["'+1", "'-1", "'@x", "'\tx", 'ok', '', '-5']);
  });
});

describe('receipt reading demonstration', () => {
  it('says it is simulated, saves nothing and uses no credits', async () => {
    const s = await shop();
    const jobId = await s.job();
    const credits = async () => (await s.get<Dashboard>('/dashboard')).credits;
    const before = await credits();
    const setupInfo = await s.get<ReceiptSetup>('/receipts/setup');
    expect([setupInfo.reader, setupInfo.papers.length]).toEqual([{ simulated: true }, 3]);
    for (const p of setupInfo.papers) {
      const reading = await (await s.call('/receipts/read', { paperId: p.id })).json() as ReceiptReading;
      expect([reading.supplier, reading.date]).toEqual([p.heading, p.date]);
      const right = reading.items.reduce((n, i) => n + i.cents, 0) + reading.taxCents === reading.totalCents;
      expect(right).toBe(!reading.unsure.includes('totalCents')); // the one it misreads is the one it doubts
    }
    expect((await s.call('/receipts/read', { paperId: 'mine' })).status).toBe(404);
    expect(await credits()).toEqual(before);
    expect((await s.get<Page<Expense>>('/expenses')).total).toBe(0);
    // What comes from a made-up receipt stays marked as a sample, in the list and on the dashboard.
    await s.made('/expenses', { ...s.expense(jobId, { category: 'fuel' }), paperId: 'fuel' });
    expect((await s.get<Page<Expense>>('/expenses')).items[0]!.sample).toBe(1);
    expect((await s.get<Overview>('/overview')).hasSample).toBe(true);
  });
  it('does not exist outside staging and localhost', async () => {
    const s = await shop();
    const live = { ...t.env, APP_ORIGIN: 'https://tradegrid.example', AUTH_MODE: 'oidc' as const };
    const res = await send(live, `/workspaces/${s.id}/receipts/setup`, { cookie: s.owner.cookie });
    if (res.status === 200) expect(await res.json()).toMatchObject({ reader: null, papers: [] }); else expect(res.status).toBe(401);
    const { providersOf } = await import('../src/providers');
    expect(Object.values(providersOf(live))).toEqual(Array(6).fill(null)); // receipts and every other AI service
  });
});

describe('job profitability and dashboard', () => {
  it('moves each figure only when its own record changes', async () => {
    const s = await shop();
    const jobId = await s.job({ status: 'completed', actualHours: 2 });
    const profit = () => s.get<JobProfit>(`/jobs/${jobId}/profit`);
    expect(await profit()).toMatchObject({ profit: null, gaps: ['not_invoiced', 'nobody'] });
    const id = await s.invoice(jobId, { items: [line({ unitCents: 50_000 })], taxes: [{ name: 'HST', rate: 13_000 }] });
    expect(await s.overview()).toMatchObject({ invoiced: 0, revenue: 0, outstanding: { count: 0 } });
    expect(await profit()).toMatchObject({ revenue_cents: 0, drafts: 1 });
    await s.act(id, 'sent');
    expect(await s.overview()).toMatchObject({ invoiced: 56_500, revenue: 0, expenses: 0, outstanding: { count: 1, cents: 56_500 } });
    await s.pay(id, 20_000);
    expect(await s.overview()).toMatchObject({ invoiced: 56_500, revenue: 20_000, expenses: 0, outstanding: { count: 1, cents: 36_500 } });
    await s.made('/expenses', s.expense(jobId, { category: 'labor', description: 'Helper', amountCents: 12_000 }));
    await s.made('/expenses', s.expense(jobId, { category: 'permit', amountCents: 3000 }));
    expect(await s.overview()).toMatchObject({ revenue: 20_000, expenses: 15_000, outstanding: { cents: 36_500 } });
    expect(await profit()).toMatchObject({ revenue_cents: 50_000, tax_cents: 6500, invoiced_cents: 56_500, received_cents: 20_000, outstanding_cents: 36_500, labour: { source: 'recorded', low_cents: 12_000 }, other_cents: 3000, profit: { low_cents: 35_000, high_cents: 35_000, low_margin: 70 }, gaps: [] });
    const material = await s.made(`/jobs/${jobId}/materials`, { name: 'Trap', quantity: 1 });
    expect(await profit()).toMatchObject({ profit: null, unpriced: 1, gaps: ['unpriced_materials'] });
    await s.call(`/jobs/${jobId}/materials/${material}`, { name: 'Trap', quantity: 1, unitCents: 1000 }, 'PUT');
    expect((await profit()).profit).toMatchObject({ low_cents: 34_000 });
  });
  it('counts payments and invoices in the period they belong to', async () => {
    const s = await shop();
    const id = await s.sent(await s.job(), { issueDate: addDays(today, -20), dueDate: today });
    await s.pay(id, 2500, { date: addDays(today, -8) });
    await s.pay(id, 1500);
    expect(await s.overview('7d')).toMatchObject({ invoiced: 0, revenue: 1500 });
    expect(await s.overview('30d')).toMatchObject({ invoiced: 10_000, revenue: 4000 });
    expect((await s.overview('today')).revenue).toBe(1500);
  });
});

describe('financial privacy', () => {
  it('keeps every financial record with the owner', async () => {
    const s = await shop();
    await join(s.id);
    const jobId = await s.job({ title: 'Repair', assignees: [`${s.id}-employee`, `${s.id}-manager`] });
    await s.call('/billing', { ...billing, labourRateCents: 7777 }, 'PUT');
    const materialId = await s.made(`/jobs/${jobId}/materials`, { name: 'Tap', quantity: 1, unitCents: 7778, sellCents: 7779 });
    const expenseId = await s.made('/expenses', s.expense(jobId, { amountCents: 7780, taxCents: 7001, supplier: 'Shop' }));
    const invoiceId = await s.sent(jobId, { items: [line({ unitCents: 7781 })] });
    await s.pay(invoiceId, 7782 - 5000);
    const PRIVATE = [7777, 7778, 7779, 7780, 7001, 7781, 2782].flatMap(n => [n, n / 100]);
    const [payment] = (await s.detail(invoiceId)).payments;
    const reads = ['/invoices', `/invoices/${invoiceId}`, '/expenses', `/expenses/${expenseId}/receipt`, '/billing', '/exports/invoices', '/exports/expenses', '/receipts/setup', '/financials', `/jobs/${jobId}/profit`, `/jobs/${jobId}/invoice-draft`];
    const writes: [string, string][] = [['/invoices', 'POST'], [`/invoices/${invoiceId}`, 'PUT'], [`/invoices/${invoiceId}/sent`, 'POST'], [`/invoices/${invoiceId}/cancel`, 'POST'], [`/invoices/${invoiceId}/payments`, 'POST'], [`/invoices/${invoiceId}/payments/${payment!.id}`, 'DELETE'], ['/billing', 'PUT'], ['/expenses', 'POST'], [`/expenses/${expenseId}`, 'PUT'], [`/expenses/${expenseId}`, 'DELETE'], [`/expenses/${expenseId}/receipt`, 'PUT'], ['/receipts/read', 'POST']];
    const allowed = ['/jobs', `/jobs/${jobId}`, '/overview', '/overview?period=today', '/search?q=repair', '/search?q=INV-0001', '/dashboard', '/notifications', '/my-day', '/photos'];
    for (const who of [manager, worker]) {
      for (const path of reads) { const res = await s.call(path, undefined, 'GET', who); expect(res.status, path).toBe(403); expect(financialLeaks(await res.json(), PRIVATE), path).toEqual([]); }
      for (const [path, method] of writes) expect((await s.call(path, method === 'DELETE' ? undefined : {}, method, who)).status, `${method} ${path}`).toBe(403);
      for (const path of allowed) expect(financialLeaks(await s.get(path, who), PRIVATE), path).toEqual([]);
      const seen = await s.get<JobDetail>(`/jobs/${jobId}`, who);
      expect(seen.materials).toEqual([{ id: materialId, name: 'Tap', quantity: 1 }]);
      expect(seen.activity.map(a => a.action).filter(a => /^(invoice|payment|expense|billing|wage)/.test(a))).toEqual([]);
      expect((await s.call(`/jobs/${jobId}/materials/${materialId}`, { name: 'Tap', quantity: 1, sellCents: 1 }, 'PUT', who)).status).toBe(403);
    }
    expect((await s.get<{ activity: { action: string }[] }>('/overview', manager)).activity.some(a => /invoice|payment|billing/.test(a.action))).toBe(false);
    // The same check does find them in the owner's answers.
    const mine = await s.get<JobDetail>(`/jobs/${jobId}`);
    expect(mine.activity.map(a => a.action)).toEqual(expect.arrayContaining(['invoice.created', 'invoice.sent', 'payment.recorded', 'expense.added']));
    expect(financialLeaks(mine, PRIVATE)).not.toEqual([]);
    expect(financialLeaks(await s.get('/billing'), PRIVATE)).not.toEqual([]);
  });
  it('keeps businesses apart', async () => {
    const [a, b] = [await shop(), await shop()];
    const jobId = await a.job();
    const invoiceId = await a.sent(jobId);
    const expenseId = await a.made('/expenses', a.expense(jobId));
    await a.pay(invoiceId, 1);
    const [payment] = (await a.detail(invoiceId)).payments;
    const own = await b.sent(await b.job());
    for (const [path, body, method] of [[`/invoices/${invoiceId}`, undefined, 'GET'], [`/invoices/${invoiceId}/cancel`, { version: 2 }, 'POST'], [`/invoices/${invoiceId}/payments`, { amountCents: 1, date: today, method: 'cash', note: '' }, 'POST'], [`/invoices/${own}/payments/${payment!.id}`, undefined, 'DELETE'], [`/expenses/${expenseId}`, b.expense(await b.job()), 'PUT'], [`/expenses/${expenseId}`, undefined, 'DELETE'], [`/expenses/${expenseId}/receipt`, undefined, 'GET'], [`/jobs/${jobId}/profit`, undefined, 'GET'], [`/jobs/${jobId}/invoice-draft`, undefined, 'GET'], ['/invoices', { ...draft(), jobId }, 'POST']] as const) expect((await b.call(path, body, method)).status, `${method} ${path}`).toBe(404);
    expect((await b.call('/expenses', b.expense(jobId))).status).toBe(400);
    expect((await b.get<Page<InvoiceRow>>('/invoices')).items.map(i => i.id)).toEqual([own]);
    expect((await b.get<Page<Expense>>('/expenses')).total).toBe(0);
    for (const path of ['/invoices', '/billing', '/exports/expenses']) expect((await a.call(path, undefined, 'GET', b.owner)).status).toBe(404);
    expect((await a.detail(invoiceId)).payments).toHaveLength(1);
  });
});

describe('sample invoices', () => {
  it('add up, and leave with everything tried out on them', async () => {
    const s = await shop();
    expect((await s.call('/sample-data', {})).status).toBe(201);
    const { items } = await s.get<Page<InvoiceRow>>('/invoices');
    expect(items.map(i => i.state).sort()).toEqual(['overdue', 'paid', 'paid', 'paid', 'sent']);
    for (const i of items) {
      const d = await s.detail(i.id);
      expect(invoiceTotals({ items: d.items, taxes: d.taxes, discountCents: d.invoice.discount_cents, discountRate: null }).totalCents, i.number).toBe(d.invoice.total_cents);
    }
    const late = items.find(i => i.state === 'overdue')!;
    expect((await s.pay(late.id, 100)).status).toBe(201);
    expect((await s.get<JobProfit>(`/jobs/${items.find(i => i.number === 'SAMPLE-6')!.job_id}/profit`)).profit).not.toBeNull();
    const own = await s.sent(`sample-${s.id}-job-1`);
    expect(await (await s.call('/sample-data', undefined, 'DELETE')).json()).toEqual({ keptJobs: 1, keptCustomers: 1 });
    expect((await s.get<Page<InvoiceRow>>('/invoices')).items.map(i => i.id)).toEqual([own]);
    expect(await t.env.DB.prepare('SELECT COUNT(*) AS n FROM payments WHERE workspace_id = ?').bind(s.id).first('n')).toBe(0);
  });
});
