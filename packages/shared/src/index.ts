export interface Trade { id: string; name: string }
export interface Plan { id: string; name: string; monthly_price_cents: number | null; seat_limit: number | null; base_ai_credits: number | null; currency: string }
export interface Feature { id: string; name: string }
export interface PlanFeature { plan_id: string; feature_id: string; enabled: number }
export interface TradeFeature { trade_id: string; feature_id: string; default_visible: number; allocation_weight: number }
export interface AiRate { feature_id: string; credits_per_unit: number; unit: 'action' | 'minute' }
export interface Catalog { trades: Trade[]; plans: Plan[]; features: Feature[]; planFeatures: PlanFeature[]; tradeFeatures: TradeFeature[]; rates: AiRate[] }

export type AuthMode = 'demo' | 'oidc' | 'unconfigured';
/** Why a sign-in stopped. Shown as /login?error=…, so each value must be safe to read aloud. */
export type SignInErrorCode =
  | 'unconfigured' | 'issuer_invalid' | 'provider_unavailable' | 'rate_limited' // before the provider's page
  | 'refused' | 'state_missing' | 'state_mismatch' | 'code_missing' // the provider's answer
  | 'client_invalid' | 'token_exchange' | 'token_invalid' // checking it with the provider
  | 'unverified' | 'disabled' | 'email_in_use' | 'storage' | 'session' // the TradeGrid account
  | 'no_session' | 'signed_out' | 'failed'; // back in the browser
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
  workspace: { id: string; name: string; trade_id: string; trade_name: string; service_area: string | null; description: string | null; team_size: number | null; timezone: string; currency: string };
  role: Role;
  subscription: { plan_id: string; plan_name: string; status: string; seat_limit: number | null; plan_credits: number | null };
  seatsUsed: number;
  features: { id: string; name: string; entitled: number; enabled: number; allocated: number; credits_per_unit: number; unit: AiRate['unit'] }[];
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

import type { LabourCost } from './team';
export * from './time';
export * from './photos';
export * from './team';

export const JOB_STATUSES = ['new_request', 'scheduled', 'in_progress', 'on_hold', 'completed', 'cancelled'] as const;
export type JobStatus = typeof JOB_STATUSES[number];
export const JOB_PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export type JobPriority = typeof JOB_PRIORITIES[number];
/** What an employee may set on a job they are assigned to. */
export const FIELD_STATUSES: readonly JobStatus[] = ['in_progress', 'on_hold', 'completed'];
export const COST_CATEGORIES = ['labor', 'material', 'mileage', 'permit', 'other'] as const;
export type CostCategory = typeof COST_CATEGORIES[number];
export const PERIODS = ['today', '7d', '30d', 'month'] as const;
export type Period = typeof PERIODS[number];
export const canManage = (role: Role) => role !== 'employee';

export interface Page<T> { items: T[]; total: number; page: number; pageSize: number }
export interface Address { line: string; city: string; region: string; postalCode: string }
export interface SavedAddress { id: string; address_line: string; city: string | null; region: string | null; postal_code: string | null }
export interface CustomerInput { name: string; companyName: string; email: string; phone: string; notes: string; address: Address | null }
export interface CustomerRow { id: string; name: string; company_name: string | null; email: string | null; phone: string | null; address: string | null; jobs: number; sample: number }
export interface CustomerDetail { customer: { id: string; name: string; company_name: string | null; email: string | null; phone: string | null; notes: string | null; primary_address_id: string | null; created_at: string; sample: number }; addresses: SavedAddress[]; jobs: JobRow[] }
export interface JobInput {
  title: string; customerId: string | null; newCustomer: CustomerInput | null; addressId: string | null; newAddress: Address | null;
  category: string; description: string; date: string | null; time: string | null; durationMinutes: number;
  priority: JobPriority; status: JobStatus; estimatedHours: number | null; actualHours: number; assignees: string[];
}
export interface JobRow {
  id: string; number: number | null; title: string; status: JobStatus; priority: JobPriority; category: string | null;
  customer_id: string; customer_name: string; address: string | null; latitude: number | null; longitude: number | null;
  scheduled_start: string | null; scheduled_end: string | null; assignees: string | null; archived_at: string | null; sample: number;
}
export interface TeamMember { id: string; user_id: string; name: string; role: Role; open_jobs: number; today_jobs: number }
export interface Activity { at: string; actor: string | null; action: string; status: JobStatus | null; note: string | null; entity: 'job' | 'customer' | 'workspace'; entity_id: string | null; label: string | null }
/** unit_cents, amount_cents and currency are present for owners only. The currency is the one the price was entered in. */
export interface Material { id: string; name: string; quantity: number; unit_cents?: number | null; amount_cents?: number; currency?: string }
export interface Expense { id: string; job_id: string; job_title: string; category: CostCategory; description: string | null; amount_cents: number; currency: string; created_at: string; sample: number }
export interface JobDetail {
  job: JobRow & { description: string | null; address_id: string | null; estimated_labor_minutes: number | null; total_labor_minutes: number; version: number; created_at: string; updated_at: string; customer_email: string | null; customer_phone: string | null };
  team: { id: string; name: string; role: Role }[]; notes: { id: string; body: string; author: string; created_at: string }[]; materials: Material[]; activity: Activity[];
  /** null for everyone but the owner */
  costs: Expense[] | null;
  labour: LabourCost | null;
}
export interface InvoiceRow { id: string; number: string; status: string; currency: string; total_cents: number; paid_cents: number; customer_name: string; job_id: string; job_title: string; created_at: string; sample: number }
export interface Overview {
  period: { id: Period; from: string; to: string };
  metrics: { activeJobs: number; completedJobs: number; upcoming: number; newRequests: number; availableTeam: number | null };
  statusCounts: Record<JobStatus, number>;
  today: JobRow[]; upcoming: JobRow[]; requests: JobRow[]; activity: Activity[]; team: TeamMember[] | null;
  /** null for everyone but the owner. Only amounts in the business currency are added up. */
  money: { currency: string; revenue: number; expenses: number; outstanding: { count: number; cents: number }; invoices: InvoiceRow[]; trend: { date: string; revenue: number; expenses: number }[]; otherCurrencies: boolean } | null;
  hasSample: boolean;
}
export interface SearchResults { jobs: { id: string; number: number | null; title: string; customer_name: string; status: JobStatus }[]; customers: { id: string; name: string; company_name: string | null }[] }
export interface Notice { id: string; kind: string; body: string; read_at: string | null; created_at: string }
export interface WorkspaceSettings { name: string; tradeId: string; serviceArea: string; description: string; currency: 'CAD' | 'USD'; timezone: string; teamSize: number }
export const jobNumber = (n: number | null) => (n === null ? 'Job' : `JOB-${String(n).padStart(4, '0')}`);
