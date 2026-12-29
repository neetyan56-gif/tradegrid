export interface Trade { id: string; name: string }
export interface Plan { id: string; name: string; monthly_price_cents: number | null; seat_limit: number | null; base_ai_credits: number | null; currency: string }
export interface Feature { id: string; name: string }
export interface PlanFeature { plan_id: string; feature_id: string; enabled: number }
export interface TradeFeature { trade_id: string; feature_id: string; default_visible: number; allocation_weight: number }
export interface AiRate { feature_id: string; credits_per_unit: number; unit: 'action' | 'minute' }
export interface Catalog { trades: Trade[]; plans: Plan[]; features: Feature[]; planFeatures: PlanFeature[]; tradeFeatures: TradeFeature[]; rates: AiRate[] }

export type AuthMode = 'demo' | 'oidc' | 'unconfigured';
export type Role = 'owner' | 'manager' | 'employee';
export interface SessionInfo {
  mode: AuthMode;
  user: { id: string; displayName: string; email: string } | null;
  workspaces: { id: string; name: string; role: Role }[];
}
export interface DemoAccount { id: string; display_name: string }
export interface OnboardingInput {
  name: string; tradeId: string; serviceArea: string; timezone: string; currency: 'CAD' | 'USD';
  teamSize: number; monthlyJobs: number; planId: string; featureIds: string[];
}
export interface Dashboard {
  workspace: { id: string; name: string; trade_name: string; service_area: string | null; team_size: number | null; timezone: string; currency: string };
  role: Role;
  subscription: { plan_id: string; plan_name: string; status: string; seat_limit: number | null };
  seatsUsed: number;
  features: { id: string; name: string; entitled: number; enabled: number; allocated: number }[];
  credits: { granted: number; reserved: number; spent: number; period_end: string } | null;
}
export interface Financials { revenue: { currency: string; cents: number }[]; wages: { membership_id: string; hourly_cents: number; currency: string }[] }

/** Fail closed: a plan/feature pair with no row is not included. */
export const isEntitled = (planFeatures: PlanFeature[], planId: string, featureId: string) =>
  planFeatures.some(p => p.plan_id === planId && p.feature_id === featureId && p.enabled === 1);

export const fitsTeam = (plan: Plan, teamSize: number) => plan.seat_limit === null || teamSize <= plan.seat_limit;

/** Planning estimate: one AI action per job for each per-action feature. Per-minute features are left out. */
export const estimateCredits = (rates: AiRate[], featureIds: string[], monthlyJobs: number) =>
  monthlyJobs * rates.filter(r => r.unit === 'action' && featureIds.includes(r.feature_id)).reduce((sum, r) => sum + r.credits_per_unit, 0);

/** Cheapest plan that fits. Credit volume alone never pushes a business to custom-priced Enterprise. */
export function recommendPlan(catalog: Pick<Catalog, 'plans' | 'planFeatures' | 'rates' | 'features'>, needs: { teamSize: number; monthlyJobs: number; featureIds: string[] }) {
  const price = (p: Plan) => p.monthly_price_cents ?? Infinity;
  const plans = [...catalog.plans].sort((a, b) => (price(a) === price(b) ? 0 : price(a) - price(b)));
  const credits = estimateCredits(catalog.rates, needs.featureIds, needs.monthlyJobs);
  const fits = plans.filter(p => fitsTeam(p, needs.teamSize) && needs.featureIds.every(f => isEntitled(catalog.planFeatures, p.id, f)));
  const fixed = fits.filter(p => p.monthly_price_cents !== null);
  const plan = fixed.find(p => (p.base_ai_credits ?? 0) >= credits) ?? fixed.at(-1) ?? fits[0];
  if (!plan) return null;
  const reasons = [`Fits a team of ${needs.teamSize}${plan.seat_limit === null ? '' : ` (up to ${plan.seat_limit} users)`}`];
  const premium = catalog.features.filter(f => needs.featureIds.includes(f.id) && plans.some(p => !isEntitled(catalog.planFeatures, p.id, f.id)));
  if (premium.length) reasons.push(`Includes ${premium.map(f => f.name).join(' and ')}`);
  if (plan.base_ai_credits !== null && credits > 0) reasons.push(plan.base_ai_credits >= credits
    ? `${plan.base_ai_credits.toLocaleString('en')} monthly AI credits cover your estimated ${credits.toLocaleString('en')}`
    : `Your estimated ${credits.toLocaleString('en')} AI credits exceed the ${plan.base_ai_credits.toLocaleString('en')} included each month`);
  return { plan, estimatedCredits: credits, reasons };
}

/** Split whole credits by weight; largest remainders get the leftovers, so the parts always sum to the total. */
export function allocateCredits(total: number, weights: { feature_id: string; allocation_weight: number }[]) {
  const sum = weights.reduce((s, w) => s + w.allocation_weight, 0);
  if (sum === 0) return [];
  const parts = weights.map(w => ({ feature_id: w.feature_id, allocated: Math.floor(total * w.allocation_weight / sum), rest: total * w.allocation_weight % sum }));
  const left = total - parts.reduce((s, p) => s + p.allocated, 0);
  [...parts].sort((a, b) => b.rest - a.rest).slice(0, left).forEach(p => { p.allocated++; });
  return parts.map(({ feature_id, allocated }) => ({ feature_id, allocated }));
}
