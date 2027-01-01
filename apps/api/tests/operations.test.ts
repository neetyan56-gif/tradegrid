import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, localDate, toInstant, weekStart, type CustomerDetail, type CustomerRow, type Dashboard, type InvoiceRow, type JobDetail, type JobRow, type Notice, type Overview, type Page, type SearchResults, type TeamMember } from '@tradegrid/shared';
import { sampleDataAllowed } from '../src/sample';
import { createWorkspace, financialLeaks, register, send, setup } from './helpers';

const TZ = 'America/Toronto';
let t: Awaited<ReturnType<typeof setup>>;
let owner: Awaited<ReturnType<typeof register>>, manager: typeof owner, worker: typeof owner, outsider: typeof owner;
let id: string, otherId: string;
const today = localDate(Date.now(), TZ);
const address = { line: '1 Test Street', city: 'Toronto', region: 'ON', postalCode: '' };
const customer = { name: 'Pat Example', companyName: 'Example Homes', email: 'Pat@Example.com', phone: '416-555-0100', notes: 'Rings twice', address };
const job = { title: 'Fix the sink', customerId: null as string | null, newCustomer: null as typeof customer | null, addressId: null as string | null, newAddress: null as typeof address | null, category: 'Repair', description: 'Leaks', date: null as string | null, time: null as string | null, durationMinutes: 90, priority: 'normal', status: 'new_request', estimatedHours: 2 as number | null, actualHours: 0, assignees: [] as string[] };

beforeAll(async () => {
  t = await setup();
  [owner, manager, worker, outsider] = [await register(t.env, 'Olivia Owner'), await register(t.env, 'Max Manager'), await register(t.env, 'Wes Worker'), await register(t.env, 'Other Owner')];
  id = await createWorkspace(t.env, owner.cookie, { planId: 'essential', featureIds: ['invoice'] });
  otherId = await createWorkspace(t.env, outsider.cookie, { name: 'Other Business' });
  await t.env.DB.batch([['mm', manager.id, 'manager'], ['mw', worker.id, 'employee']].map(([m, user, role]) => t.env.DB.prepare('INSERT INTO memberships(id, workspace_id, user_id, role) VALUES (?, ?, ?, ?)').bind(m, id, user, role)));
});
afterAll(() => t?.close());

const call = (who: { cookie: string }, path: string, body?: unknown, method?: string, ws = id) => send(t.env, `/workspaces/${ws}${path}`, { cookie: who.cookie, body, method });
const get = async <T>(who: { cookie: string }, path: string, ws = id) => { const res = await call(who, path, undefined, 'GET', ws); expect(res.status, path).toBe(200); return await res.json() as T; };
const made = async (path: string, body: unknown, who = owner, ws = id) => { const res = await call(who, path, body, 'POST', ws); expect(res.status, await res.clone().text()).toBe(201); return (await res.json() as { id: string }).id; };
const makeJob = (overrides: Partial<typeof job> = {}, who = owner) => made('/jobs', { ...job, newCustomer: overrides.customerId ? null : { ...customer, name: 'Walk-in' }, ...overrides }, who);
const detail = (jobId: string, who = owner) => get<JobDetail>(who, `/jobs/${jobId}`);
const edit = async (jobId: string, changes: Partial<typeof job>, who = owner) => { const { job: j } = await detail(jobId); return call(who, `/jobs/${jobId}`, { ...job, customerId: j.customer_id, addressId: j.address_id, title: j.title, status: j.status, version: j.version, ...changes }, 'PUT'); };

describe('time zones', () => {
  it('turns business-local times into instants across daylight saving', () => {
    expect(toInstant('2027-01-15', '09:00', TZ)).toBe('2027-01-15T14:00:00.000Z');
    expect(toInstant('2027-07-15', '09:00', TZ)).toBe('2027-07-15T13:00:00.000Z');
    expect(toInstant('2027-03-14', '02:30', TZ)).toBe('2027-03-14T07:30:00.000Z'); // skipped hour: 03:30 on the clock
    expect(toInstant('2027-11-07', '00:00', TZ)).toBe('2027-11-07T04:00:00.000Z');
    expect(toInstant('2027-01-15', '00:00', 'Asia/Kolkata')).toBe('2027-01-14T18:30:00.000Z');
    expect(localDate(Date.parse('2027-01-15T04:59:00Z'), TZ)).toBe('2027-01-14');
    expect([weekStart('2027-01-03'), weekStart('2027-01-04')]).toEqual(['2026-12-28', '2027-01-04']);
  });
});

