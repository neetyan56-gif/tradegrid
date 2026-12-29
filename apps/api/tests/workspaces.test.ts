import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Catalog, Dashboard } from '@tradegrid/shared';
import { business, createWorkspace, register, send, setup } from './helpers';

let t: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => { t = await setup(); }, 60_000);
afterAll(() => t.close());
const count = async (table: string) => (await t.env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>())!.n;

describe('approved catalog', () => {
  it('keeps approved prices, seats, credits and AI rates', async () => {
    const catalog = await (await send(t.env, '/catalog')).json() as Catalog;
    expect(catalog.plans.map(p => [p.id, p.monthly_price_cents, p.seat_limit, p.base_ai_credits])).toEqual([
      ['free', 0, 5, 30], ['starter', 1100, 5, 240], ['essential', 2800, 10, 1480], ['business', 5900, 15, 3320], ['enterprise', null, null, null]]);
    expect(Object.fromEntries(catalog.rates.map(r => [r.feature_id, r.credits_per_unit]))).toEqual({ inbox: 1, invoice: 2, receipt: 4, receptionist: 14, vision: 18 });
    expect(catalog.trades).toHaveLength(6);
    expect(catalog.tradeFeatures).toHaveLength(30);
  });
});

describe('onboarding', () => {
  it('requires a session', async () => { expect((await send(t.env, '/workspaces', { body: business })).status).toBe(401); });

  it.each([
    ['blank name', { name: '  ' }, 400], ['unknown trade', { tradeId: 'bakery' }, 400], ['unknown plan', { planId: 'gold' }, 400], ['unknown feature', { featureIds: ['x'] }, 400],
    ['bad time zone', { timezone: 'Mars/Base' }, 400], ['zero team', { teamSize: 0 }, 400], ['fractional team', { teamSize: 1.5 }, 400], ['bad currency', { currency: 'EUR' }, 400],
    ['too many seats for Free', { teamSize: 6 }, 422], ['receptionist on Free', { featureIds: ['receptionist'] }, 422], ['vision on Starter', { planId: 'starter', featureIds: ['vision'] }, 422],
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
    expect(d.features.reduce((s, f) => s + f.allocated, 0)).toBe(1480);
    expect(d.features.find(f => f.id === 'vision')!.allocated).toBeGreaterThan(d.features.find(f => f.id === 'inbox')!.allocated);
  });

  it('switches off premium features if the plan is downgraded', async () => {
    const { cookie } = await register(t.env, 'Downgrade');
    const id = await createWorkspace(t.env, cookie, { planId: 'essential', featureIds: ['vision'] });
    await t.env.DB.prepare("UPDATE subscriptions SET plan_id = 'free' WHERE workspace_id = ?").bind(id).run();
    const d = await (await send(t.env, `/workspaces/${id}/dashboard`, { cookie })).json() as Dashboard;
    expect(d.features.find(f => f.id === 'vision')).toMatchObject({ entitled: 0, enabled: 0 });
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
    await createWorkspace(t.env, outsider.cookie);
    await t.env.DB.batch([
      t.env.DB.prepare("INSERT INTO memberships(id, workspace_id, user_id, role) VALUES ('m1', ?, ?, 'employee')").bind(id, staff.id),
      t.env.DB.prepare("INSERT INTO private_wages(id, workspace_id, membership_id, hourly_cents, currency, effective_from) VALUES ('w1', ?, 'm1', 3000, 'CAD', '2026-01-01')").bind(id),
    ]);
    const status = async (cookie: string | undefined, page: string) => (await send(t.env, `/workspaces/${id}/${page}`, { cookie })).status;

    for (const page of ['dashboard', 'financials']) {
      expect(await status(undefined, page)).toBe(401);
      expect(await status(outsider.cookie, page)).toBe(404);
      expect(await status(owner.cookie, page)).toBe(200);
    }
    const dashboard = await send(t.env, `/workspaces/${id}/dashboard`, staff);
    expect(dashboard.status).toBe(200);
    expect(await dashboard.text()).not.toMatch(/wage|revenue|hourly|price/i);
    expect(await status(staff.cookie, 'financials')).toBe(403);

    await t.env.DB.prepare("UPDATE memberships SET role = 'manager' WHERE id = 'm1'").run();
    expect(await status(staff.cookie, 'financials')).toBe(403);
    await t.env.DB.prepare("UPDATE memberships SET status = 'removed' WHERE id = 'm1'").run();
    expect(await status(staff.cookie, 'dashboard')).toBe(404);
  });
});
