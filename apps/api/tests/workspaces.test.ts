import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Catalog, Dashboard, SessionInfo } from '@tradegrid/shared';
import app from '../src/index';
import { business, createWorkspace, financialLeaks, ORIGIN, register, send, setup } from './helpers';

let t: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => { t = await setup(); });
afterAll(() => t?.close()); // t is unset when setup fails; its own error is the one to show
const count = async (table: string) => (await t.env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>())!.n;

describe('approved catalog', () => {
  it('keeps approved prices, seats, credits and AI rates', async () => {
    const catalog = await (await send(t.env, '/catalog')).json() as Catalog;
    expect(catalog.plans.map(p => [p.id, p.monthly_price_cents, p.seat_limit, p.base_ai_credits])).toEqual([
      ['free', 0, 5, 30], ['starter', 1100, 5, 240], ['essential', 2800, 10, 1480], ['business', 5900, 15, 3320], ['enterprise', null, null, null]]);
    expect(Object.fromEntries(catalog.rates.map(r => [r.feature_id, r.credits_per_unit]))).toEqual({ inbox: 1, invoice: 2, receipt: 4, receptionist: 14, vision: 18 });
    expect(catalog.trades).toHaveLength(6);
  });
  // Units per month: receptionist minutes, vision minutes, receipts, invoices, inbox messages.
  it.each([
    ['starter', 240, { plumbing: [0, 0, 20, 40, 80], electrical: [0, 0, 25, 40, 60], hvac: [0, 0, 15, 45, 90], roofing: [0, 0, 30, 40, 40], construction: [0, 0, 30, 40, 40], landscaping: [0, 0, 20, 50, 60] }],
    ['essential', 1480, { plumbing: [50, 10, 50, 100, 200], electrical: [40, 10, 75, 120, 200], hvac: [60, 5, 40, 95, 200], roofing: [20, 0, 150, 200, 200], construction: [20, 0, 150, 200, 200], landscaping: [40, 0, 80, 200, 200] }],
    ['business', 3320, { plumbing: [110, 25, 110, 220, 450], electrical: [90, 25, 160, 260, 450], hvac: [135, 10, 90, 215, 460], roofing: [45, 0, 335, 450, 450], construction: [45, 0, 335, 450, 450], landscaping: [90, 0, 180, 445, 450] }],
  ])('gives new %s businesses the approved %i-credit split for every trade', async (planId, total, split) => {
    const order = ['receptionist', 'vision', 'receipt', 'invoice', 'inbox'];
    for (const [tradeId, units] of Object.entries(split)) {
      const { cookie } = await register(t.env, `${planId} ${tradeId}`);
      const id = await createWorkspace(t.env, cookie, { planId, tradeId, featureIds: planId === 'starter' ? order.slice(2) : order });
      const d = await (await send(t.env, `/workspaces/${id}/dashboard`, { cookie })).json() as Dashboard;
      const rows = order.map(f => d.features.find(x => x.id === f)!);
      expect(rows.map(f => f.allocated / f.credits_per_unit), tradeId).toEqual(units);
      expect([d.credits!.granted, rows.reduce((sum, f) => sum + f.allocated, 0)]).toEqual([total, total]);
    }
  });
  it('enforces the approved feature matrix on the server', async () => {
    const all = ['inbox', 'invoice', 'receipt', 'receptionist', 'vision'];
    const matrix: Record<string, string[]> = { free: ['invoice', 'receipt'], starter: ['inbox', 'invoice', 'receipt'], essential: all, business: all, enterprise: all };
    for (const [planId, included] of Object.entries(matrix)) {
      const { cookie } = await register(t.env, planId);
      for (const f of all.filter(x => !included.includes(x))) expect((await send(t.env, '/workspaces', { cookie, body: { ...business, planId, featureIds: [f] } })).status, `${f} on ${planId}`).toBe(422);
      const id = await createWorkspace(t.env, cookie, { planId, featureIds: included });
      const d = await (await send(t.env, `/workspaces/${id}/dashboard`, { cookie })).json() as Dashboard;
      expect(d.features.filter(f => f.entitled && f.enabled).map(f => f.id).sort(), planId).toEqual([...included].sort());
    }
  });
});

