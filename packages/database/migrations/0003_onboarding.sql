-- Mission 03.02 | onboarding. 0002 stays reserved for the planned security/privacy migration.
-- Additive only: no table is created, dropped or rewritten, and ai_rates is untouched.

ALTER TABLE workspaces ADD COLUMN team_size INTEGER CHECK(team_size > 0);
ALTER TABLE workspaces ADD COLUMN monthly_jobs INTEGER CHECK(monthly_jobs >= 0);

-- PROPOSED, needs founder confirmation: per-action AI tools on every plan, metered by plan credits.
-- (0001 only confirms receptionist and vision; Free already carries 30 credits.)
INSERT INTO plan_features(plan_id,feature_id,enabled) SELECT p.id,f.id,1 FROM plans p CROSS JOIN features f WHERE f.id IN ('inbox','invoice','receipt');

-- PROPOSED, needs founder confirmation: default_visible = recommended for the trade;
-- allocation_weight = relative share of monthly credits among enabled features (not a credit rate).
INSERT INTO trade_features(trade_id,feature_id,default_visible,allocation_weight) VALUES
('plumbing','inbox',1,2),('plumbing','invoice',1,2),('plumbing','receipt',0,1),('plumbing','receptionist',1,3),('plumbing','vision',1,2),
('electrical','inbox',1,2),('electrical','invoice',1,2),('electrical','receipt',0,1),('electrical','receptionist',0,2),('electrical','vision',1,3),
('hvac','inbox',1,2),('hvac','invoice',1,2),('hvac','receipt',0,1),('hvac','receptionist',1,3),('hvac','vision',0,2),
('roofing','inbox',1,2),('roofing','invoice',1,2),('roofing','receipt',0,1),('roofing','receptionist',0,1),('roofing','vision',1,3),
('construction','inbox',1,2),('construction','invoice',1,2),('construction','receipt',1,4),('construction','receptionist',0,1),('construction','vision',0,1),
('landscaping','inbox',1,3),('landscaping','invoice',1,3),('landscaping','receipt',0,2),('landscaping','receptionist',0,1),('landscaping','vision',0,1);