describe('customers', () => {
  it('refuses a save on top of someone else’s change, also when both arrive at once', async () => {
    const customerId = await made('/customers', customer);
    const read = async () => (await get<CustomerDetail>(owner, `/customers/${customerId}`)).customer;
    const save = (name: string, updatedAt: string | null) => call(owner, `/customers/${customerId}`, { ...customer, name, updatedAt }, 'PUT');
    const { updated_at: first } = await read();
    expect((await Promise.all([save('One', first), save('Two', first)])).map(r => r.status).sort()).toEqual([200, 409]);
    const { name, updated_at: second } = await read();
    expect((await save('Late', first)).status).toBe(409);
    expect((await read()).name).toBe(name);
    expect((await save('In order', second)).status).toBe(200);
  });
  it('creates, finds and updates a customer, and keeps the address of past jobs', async () => {
    const customerId = await made('/customers', customer);
    const jobId = await makeJob({ customerId, addressId: (await get<CustomerDetail>(owner, `/customers/${customerId}`)).customer.primary_address_id });
    expect((await call(owner, `/customers/${customerId}`, { ...customer, name: 'Pat Renamed', address: { ...address, line: '2 New Street' } }, 'PUT')).status).toBe(200);
    const saved = await get<CustomerDetail>(owner, `/customers/${customerId}`);
    expect(saved.customer).toMatchObject({ name: 'Pat Renamed', company_name: 'Example Homes', email: 'pat@example.com', notes: 'Rings twice' });
    expect(saved.addresses.map(a => a.address_line)).toEqual(['1 Test Street', '2 New Street']);
    expect(saved.addresses.find(a => a.id === saved.customer.primary_address_id)!.address_line).toBe('2 New Street');
    expect(saved.jobs.map(j => [j.id, j.address])).toEqual([[jobId, '1 Test Street, Toronto, ON']]);
    for (const q of ['renamed', 'example homes', '555-0100', 'new street']) expect((await get<Page<CustomerRow>>(owner, `/customers?q=${encodeURIComponent(q)}`)).items.map(c => c.id), q).toContain(customerId);
    expect((await get<Page<CustomerRow>>(owner, '/customers?q=%25')).total).toBe(0); // % is a character, not "anything"
  });
  it.each([['name', { name: ' ' }], ['email', { email: 'nope' }], ['phone', { phone: '<b>' }], ['address.line', { address: { ...address, line: '' } }]])('refuses a bad %s and names the field', async (field, bad) => {
    const res = await call(owner, '/customers', { ...customer, ...bad });
    expect([res.status, (await res.json() as { field: string }).field]).toEqual([400, field]);
  });
});