describe('onboarding', () => {
  it('refuses an oversized body before reading it, with and without a stated length', async () => {
    const { cookie } = await register(t.env, 'Big Body');
    const big = JSON.stringify({ ...business, name: 'x'.repeat(600_000) });
    const stream = new ReadableStream({ start(s) { s.enqueue(new TextEncoder().encode(big)); s.close(); } });
    for (const init of [{ body: big, headers: { 'Content-Length': String(big.length) } }, { body: stream, duplex: 'half', headers: {} }]) {
      const res = await app.request('/api/v1/workspaces', { method: 'POST', ...init, headers: { Cookie: cookie, Origin: ORIGIN, 'Content-Type': 'application/json', ...init.headers } } as RequestInit, t.env);
      expect(res.status).toBe(413);
    }
  });
  it('requires a session', async () => { expect((await send(t.env, '/workspaces', { body: business })).status).toBe(401); });

  it.each([
    ['blank name', { name: '  ' }, 400], ['unknown trade', { tradeId: 'bakery' }, 400], ['unknown plan', { planId: 'gold' }, 400], ['unknown feature', { featureIds: ['x'] }, 400],
    ['bad time zone', { timezone: 'Mars/Base' }, 400], ['zero team', { teamSize: 0 }, 400], ['fractional team', { teamSize: 1.5 }, 400], ['bad currency', { currency: 'EUR' }, 400],
    ['too many seats for Free', { teamSize: 6 }, 422], ['AI inbox on Free', { featureIds: ['inbox'] }, 422], ['receptionist on Free', { featureIds: ['receptionist'] }, 422], ['vision on Starter', { planId: 'starter', featureIds: ['vision'] }, 422],
  ])('rejects %s and saves nothing', async (_name, overrides, status) => {
    const { cookie } = await register(t.env, 'Validator');
    const before = await count('workspaces');
    expect((await send(t.env, '/workspaces', { cookie, body: { ...business, ...overrides } })).status).toBe(status);
    expect(await count('workspaces')).toBe(before);
  });

  it('persists the business and returns a personalized dashboard', async () => {
    const { cookie } = await register(t.env, 'Owner');
    const id = await createWorkspace(t.env, cookie, { tradeId: 'roofing', name: 'Sample Roofing', planId: 'essential', teamSize: 8, featureIds: ['inbox', 'invoice', 'vision'] });
    const d = await (await send(t.env, `/workspaces/${id}/dashboard`, { cookie })).json() as Dashboard;
    expect(d.workspace).toMatchObject({ name: 'Sample Roofing', trade_name: 'Roofing', service_area: 'Toronto', team_size: 8, currency: 'CAD' });
    expect(d).toMatchObject({ role: 'owner', seatsUsed: 1, subscription: { plan_id: 'essential', status: 'demo', seat_limit: 10 }, credits: { granted: 1480, reserved: 0, spent: 0 } });
    expect(d.features.filter(f => f.enabled).map(f => f.id)).toEqual(['inbox', 'invoice', 'vision']);
    // Zero is roofing's approved default for Live Vision; the feature itself stays on.
    expect(Object.fromEntries(d.features.map(f => [f.id, f.allocated]))).toEqual({ inbox: 200, invoice: 400, receipt: 0, receptionist: 0, vision: 0 });
  });

  it('switches off premium features if the plan is downgraded', async () => {
    const { cookie } = await register(t.env, 'Downgrade');
    const id = await createWorkspace(t.env, cookie, { planId: 'essential', featureIds: ['vision'] });
    await t.env.DB.prepare("UPDATE subscriptions SET plan_id = 'free' WHERE workspace_id = ?").bind(id).run();
    const d = await (await send(t.env, `/workspaces/${id}/dashboard`, { cookie })).json() as Dashboard;
    expect(d.features.find(f => f.id === 'vision')).toMatchObject({ entitled: 0, enabled: 0 });
  });

  it('keeps Free credits in one shared pool', async () => {
    const { cookie } = await register(t.env, 'Free');
    const id = await createWorkspace(t.env, cookie);
    const d = await (await send(t.env, `/workspaces/${id}/dashboard`, { cookie })).json() as Dashboard;
    expect(d.credits!.granted).toBe(30);
    expect(d.features.every(f => f.allocated === 0)).toBe(true);
  });

  it('grants no credits on custom-priced Enterprise', async () => {
    const { cookie } = await register(t.env, 'Enterprise');
    const id = await createWorkspace(t.env, cookie, { planId: 'enterprise', teamSize: 40 });
    expect((await (await send(t.env, `/workspaces/${id}/dashboard`, { cookie })).json() as Dashboard).credits).toBeNull();
  });

  it('creates one business when submitted twice at once', async () => {
    const { cookie } = await register(t.env, 'Double click');
    const before = await count('workspaces');
    const res = await Promise.all([1, 2].map(() => send(t.env, '/workspaces', { cookie, body: business })));
    expect(res.map(r => r.status).sort()).toEqual([201, 409]);
    expect(await count('workspaces')).toBe(before + 1);
  });
});

