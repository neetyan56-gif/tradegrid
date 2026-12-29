import { describe, expect, it } from 'vitest';
import { allocateCredits, recommendPlan, type Plan } from '@tradegrid/shared';
const plan = (id: string, monthly_price_cents: number | null, seat_limit: number | null, base_ai_credits: number | null): Plan => ({ id, name: id, monthly_price_cents, seat_limit, base_ai_credits, currency: 'USD' });
const plans = [plan('free', 0, 5, 30), plan('starter', 1100, 5, 240), plan('essential', 2800, 10, 1480), plan('business', 5900, 15, 3320), plan('enterprise', null, null, null)];
const features = ['inbox', 'invoice', 'vision'].map(id => ({ id, name: id }));
const catalog = {
  plans, features,
  planFeatures: plans.flatMap(p => features.map(f => ({ plan_id: p.id, feature_id: f.id, enabled: f.id === 'vision' && ['free', 'starter'].includes(p.id) ? 0 : 1 }))),
  rates: [{ feature_id: 'inbox', credits_per_unit: 1, unit: 'action' as const }, { feature_id: 'invoice', credits_per_unit: 2, unit: 'action' as const }, { feature_id: 'vision', credits_per_unit: 18, unit: 'minute' as const }],
};
const pick = (teamSize: number, featureIds: string[], monthlyJobs = 0) => recommendPlan(catalog, { teamSize, featureIds, monthlyJobs })?.plan.id;

describe('recommendPlan', () => {
  it('keeps small businesses on Free', () => { expect(pick(5, ['inbox', 'invoice'], 10)).toBe('free'); });
  it('suggests Starter only when credits need it', () => { expect(pick(5, ['inbox', 'invoice'], 11)).toBe('starter'); });
  it('suggests Essential for premium AI', () => { expect(pick(1, ['vision'])).toBe('essential'); });
  it('follows team size at each boundary', () => { expect([6, 10, 11, 15, 16].map(n => pick(n, []))).toEqual(['essential', 'essential', 'business', 'business', 'enterprise']); });
  it('does not push to Enterprise for credits alone', () => { expect(pick(2, ['invoice'], 50_000)).toBe('business'); });
});
describe('allocateCredits', () => {
  it('always sums to the total', () => {
    const weights = [3, 3, 1].map((allocation_weight, i) => ({ feature_id: String(i), allocation_weight }));
    for (const total of [0, 1, 30, 1480, 3320]) expect(allocateCredits(total, weights).reduce((s, a) => s + a.allocated, 0)).toBe(total);
  });
  it('allocates nothing without weights', () => { expect(allocateCredits(30, [])).toEqual([]); });
});