describe('jobs', () => {
  it('creates a job with a new customer in one step, numbered per business', async () => {
    const first = await detail(await makeJob());
    const second = await detail(await makeJob({ date: '2027-01-15', time: '09:00', status: 'scheduled', priority: 'high' }));
    expect(second.job.number).toBe(first.job.number! + 1);
    expect(first.job).toMatchObject({ status: 'new_request', customer_name: 'Walk-in', address: '1 Test Street, Toronto, ON', estimated_labor_minutes: 120, scheduled_start: null, sample: 0 });
    expect(second.job).toMatchObject({ status: 'scheduled', priority: 'high', scheduled_start: '2027-01-15T14:00:00.000Z', scheduled_end: '2027-01-15T15:30:00.000Z' });
    const other = await made('/jobs', { ...job, newCustomer: customer }, outsider, otherId);
    expect((await get<JobDetail>(outsider, `/jobs/${other}`, otherId)).job.number).toBe(1);
  });
  it.each([
    ['title', { title: '' }], ['date', { status: 'scheduled' }], ['time', { date: '2027-01-15' }], ['date', { date: '2027-02-30', time: '09:00' }], ['time', { date: '2027-01-15', time: '25:00' }], ['customerId', { newCustomer: null }],
    ['status', { status: 'arrived' }], ['priority', { priority: 'x' }], ['actualHours', { actualHours: -1 }], ['assignees', { assignees: ['nobody'] }], ['newCustomer.name', { newCustomer: { ...customer, name: '' } }],
  ])('refuses a bad %s and saves nothing', async (field, bad) => {
    const before = (await get<Page<JobRow>>(owner, '/jobs')).total;
    const res = await call(owner, '/jobs', { ...job, newCustomer: customer, ...bad });
    expect([res.status, (await res.json() as { field: string }).field]).toEqual([400, field]);
    expect((await get<Page<JobRow>>(owner, '/jobs')).total).toBe(before);
  });
  it('edits and reschedules, and refuses to overwrite a newer version', async () => {
    const jobId = await makeJob({ assignees: ['mw'] });
    const stale = (await detail(jobId)).job;
    expect((await edit(jobId, { title: 'Replace the sink', date: '2027-02-01', time: '13:15', status: 'scheduled', actualHours: 1.5, assignees: ['mm'] })).status).toBe(200);
    const after = await detail(jobId);
    expect(after.job).toMatchObject({ title: 'Replace the sink', scheduled_start: '2027-02-01T18:15:00.000Z', total_labor_minutes: 90, assignees: 'Max Manager' });
    expect(after.activity.map(a => a.action)).toEqual(expect.arrayContaining(['job.created', 'job.scheduled', 'job.status']));
    expect((await call(owner, `/jobs/${jobId}`, { ...job, customerId: stale.customer_id, version: stale.version }, 'PUT')).status).toBe(409);
    expect((await detail(jobId)).job.title).toBe('Replace the sink');
  });
  it('keeps only the first of two saves made at the same moment', async () => {
    const jobId = await makeJob();
    const people: Record<string, string> = { A: 'mw', B: 'mm' };
    for (let round = 0; round < 5; round++) {
      const { job: j } = await detail(jobId);
      const save = async (who: string) => ({ who, status: (await call(owner, `/jobs/${jobId}`, { ...job, customerId: j.customer_id, version: j.version, title: `${who} ${round}`, newAddress: { ...address, line: `${who} ${round} Race Street` }, assignees: [people[who]] }, 'PUT')).status });
      const saves = await Promise.all([save('A'), save('B')]);
      expect(saves.map(s => s.status).sort()).toEqual([200, 409]);
      const winner = saves.find(s => s.status === 200)!.who;
      const after = await detail(jobId);
      expect(after.job).toMatchObject({ title: `${winner} ${round}`, version: j.version + 1 });
      expect(after.team.map(m => m.id)).toEqual([people[winner]]);
      expect(after.activity.filter(a => a.action === 'job.updated')).toHaveLength(round + 1);
    }
    // Nothing of the refused saves is left behind.
    expect((await t.env.DB.prepare("SELECT COUNT(*) AS n FROM customer_addresses WHERE address_line LIKE '%Race Street'").first<{ n: number }>())!.n).toBe(5);
  });
  it('moves through every status, keeping New request and On hold apart from Scheduled', async () => {
    const jobId = await makeJob();
    expect((await call(owner, `/jobs/${jobId}/status`, { status: 'scheduled' })).status).toBe(400); // no date yet
    for (const status of ['in_progress', 'on_hold', 'completed', 'cancelled', 'new_request']) {
      expect((await call(owner, `/jobs/${jobId}/status`, { status })).status, status).toBe(200);
      expect((await detail(jobId)).job.status).toBe(status);
      expect((await get<Page<JobRow>>(owner, `/jobs?status=${status}`)).items.map(j => j.id)).toContain(jobId);
      expect((await t.env.DB.prepare('SELECT completed_at FROM jobs WHERE id = ?').bind(jobId).first<{ completed_at: string | null }>())!.completed_at === null).toBe(status !== 'completed');
    }
    expect((await get<Page<JobRow>>(owner, '/jobs?status=scheduled')).items.map(j => j.id)).not.toContain(jobId);
    expect((await detail(jobId)).activity.filter(a => a.action === 'job.status')).toHaveLength(6);
  });
  it('archives and restores without deleting', async () => {
    const jobId = await makeJob();
    const listed = async (q = '') => (await get<Page<JobRow>>(owner, `/jobs?sort=newest${q}`)).items.some(j => j.id === jobId);
    await call(owner, `/jobs/${jobId}/archive`, { archived: true });
    expect([await listed(), await listed('&archived=1')]).toEqual([false, true]);
    await call(owner, `/jobs/${jobId}/archive`, { archived: false });
    expect(await listed()).toBe(true);
  });
  it('filters by local day, worker and text, sorts, and pages', async () => {
    // 23:30 in Toronto is already the next day in UTC.
    const late = await makeJob({ title: 'Late visit', date: '2027-05-10', time: '23:30', status: 'scheduled', assignees: ['mw'] });
    const early = await makeJob({ title: 'Another early visit', date: '2027-05-10', time: '07:00', status: 'scheduled' });
    const ids = async (query: string) => (await get<Page<JobRow>>(owner, `/jobs?${query}`)).items.map(j => j.id);
    expect(await ids('from=2027-05-10&to=2027-05-10')).toEqual([early, late]);
    expect(await ids('from=2027-05-11&to=2027-05-11')).toEqual([]);
    expect(await ids('from=2027-05-10&to=2027-05-10&worker=mw')).toEqual([late]);
    expect(await ids('q=late%20visit')).toEqual([late]);
    expect(await ids('from=2027-05-10&to=2027-05-10&sort=title')).toEqual([early, late]);
    expect((await call(owner, '/jobs?from=tomorrow')).status).toBe(400);
    for (let i = 0; i < 16; i++) await makeJob({ title: `Bulk ${i}` });
    const first = await get<Page<JobRow>>(owner, '/jobs?sort=newest');
    const second = await get<Page<JobRow>>(owner, '/jobs?sort=newest&page=2');
    expect(first.items).toHaveLength(20);
    expect(first.total).toBeGreaterThan(20);
    expect(second.items.some(j => first.items.some(f => f.id === j.id))).toBe(false);
  });
});