describe('workspace isolation and roles', () => {
  it('hides other workspaces and keeps wages and revenue from non-owners', async () => {
    const owner = await register(t.env, 'Owner A');
    const outsider = await register(t.env, 'Owner B');
    const staff = await register(t.env, 'Staff');
    const id = await createWorkspace(t.env, owner.cookie);
    const otherId = await createWorkspace(t.env, outsider.cookie, { name: 'Other Business' });
    await t.env.DB.batch([
      t.env.DB.prepare("INSERT INTO memberships(id, workspace_id, user_id, role) VALUES ('m1', ?, ?, 'employee')").bind(id, staff.id),
      t.env.DB.prepare("INSERT INTO private_wages(id, workspace_id, membership_id, hourly_cents, currency, effective_from) VALUES ('w1', ?, 'm1', 3000, 'CAD', '2026-01-01')").bind(id),
      t.env.DB.prepare("INSERT INTO customers(id, workspace_id, name) VALUES ('c1', ?, 'Sample Customer')").bind(id),
      t.env.DB.prepare("INSERT INTO jobs(id, workspace_id, customer_id, title) VALUES ('j1', ?, 'c1', 'Sample job')").bind(id),
      t.env.DB.prepare("INSERT INTO invoices(id, workspace_id, job_id, customer_id, number, currency, subtotal_cents, tax_cents, total_cents) VALUES ('i1', ?, 'j1', 'c1', '1', 'CAD', 5000, 0, 5000)").bind(id),
      t.env.DB.prepare("INSERT INTO payments(id, workspace_id, invoice_id, amount_cents, currency, status) VALUES ('p1', ?, 'i1', 5000, 'CAD', 'succeeded')").bind(id),
    ]);
    const status = async (cookie: string | undefined, page: string) => (await send(t.env, `/workspaces/${id}/${page}`, { cookie })).status;

    for (const page of ['dashboard', 'financials']) {
      expect(await status(undefined, page)).toBe(401);
      expect(await status(outsider.cookie, page)).toBe(404);
      expect(await status(owner.cookie, page)).toBe(200);
    }
    const financials = async (who: string, workspace: string) => (await send(t.env, `/workspaces/${workspace}/financials`, { cookie: who })).json();
    expect(await financials(owner.cookie, id)).toEqual({ revenue: [{ currency: 'CAD', cents: 5000 }], wages: [{ membership_id: 'm1', hourly_cents: 3000, currency: 'CAD' }] });
    expect(await financials(outsider.cookie, otherId)).toEqual({ revenue: [], wages: [] });
    const session = await (await send(t.env, '/auth/session', { cookie: outsider.cookie })).json() as SessionInfo;
    expect(session.workspaces.map(w => w.id)).toEqual([otherId]);
    // The database itself refuses records that cross workspaces.
    await expect(t.env.DB.prepare("INSERT INTO private_wages(id, workspace_id, membership_id, hourly_cents, currency, effective_from) VALUES ('w2', ?, 'm1', 1, 'CAD', '2026-02-01')").bind(otherId).run()).rejects.toThrow(/FOREIGN KEY/);

    const dashboard = await send(t.env, `/workspaces/${id}/dashboard`, staff);
    expect(dashboard.status).toBe(200);
    expect(financialLeaks(await dashboard.json(), [5000, 3000])).toEqual([]);
    expect(await status(staff.cookie, 'financials')).toBe(403);

    await t.env.DB.prepare("UPDATE memberships SET role = 'manager' WHERE id = 'm1'").run();
    expect(await status(staff.cookie, 'financials')).toBe(403);
    await t.env.DB.prepare("UPDATE memberships SET status = 'removed' WHERE id = 'm1'").run();
    expect(await status(staff.cookie, 'dashboard')).toBe(404);
  });
});
