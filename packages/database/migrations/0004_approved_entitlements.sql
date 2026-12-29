-- Founder decisions of 2026-12-29. Corrects data that 0003 seeded as proposals; no schema change.

-- Free has a manual inbox. AI inbox starts at Starter.
UPDATE plan_features SET enabled = 0 WHERE plan_id = 'free' AND feature_id = 'inbox';

-- allocation_weight now holds the approved Essential preset in credits (units x approved rate, 1480 per trade).
-- default_visible = the preset gives the feature credits. Zero means no default share, not unavailable.
INSERT INTO trade_features(trade_id,feature_id,default_visible,allocation_weight) VALUES
('plumbing','receptionist',1,700),('plumbing','vision',1,180),('plumbing','receipt',1,200),('plumbing','invoice',1,200),('plumbing','inbox',1,200),
('electrical','receptionist',1,560),('electrical','vision',1,180),('electrical','receipt',1,300),('electrical','invoice',1,240),('electrical','inbox',1,200),
('hvac','receptionist',1,840),('hvac','vision',1,90),('hvac','receipt',1,160),('hvac','invoice',1,190),('hvac','inbox',1,200),
('roofing','receptionist',1,280),('roofing','vision',0,0),('roofing','receipt',1,600),('roofing','invoice',1,400),('roofing','inbox',1,200),
('construction','receptionist',1,280),('construction','vision',0,0),('construction','receipt',1,600),('construction','invoice',1,400),('construction','inbox',1,200),
('landscaping','receptionist',1,560),('landscaping','vision',0,0),('landscaping','receipt',1,320),('landscaping','invoice',1,400),('landscaping','inbox',1,200)
ON CONFLICT(trade_id,feature_id) DO UPDATE SET default_visible = excluded.default_visible, allocation_weight = excluded.allocation_weight;