describe('permissions', () => {
  it('closes routes that do not exist as firmly as those that do', async () => {
    expect((await send(t.env, `/workspaces/${id}/nothing-here`)).status).toBe(401);
    expect((await call(outsider, '/nothing-here')).status).toBe(404);
    expect((await call(owner, '/nothing-here')).status).toBe(404);
  });
  it('requires a login and hides every route from other businesses', async () => {
    const jobId = await makeJob({ assignees: ['mw'] });
    const customerId = (await detail(jobId)).job.customer_id;
    const reads = ['/overview', '/jobs', `/jobs/${jobId}`, '/customers', `/customers/${customerId}`, '/team', '/search?q=sink', '/invoices', '/expenses', '/notifications', '/sample-data', '/dashboard'];
    const writes: [string, string][] = [['/jobs', 'POST'], [`/jobs/${jobId}`, 'PUT'], [`/jobs/${jobId}/status`, 'POST'], [`/jobs/${jobId}/archive`, 'POST'], [`/jobs/${jobId}/notes`, 'POST'], [`/jobs/${jobId}/materials`, 'POST'], ['/customers', 'POST'], [`/customers/${customerId}`, 'PUT'], ['/expenses', 'POST'], ['/settings', 'PUT'], ['/features/inbox', 'PUT'], ['/sample-data', 'POST'], ['/sample-data', 'DELETE'], ['/notifications/read', 'POST']];
    for (const [path, method] of [...reads.map(p => [p, 'GET'] as const), ...writes]) {
      const body = method === 'GET' ? undefined : {};
      expect((await send(t.env, `/workspaces/${id}${path}`, { method, body })).status, `${method} ${path}`).toBe(401);
      expect((await call(outsider, path, body, method)).status, `${method} ${path}`).toBe(404);
      if (method !== 'GET') expect((await send(t.env, `/workspaces/${id}${path}`, { method, body, cookie: owner.cookie, origin: 'https://evil.example' })).status, `${method} ${path}`).toBe(403);
    }
    // Ids of this business used inside the outsider's own business.
    for (const [path, body, method] of [[`/jobs/${jobId}`, undefined, 'GET'], [`/jobs/${jobId}/status`, { status: 'completed' }, 'POST'], [`/jobs/${jobId}/notes`, { body: 'x' }, 'POST'], [`/customers/${customerId}`, undefined, 'GET'], [`/customers/${customerId}`, customer, 'PUT']] as const) expect((await call(outsider, path, body, method, otherId)).status, path).toBe(404);
    for (const bad of [{ customerId }, { newCustomer: customer, assignees: ['mw'] }]) expect((await call(outsider, '/jobs', { ...job, ...bad }, 'POST', otherId)).status).toBe(400);
    expect((await call(outsider, '/expenses', { jobId, category: 'other', description: '', amountCents: 5 }, 'POST', otherId)).status).toBe(400);
    expect((await get<SearchResults>(outsider, '/search?q=sink', otherId)).jobs.some(j => j.id === jobId)).toBe(false);
  });
  it('shows employees only their own jobs, and lets them work on those', async () => {
    const mine = await makeJob({ title: 'Assigned pipe job', assignees: ['mw'] });
    const notMine = await makeJob({ title: 'Unassigned pipe job' });
    expect((await get<SearchResults>(worker, '/search?q=pipe%20job'))).toMatchObject({ jobs: [{ id: mine }], customers: [] });
    expect((await get<Page<JobRow>>(worker, '/jobs?q=pipe%20job')).total).toBe(1);
    for (const path of ['', '/status', '/notes', '/materials']) expect((await call(worker, `/jobs/${notMine}${path}`, path ? { status: 'completed', body: 'x', name: 'x', quantity: 1 } : undefined)).status, path).toBe(404);
    expect((await call(worker, `/jobs/${mine}/status`, { status: 'in_progress' })).status).toBe(200);
    expect((await call(worker, `/jobs/${mine}/status`, { status: 'cancelled' })).status).toBe(403);
    expect((await call(worker, `/jobs/${mine}/notes`, { body: 'Done by noon' })).status).toBe(201);
    for (const [path, body, method] of [['/jobs', { ...job, newCustomer: customer }, 'POST'], [`/jobs/${mine}`, job, 'PUT'], [`/jobs/${mine}/archive`, { archived: true }, 'POST'], ['/customers', undefined, 'GET'], ['/customers', customer, 'POST'], ['/team', undefined, 'GET']] as const) expect((await call(worker, path, body, method)).status, path).toBe(403);
    const overview = await get<Overview>(worker, '/overview');
    expect(overview).toMatchObject({ money: null, team: null, activity: [], metrics: { availableTeam: null } });
    expect((await get<Notice[]>(worker, '/notifications')).map(n => n.body)).toContain('You were assigned to “Assigned pipe job”.');
  });
  const PRIVATE = [7777, 15_554, 88_888, 77.77, 155.54, 888.88]; // the amounts below, in cents and dollars
  it('keeps prices, costs and invoices with the owner', async () => {
    const jobId = await makeJob({ assignees: ['mw', 'mm'] });
    expect((await call(worker, `/jobs/${jobId}/materials`, { name: 'Copper pipe', quantity: 2.5 })).status).toBe(201);
    for (const who of [worker, manager]) expect((await call(who, `/jobs/${jobId}/materials`, { name: 'Tap', quantity: 1, unitCents: 500 })).status).toBe(403);
    const materialId = (await detail(jobId)).materials[0]!.id;
    expect((await call(owner, `/jobs/${jobId}/materials/${materialId}`, { name: 'Copper pipe', quantity: 2.5, unitCents: 7777 }, 'PUT')).status).toBe(200);
    expect((await call(manager, `/jobs/${jobId}/materials/${materialId}`, { name: 'Copper pipe', quantity: 2 }, 'PUT')).status).toBe(200);
    await made('/expenses', { jobId, category: 'labor', description: 'Private wage note', amountCents: 88_888 });
    const full = await detail(jobId);
    expect(full.materials).toEqual([{ id: materialId, name: 'Copper pipe', quantity: 2, unit_cents: 7777, amount_cents: 15_554, currency: 'CAD' }]);
    expect(full.costs!.map(k => [k.category, k.amount_cents])).toEqual([['material', 15_554], ['labor', 88_888]]);
    for (const who of [manager, worker]) {
      for (const path of ['/invoices', '/expenses', '/financials', '/sample-data']) expect((await call(who, path)).status, path).toBe(403);
      for (const [path, body, method] of [['/expenses', { jobId, category: 'other', description: '', amountCents: 5 }, 'POST'], [`/expenses/${materialId}`, undefined, 'DELETE'], ['/settings', {}, 'PUT'], ['/features/inbox', { enabled: true }, 'PUT']] as const) expect((await call(who, path, body, method)).status, path).toBe(403);
      for (const path of [`/jobs/${jobId}`, '/overview', '/search?q=copper', '/jobs', '/notifications', '/dashboard']) expect(financialLeaks(await get(who, path), PRIVATE), path).toEqual([]);
      const seen = await detail(jobId, who);
      expect(seen.costs).toBeNull();
      expect(seen.materials).toEqual([{ id: materialId, name: 'Copper pipe', quantity: 2 }]);
      expect((await get<Overview>(who, '/overview')).money).toBeNull();
    }
    // The same check on the owner's answers finds everything, so an empty result above means something.
    expect(financialLeaks(full, PRIVATE)).toEqual(expect.arrayContaining(['$.materials.0.unit_cents is a private amount', '$.materials.0.amount_cents is a money field', '$.costs is a money field', '$.costs.1.amount_cents is a private amount', '$.costs.1.description mentions money']));
    expect(financialLeaks(await get(owner, '/overview'), PRIVATE)).toContain('$.money is a money field');
    expect((await call(manager, `/jobs/${jobId}/materials/${materialId}`, undefined, 'DELETE')).status).toBe(403);
    expect((await call(owner, `/jobs/${jobId}/materials/${materialId}`, undefined, 'DELETE')).status).toBe(200);
  });
  it('does not mistake a generated id for a private amount', async () => {
    const customerId = '7777aaaa-7777-4777-8888-815554888880';
    await t.env.DB.prepare("INSERT INTO customers(id, workspace_id, name) VALUES (?, ?, 'Lucky Sevens')").bind(customerId, id).run();
    const jobId = await makeJob({ customerId, assignees: ['mw'] });
    for (const who of [manager, worker]) {
      const seen = await detail(jobId, who);
      expect(seen.job.customer_id).toBe(customerId);
      expect(JSON.stringify(seen)).toMatch(/7777/); // what the old text search tripped over
      expect(financialLeaks(seen, PRIVATE)).toEqual([]);
    }
  });
  it.each<[string, (d: JobDetail) => unknown]>([
    ['a price on a material', d => ({ ...d, materials: [{ id: 'm', name: 'Pipe', quantity: 1, unit_cents: 5 }] })],
    ['an empty price field', d => ({ ...d, materials: [{ id: 'm', name: 'Pipe', quantity: 1, unit_cents: null }] })],
    ['the cost list', d => ({ ...d, costs: [] })],
    ['an amount under a harmless name', d => ({ ...d, job: { ...d.job, extra: 7777 } })],
    ['an amount as text', d => ({ ...d, job: { ...d.job, description: 'Paid $888.88' } })],
    ['an amount with a thousands comma', d => ({ ...d, job: { ...d.job, description: 'Total 88,888' } })],
    ['an amount next to an id', d => ({ ...d, job: { ...d.job, description: `${d.job.id}:7777` } })],
    ['a private note', d => ({ ...d, notes: [{ body: 'Private wage note' }] })],
    ['expense history', d => ({ ...d, activity: [{ action: 'expense.created' }] })],
  ])('notices a leak of %s', async (_, leak) => {
    const clean = await detail(await makeJob({ assignees: ['mw'] }), worker);
    expect(financialLeaks(clean, PRIVATE)).toEqual([]);
    expect(financialLeaks(leak(clean), PRIVATE)).not.toEqual([]);
  });
});

