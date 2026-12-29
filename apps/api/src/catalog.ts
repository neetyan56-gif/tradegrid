import { sql } from 'drizzle-orm';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import type { AiRate, Catalog, Feature, Plan, PlanFeature, Trade, TradeFeature } from '@tradegrid/shared';
export async function loadCatalog(db: DrizzleD1Database): Promise<Catalog> {
  const [trades, plans, features, planFeatures, tradeFeatures, rates] = await Promise.all([
    db.all<Trade>(sql`SELECT id, name FROM trades ORDER BY name`),
    db.all<Plan>(sql`SELECT id, name, monthly_price_cents, seat_limit, base_ai_credits, currency FROM plans ORDER BY monthly_price_cents IS NULL, monthly_price_cents`),
    db.all<Feature>(sql`SELECT id, name FROM features ORDER BY rowid`),
    db.all<PlanFeature>(sql`SELECT plan_id, feature_id, enabled FROM plan_features`),
    db.all<TradeFeature>(sql`SELECT trade_id, feature_id, default_visible, allocation_weight FROM trade_features`),
    db.all<AiRate>(sql`SELECT feature_id, credits_per_unit, unit FROM ai_rates r WHERE effective_from = (SELECT MAX(effective_from) FROM ai_rates WHERE feature_id = r.feature_id AND effective_from <= date('now'))`),
  ]);
  return { trades, plans, features, planFeatures, tradeFeatures, rates };
}
