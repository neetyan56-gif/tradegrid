-- Missions 03.09 and 03.10 | marketplace, professional network and business growth. Additive only: no table is dropped or rebuilt.
-- The planned security/privacy migration takes the next free number after this one.

-- Everything a business agreed to show others, as checked JSON. It is written only by the public profile editor and never filled
-- from private records. public_name, service_area and description (0001) stay private settings. published (0001) is the owner's switch.
ALTER TABLE business_profiles ADD COLUMN public_json TEXT;
ALTER TABLE business_profiles ADD COLUMN public_logo TEXT;
-- A fictional business exists for one workspace only: nobody else sees it, and it leaves with that workspace's sample data.
ALTER TABLE business_profiles ADD COLUMN demo_for TEXT REFERENCES workspaces(id);
CREATE INDEX idx_business_profiles_demo ON business_profiles(demo_for);

-- listings.status cannot store "inactive" without rebuilding the table. paused_at carries it, as jobs.hold_state does for jobs.
ALTER TABLE listings ADD COLUMN paused_at TEXT;
ALTER TABLE listings ADD COLUMN trade_id TEXT REFERENCES trades(id);
ALTER TABLE listings ADD COLUMN service TEXT;
ALTER TABLE listings ADD COLUMN picture TEXT;
ALTER TABLE listings ADD COLUMN area TEXT;
ALTER TABLE listings ADD COLUMN pricing TEXT NOT NULL DEFAULT 'quote' CHECK(pricing IN ('fixed','from','quote'));
ALTER TABLE listings ADD COLUMN availability TEXT;
ALTER TABLE listings ADD COLUMN updated_at TEXT;
CREATE INDEX idx_listings_workspace ON listings(workspace_id,status);

-- bookings.status: requested, accepted, declined, withdrawn. quoted_cents and pricing keep what the customer saw when asking.
ALTER TABLE bookings ADD COLUMN customer_name TEXT;
ALTER TABLE bookings ADD COLUMN requested_by TEXT REFERENCES workspaces(id);
ALTER TABLE bookings ADD COLUMN pricing TEXT;
ALTER TABLE bookings ADD COLUMN quoted_cents INTEGER CHECK(quoted_cents >= 0);
ALTER TABLE bookings ADD COLUMN decided_at TEXT;
-- One open request per customer and service, also when two windows send at once.
CREATE UNIQUE INDEX idx_bookings_one_open ON bookings(listing_id,consumer_user_id,customer_name) WHERE status = 'requested';
CREATE INDEX idx_bookings_workspace ON bookings(workspace_id,status);

CREATE TABLE saved_businesses (
  user_id TEXT NOT NULL REFERENCES users(id),
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  saved_workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(workspace_id,user_id,saved_workspace_id)
);

-- One connection per pair, whoever asked first.
CREATE UNIQUE INDEX idx_network_connections_pair ON network_connections(min(workspace_id,target_workspace_id),max(workspace_id,target_workspace_id));
CREATE INDEX idx_network_connections_target ON network_connections(target_workspace_id,status);
ALTER TABLE network_connections ADD COLUMN note TEXT;

-- referrals.status: draft (waits for the owner), sent, accepted, declined, withdrawn. request_id stays with the referring business.
ALTER TABLE referrals ADD COLUMN trade_id TEXT REFERENCES trades(id);
ALTER TABLE referrals ADD COLUMN area TEXT;
ALTER TABLE referrals ADD COLUMN created_by TEXT REFERENCES users(id);
ALTER TABLE referrals ADD COLUMN decided_at TEXT;

CREATE TABLE opportunities (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  trade_id TEXT NOT NULL REFERENCES trades(id),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  requirements TEXT,
  area TEXT NOT NULL,
  start_date TEXT,
  end_date TEXT,
  budget_min_cents INTEGER CHECK(budget_min_cents >= 0),
  budget_max_cents INTEGER CHECK(budget_max_cents >= budget_min_cents),
  currency TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','filled','closed')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_opportunities_status ON opportunities(status,workspace_id);
CREATE INDEX idx_opportunities_workspace ON opportunities(workspace_id);

CREATE TABLE opportunity_interests (
  id TEXT PRIMARY KEY NOT NULL,
  opportunity_id TEXT NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  note TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'sent' CHECK(status IN ('sent','chosen','declined','withdrawn')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(opportunity_id,workspace_id)
);
CREATE INDEX idx_opportunity_interests_workspace ON opportunity_interests(workspace_id,status);

-- One conversation per pair. The smaller id is always workspace_a, so a pair cannot have two.
CREATE TABLE conversations (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_a TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  workspace_b TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_a,workspace_b),
  CHECK(workspace_a < workspace_b)
);
CREATE INDEX idx_conversations_b ON conversations(workspace_b);

CREATE TABLE conversation_messages (
  id TEXT PRIMARY KEY NOT NULL,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  about_kind TEXT CHECK(about_kind IN ('opportunity','referral')),
  about_id TEXT,
  read_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_conversation_messages_conversation ON conversation_messages(conversation_id,created_at);

CREATE TABLE business_blocks (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  blocked_workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(workspace_id,blocked_workspace_id)
);
CREATE INDEX idx_business_blocks_blocked ON business_blocks(blocked_workspace_id);

CREATE TABLE business_reports (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  reported_workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  reported_by TEXT NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','reviewed')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
