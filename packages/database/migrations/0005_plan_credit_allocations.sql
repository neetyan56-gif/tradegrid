-- Approved default split of monthly AI credits, per plan and trade. Zero shares have no row. Free and Enterprise have no split.
CREATE TABLE plan_trade_allocations (
  plan_id TEXT NOT NULL REFERENCES plans(id),
  trade_id TEXT NOT NULL REFERENCES trades(id),
  feature_id TEXT NOT NULL REFERENCES features(id),
  credits INTEGER NOT NULL CHECK(credits > 0),
  PRIMARY KEY(plan_id,trade_id,feature_id)
);

-- Essential is unchanged: copied from the preset 0004 approved.
INSERT INTO plan_trade_allocations(plan_id,trade_id,feature_id,credits) SELECT 'essential',trade_id,feature_id,allocation_weight FROM trade_features WHERE allocation_weight > 0;

INSERT INTO plan_trade_allocations(plan_id,trade_id,feature_id,credits) VALUES
('starter','plumbing','receipt',80),('starter','plumbing','invoice',80),('starter','plumbing','inbox',80),
('starter','electrical','receipt',100),('starter','electrical','invoice',80),('starter','electrical','inbox',60),
('starter','hvac','receipt',60),('starter','hvac','invoice',90),('starter','hvac','inbox',90),
('starter','roofing','receipt',120),('starter','roofing','invoice',80),('starter','roofing','inbox',40),
('starter','construction','receipt',120),('starter','construction','invoice',80),('starter','construction','inbox',40),
('starter','landscaping','receipt',80),('starter','landscaping','invoice',100),('starter','landscaping','inbox',60),
('business','plumbing','receptionist',1540),('business','plumbing','vision',450),('business','plumbing','receipt',440),('business','plumbing','invoice',440),('business','plumbing','inbox',450),
('business','electrical','receptionist',1260),('business','electrical','vision',450),('business','electrical','receipt',640),('business','electrical','invoice',520),('business','electrical','inbox',450),
('business','hvac','receptionist',1890),('business','hvac','vision',180),('business','hvac','receipt',360),('business','hvac','invoice',430),('business','hvac','inbox',460),
('business','roofing','receptionist',630),('business','roofing','receipt',1340),('business','roofing','invoice',900),('business','roofing','inbox',450),
('business','construction','receptionist',630),('business','construction','receipt',1340),('business','construction','invoice',900),('business','construction','inbox',450),
('business','landscaping','receptionist',1260),('business','landscaping','receipt',720),('business','landscaping','invoice',890),('business','landscaping','inbox',450);