describe('dashboard figures', () => {
  it('counts exactly what is saved, by local day', async () => {
    const boss = await register(t.env, 'Figures');
    const ws = await createWorkspace(t.env, boss.cookie);
    const overview = (period: string) => get<Overview>(boss, `/overview?period=${period}`, ws);
    expect(await overview('30d')).toMatchObject({ metrics: { activeJobs: 0, completedJobs: 0, upcoming: 0, newRequests: 0, availableTeam: 1 }, today: [], hasSample: false, money: { revenue: 0, expenses: 0, outstanding: { count: 0, cents: 0 } } });
    const customerId = await made('/customers', customer, boss, ws);
    const add = (o: object) => made('/jobs', { ...job, customerId, ...o }, boss, ws);
    const done = await add({ status: 'completed' });
    await add({ status: 'new_request' });
    await add({ status: 'in_progress', date: today, time: '00:00' });
    await add({ status: 'scheduled', date: addDays(today, 2), time: '09:00' });
    await add({ status: 'scheduled', date: addDays(today, 40), time: '09:00' });
    await add({ status: 'cancelled', date: today, time: '10:00' });
    const at = (days: number, time = '12:00') => toInstant(addDays(today, days), time, TZ);
    const invoice = (n: string, status: string, total: number, currency = 'CAD') => t.env.DB.prepare("INSERT INTO invoices(id, workspace_id, job_id, customer_id, number, status, currency, subtotal_cents, tax_cents, total_cents) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)").bind(n, ws, done, customerId, n, status, currency, total, total);
    const pay = (key: string, inv: string, cents: number, when: string, status = 'succeeded', currency = 'CAD') => t.env.DB.prepare('INSERT INTO payments(id, workspace_id, invoice_id, amount_cents, currency, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(key, ws, inv, cents, currency, status, when);
    await t.env.DB.batch([
      invoice('f1', 'paid', 1000), invoice('f2', 'partially_paid', 5000), invoice('f3', 'issued', 700), invoice('f4', 'draft', 9999), invoice('f5', 'void', 9999), invoice('f6', 'issued', 300, 'USD'),
      pay('p-now', 'f1', 1000, new Date().toISOString()), pay('p-week', 'f2', 2000, at(-6, '00:00')), pay('p-before', 'f2', 400, at(-7, '23:59').replace('T', ' ').slice(0, 19)), pay('p-old', 'f2', 100, at(-60)), pay('p-failed', 'f2', 50, new Date().toISOString(), 'failed'),
    ]);
    await made('/expenses', { jobId: done, category: 'permit', description: 'Permit', amountCents: 250 }, boss, ws);
    const week = await overview('7d');
    expect(week.metrics).toEqual({ activeJobs: 3, completedJobs: 1, upcoming: 1, newRequests: 1, availableTeam: 1 });
    expect([week.today.length, week.upcoming.length, week.requests.length, week.statusCounts.cancelled]).toEqual([1, 1, 1, 1]);
    expect(week.money).toMatchObject({ revenue: 3000, expenses: 250, outstanding: { count: 2, cents: 3200 }, otherCurrencies: true });
    expect(week.money!.trend.map(d => d.revenue)).toEqual([2000, 0, 0, 0, 0, 0, 1000]);
    const day = await overview('today');
    expect([day.money!.revenue, day.money!.trend.length]).toEqual([1000, 7]);
    expect((await overview('30d')).money!.revenue).toBe(3400);
    expect((await call(boss, '/overview?period=year', undefined, 'GET', ws)).status).toBe(400);
  });
});

describe('cost of reading', () => {
  it('does not read a business’s whole history to show its latest changes, or every job for each customer', async () => {
    const boss = await register(t.env, 'Reader');
    const ws = await createWorkspace(t.env, boss.cookie);
    const customerId = await made('/customers', customer, boss, ws);
    const jobId = await made('/jobs', { ...job, customerId }, boss, ws);
    let rows = 0;
    // Counts what D1 reports, and what the free plan limits, for every query of a request.
    const counted = (target: D1PreparedStatement): D1PreparedStatement => new Proxy(target, { get(s, key) {
      if (key === 'bind') return (...values: unknown[]) => counted(s.bind(...values));
      if (key === 'all') return async () => { const result = await s.all(); rows += result.meta.rows_read; return result; };
      if (key === 'raw') return async () => { rows += (await s.all()).meta.rows_read; return s.raw(); };
      return Reflect.get(s, key).bind(s);
    } });
    const DB = new Proxy(t.env.DB, { get: (db, key) => (key === 'prepare' ? (query: string) => counted(db.prepare(query)) : Reflect.get(db, key).bind(db)) });
    const read = async (path: string) => { rows = 0; const res = await send({ ...t.env, DB }, `/workspaces/${ws}${path}`, { cookie: boss.cookie }); expect(res.status).toBe(200); return { rows, body: await res.json() }; };
    const series = (n: number) => `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${n})`;
    const paths = ['/overview', `/jobs/${jobId}`, '/customers'];
    const before: number[] = [];
    for (const path of paths) before.push((await read(path)).rows);
    expect(Math.min(...before)).toBeGreaterThan(0);
    await t.env.DB.batch([
      t.env.DB.prepare(`${series(50)} INSERT INTO customers(id, workspace_id, name) SELECT 'read-c' || i, ?, 'Reader ' || i FROM n`).bind(ws),
      t.env.DB.prepare(`${series(200)} INSERT INTO jobs(id, workspace_id, number, customer_id, title) SELECT 'read-j' || i, ?, 100 + i, 'read-c' || (i % 50 + 1), 'Job' FROM n`).bind(ws),
      t.env.DB.prepare(`${series(5000)} INSERT INTO audit_logs(id, workspace_id, action, entity_type, entity_id, created_at) SELECT 'read-a' || i, ?, 'job.updated', 'job', 'read-j' || (i % 200 + 1), '2026-01-01 00:00:00' FROM n`).bind(ws),
      t.env.DB.prepare(`${series(5000)} INSERT INTO job_status_events(id, workspace_id, job_id, status, created_at) SELECT 'read-s' || i, ?, 'read-j' || (i % 200 + 1), 'completed', '2026-01-01T00:00:00.000Z' FROM n`).bind(ws),
    ]);
    const [overview, page, list] = [await read(paths[0]!), await read(paths[1]!), await read(paths[2]!)];
    expect(overview.rows - before[0]!).toBeLessThan(2500); // 10,000 history rows were added; the rest is counting 200 jobs
    expect(page.rows - before[1]!).toBeLessThan(20);
    expect(list.rows - before[2]!).toBeLessThan(1000); // 50 customers times 200 jobs would be 10,000
    // The real changes are newer than the old history, in both spellings of a time.
    expect((overview.body as Overview).activity.slice(0, 4).map(a => a.action).sort()).toEqual(['customer.created', 'job.created', 'job.status', 'workspace.created']);
  });
});

describe('settings and features', () => {
  it('keeps each price in the currency it was entered in', async () => {
    const boss = await register(t.env, 'Two Currencies');
    const ws = await createWorkspace(t.env, boss.cookie);
    const jobId = await made('/jobs', { ...job, newCustomer: customer }, boss, ws);
    const pipe = await made(`/jobs/${jobId}/materials`, { name: 'Pipe', quantity: 1, unitCents: 5000 }, boss, ws);
    expect((await call(boss, '/settings', { name: 'Two', tradeId: 'plumbing', serviceArea: '', description: '', currency: 'USD', timezone: TZ, teamSize: 1 }, 'PUT', ws)).status).toBe(200);
    await made(`/jobs/${jobId}/materials`, { name: 'Valve', quantity: 1, unitCents: 3000 }, boss, ws);
    expect((await call(boss, `/jobs/${jobId}/materials/${pipe}`, { name: 'Pipe', quantity: 2, unitCents: 5000 }, 'PUT', ws)).status).toBe(200);
    expect((await get<JobDetail>(boss, `/jobs/${jobId}`, ws)).materials.map(m => [m.name, m.amount_cents, m.currency])).toEqual([['Pipe', 10_000, 'CAD'], ['Valve', 3000, 'USD']]);
  });
  it('saves business details, checked against the plan', async () => {
    const input = { name: 'Renamed Co', tradeId: 'hvac', serviceArea: 'Ajax', description: 'We fix heat', currency: 'USD', timezone: 'America/Vancouver', teamSize: 10 };
    const boss = await register(t.env, 'Settings');
    const ws = await createWorkspace(t.env, boss.cookie, { planId: 'essential' });
    expect((await call(boss, '/settings', input, 'PUT', ws)).status).toBe(200);
    expect((await get<Dashboard>(boss, '/dashboard', ws)).workspace).toEqual({ id: ws, name: 'Renamed Co', trade_id: 'hvac', trade_name: 'HVAC', service_area: 'Ajax', description: 'We fix heat', team_size: 10, timezone: 'America/Vancouver', currency: 'USD' });
    for (const [bad, status] of [[{ teamSize: 11 }, 422], [{ tradeId: 'x' }, 400], [{ timezone: 'x' }, 400], [{ currency: 'EUR' }, 400], [{ name: '' }, 400]] as const) expect((await call(boss, '/settings', { ...input, ...bad }, 'PUT', ws)).status).toBe(status);
  });
  it('sets aside credits when the owner turns a feature on, within the plan', async () => {
    const boss = await register(t.env, 'Features');
    const ws = await createWorkspace(t.env, boss.cookie, { planId: 'essential', featureIds: ['invoice'] });
    const feature = async (f: string) => { const d = await get<Dashboard>(boss, '/dashboard', ws); expect(d.credits).toMatchObject({ granted: 1480, spent: 0, reserved: 0 }); return d.features.find(x => x.id === f)!; };
    expect(await feature('inbox')).toMatchObject({ enabled: 0, allocated: 0 });
    for (let i = 0; i < 2; i++) expect((await call(boss, '/features/inbox', { enabled: true }, 'PUT', ws)).status).toBe(200);
    expect(await feature('inbox')).toMatchObject({ enabled: 1, allocated: 200 });
    await call(boss, '/features/inbox', { enabled: false }, 'PUT', ws);
    expect(await feature('inbox')).toMatchObject({ enabled: 0, allocated: 0 });
    expect((await call(boss, '/features/nothing', { enabled: true }, 'PUT', ws)).status).toBe(404);
    await t.env.DB.prepare("UPDATE subscriptions SET plan_id = 'starter' WHERE workspace_id = ?").bind(ws).run();
    for (const f of ['receptionist', 'vision']) expect((await call(boss, `/features/${f}`, { enabled: true }, 'PUT', ws)).status).toBe(422);
  });
  it('lists the team without private details', async () => {
    const team = await get<TeamMember[]>(manager, '/team');
    expect(team.map(m => [m.name, m.role])).toEqual([['Olivia Owner', 'owner'], ['Max Manager', 'manager'], ['Wes Worker', 'employee']]);
    expect(JSON.stringify(team)).not.toMatch(/email|hourly|@/);
  });
});

describe('sample data', () => {
  it('is added once, labelled, and removed without touching other records', async () => {
    const boss = await register(t.env, 'Sampler');
    const ws = await createWorkspace(t.env, boss.cookie, { planId: 'essential' });
    const ownCustomer = await made('/customers', customer, boss, ws);
    const ownJob = await made('/jobs', { ...job, customerId: ownCustomer }, boss, ws);
    const elsewhere = (await get<Page<JobRow>>(owner, '/jobs')).total;
    for (let i = 0; i < 2; i++) {
      await made('/sample-data', {}, boss, ws).catch(() => undefined);
      expect((await get<Page<JobRow>>(boss, '/jobs', ws)).total).toBe(11);
    }
    const jobs = (await get<Page<JobRow>>(boss, '/jobs?sort=newest', ws)).items;
    expect(jobs.filter(j => j.sample)).toHaveLength(10);
    expect(jobs.map(j => j.title)).toEqual(expect.arrayContaining(['Bob’s House — Kitchen faucet replacement', 'Maple Residence — Bathroom plumbing repair', 'Cedar Property — Water heater inspection', 'Oakview Office — Scheduled maintenance', 'Northside Residence — Drain inspection']));
    expect(new Set(jobs.map(j => j.number)).size).toBe(11);
    const invoices = (await get<Page<InvoiceRow>>(boss, '/invoices', ws)).items;
    expect(invoices.every(i => i.sample && i.number.startsWith('SAMPLE-'))).toBe(true);
    const o = await get<Overview>(boss, '/overview?period=30d', ws);
    expect(o).toMatchObject({ hasSample: true, metrics: { completedJobs: 5, newRequests: 2 }, money: { revenue: 334_500, outstanding: { count: 2, cents: 94_500 } } });
    expect((await get<Page<JobRow>>(owner, '/jobs')).total).toBe(elsewhere);
    // Every part of the demonstration business has something to show.
    const parts = ['customers', 'jobs', 'memberships', 'job_assignments', 'invoices', 'payments', 'job_costs', 'job_files', 'requests', 'listings', 'bookings', 'network_connections', 'referrals'];
    const filled = await Promise.all(parts.map(async table => (await t.env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE substr(id, 1, 7) = 'sample-' AND instr(id, ?) > 0`).bind(ws).first<{ n: number }>())!.n ? table : `no ${table}`));
    expect(filled).toEqual(parts);

    // Edits to a sample are not overwritten, and a person's own records keep what they are attached to.
    const [touched, plain] = [`sample-${ws}-job-1`, `sample-${ws}-job-2`];
    await call(boss, `/jobs/${plain}/status`, { status: 'on_hold' }, 'POST', ws);
    await call(boss, '/sample-data', {}, 'POST', ws);
    expect((await get<JobDetail>(boss, `/jobs/${plain}`, ws)).job.status).toBe('on_hold');
    await made(`/jobs/${touched}/notes`, { body: 'My own note' }, boss, ws);
    const mine = await made('/jobs', { ...job, customerId: `sample-${ws}-customer-3` }, boss, ws);
    const removed = await call(boss, '/sample-data', undefined, 'DELETE', ws);
    expect(await removed.json()).toEqual({ keptJobs: 1, keptCustomers: 2 });
    expect((await get<Page<JobRow>>(boss, '/jobs', ws)).items.map(j => j.id).sort()).toEqual([ownJob, touched, mine].sort());
    expect((await get<JobDetail>(boss, `/jobs/${touched}`, ws)).notes.map(n => n.body)).toEqual(['My own note']);
    expect((await get<Page<InvoiceRow>>(boss, '/invoices', ws)).total).toBe(0);
    expect((await get<Page<CustomerRow>>(boss, '/customers', ws)).items.map(k => k.id)).toContain(ownCustomer);
  });
  it('is available on staging and localhost only', async () => {
    for (const origin of ['https://tradegrid-staging.pages.dev', 'http://localhost:5173']) expect(sampleDataAllowed(origin), origin).toBe(true);
    for (const origin of ['https://tradegrid-production.pages.dev', 'https://tradegrid.example', 'https://tradegrid-staging.pages.dev.evil.example', 'http://localhost.evil.example', '']) expect(sampleDataAllowed(origin), origin).toBe(false);
  });
});
