-- TradeGrid Mission 02.05 | proposed initial D1 migration
-- Local SQLite tested; not yet deployed to D1. API-level authorization,
-- state transitions, seat enforcement, atomic credit mutations and all
-- unconfirmed entitlements must be implemented separately. Fail closed.
-- Never store raw session tokens or unencrypted integration credentials.

PRAGMA foreign_keys = ON;

CREATE TABLE users (
  id TEXT PRIMARY KEY NOT NULL,
  email_normalized TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  disabled_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE auth_identities (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  issuer TEXT NOT NULL,
  subject TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(issuer,subject)
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE platform_roles (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id),
  role TEXT NOT NULL CHECK(role IN ('support_admin','super_admin')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE plans (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  monthly_price_cents INTEGER CHECK(monthly_price_cents >= 0),
  seat_limit INTEGER CHECK(seat_limit > 0),
  base_ai_credits INTEGER CHECK(base_ai_credits >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE trades (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE workspaces (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  trade_id TEXT NOT NULL REFERENCES trades(id),
  timezone TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'CAD',
  archived_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE memberships (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  role TEXT NOT NULL CHECK(role IN ('owner','manager','employee')),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','invited','removed')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id),
  UNIQUE(workspace_id,user_id)
);

CREATE TABLE invitations (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  email_normalized TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK(role IN ('manager','employee')),
  expires_at TEXT NOT NULL,
  accepted_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id)
);

CREATE TABLE subscriptions (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  plan_id TEXT NOT NULL REFERENCES plans(id),
  status TEXT NOT NULL CHECK(status IN ('demo','trial','active','past_due','canceled','expired')),
  provider_subscription_id TEXT UNIQUE,
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL,
  seat_limit_override INTEGER CHECK(seat_limit_override > 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id),
  UNIQUE(workspace_id)
);

CREATE TABLE features (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE plan_features (plan_id TEXT NOT NULL REFERENCES plans(id), feature_id TEXT NOT NULL REFERENCES features(id), enabled INTEGER NOT NULL CHECK(enabled IN (0,1)), PRIMARY KEY(plan_id,feature_id));

CREATE TABLE trade_features (trade_id TEXT NOT NULL REFERENCES trades(id), feature_id TEXT NOT NULL REFERENCES features(id), default_visible INTEGER NOT NULL CHECK(default_visible IN (0,1)), allocation_weight INTEGER NOT NULL DEFAULT 0 CHECK(allocation_weight >= 0), PRIMARY KEY(trade_id,feature_id));

CREATE TABLE workspace_features (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  feature_id TEXT NOT NULL REFERENCES features(id),
  enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id),
  UNIQUE(workspace_id,feature_id)
);

CREATE TABLE customers (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  consumer_user_id TEXT REFERENCES users(id),
  archived_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id)
);

CREATE TABLE customer_addresses (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  customer_id TEXT NOT NULL,
  address_line TEXT NOT NULL,
  city TEXT,
  region TEXT,
  postal_code TEXT,
  country TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id),
  FOREIGN KEY(workspace_id,customer_id) REFERENCES customers(workspace_id,id)
);

CREATE TABLE requests (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  customer_id TEXT,
  address_id TEXT,
  source TEXT NOT NULL,
  source_event_key TEXT,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','needs_review','approved','rejected','converted')),
  urgent INTEGER NOT NULL DEFAULT 0 CHECK(urgent IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id),
  FOREIGN KEY(workspace_id,customer_id) REFERENCES customers(workspace_id,id),
  FOREIGN KEY(workspace_id,address_id) REFERENCES customer_addresses(workspace_id,id),
  UNIQUE(workspace_id,source,source_event_key)
);

CREATE TABLE jobs (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  request_id TEXT,
  customer_id TEXT NOT NULL,
  address_id TEXT,
  title TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled','arrived','in_progress','completed','cancelled')),
  scheduled_start TEXT,
  scheduled_end TEXT,
  total_labor_minutes INTEGER NOT NULL DEFAULT 0 CHECK(total_labor_minutes >= 0),
  version INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id),
  FOREIGN KEY(workspace_id,request_id) REFERENCES requests(workspace_id,id),
  FOREIGN KEY(workspace_id,customer_id) REFERENCES customers(workspace_id,id),
  FOREIGN KEY(workspace_id,address_id) REFERENCES customer_addresses(workspace_id,id),
  UNIQUE(workspace_id,request_id)
);

CREATE TABLE job_assignments (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  job_id TEXT NOT NULL,
  membership_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id),
  FOREIGN KEY(workspace_id,job_id) REFERENCES jobs(workspace_id,id),
  FOREIGN KEY(workspace_id,membership_id) REFERENCES memberships(workspace_id,id),
  UNIQUE(workspace_id,job_id,membership_id)
);

CREATE TABLE job_status_events (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  job_id TEXT NOT NULL,
  actor_user_id TEXT REFERENCES users(id),
  status TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id),
  FOREIGN KEY(workspace_id,job_id) REFERENCES jobs(workspace_id,id)
);

CREATE TABLE job_notes (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  job_id TEXT NOT NULL,
  author_user_id TEXT NOT NULL REFERENCES users(id),
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id),
  FOREIGN KEY(workspace_id,job_id) REFERENCES jobs(workspace_id,id)
);

CREATE TABLE private_wages (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  membership_id TEXT NOT NULL,
  hourly_cents INTEGER NOT NULL CHECK(hourly_cents >= 0),
  currency TEXT NOT NULL,
  effective_from TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id),
  FOREIGN KEY(workspace_id,membership_id) REFERENCES memberships(workspace_id,id),
  UNIQUE(workspace_id,membership_id,effective_from)
);

CREATE TABLE job_costs (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  job_id TEXT NOT NULL,
  category TEXT NOT NULL CHECK(category IN ('labor','material','mileage','permit','other')),
  amount_cents INTEGER NOT NULL CHECK(amount_cents >= 0),
  currency TEXT NOT NULL,
  description TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id),
  FOREIGN KEY(workspace_id,job_id) REFERENCES jobs(workspace_id,id)
);

CREATE TABLE files (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  object_key TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK(size_bytes >= 0),
  uploaded_by TEXT REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','ready','quarantined','deleted')),
  visibility TEXT NOT NULL DEFAULT 'owner_only' CHECK(visibility IN ('assigned_team','owner_only')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id)
);

CREATE TABLE job_files (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  job_id TEXT NOT NULL,
  file_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id),
  FOREIGN KEY(workspace_id,job_id) REFERENCES jobs(workspace_id,id),
  FOREIGN KEY(workspace_id,file_id) REFERENCES files(workspace_id,id),
  UNIQUE(workspace_id,job_id,file_id)
);

CREATE TABLE receipts (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  job_id TEXT NOT NULL,
  file_id TEXT NOT NULL,
  merchant TEXT,
  amount_cents INTEGER CHECK(amount_cents >= 0),
  currency TEXT,
  extraction_json TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','review','approved','rejected')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id),
  FOREIGN KEY(workspace_id,job_id) REFERENCES jobs(workspace_id,id),
  FOREIGN KEY(workspace_id,file_id) REFERENCES files(workspace_id,id)
);

CREATE TABLE quotes (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  job_id TEXT,
  request_id TEXT,
  customer_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','sent','accepted','declined','expired')),
  currency TEXT NOT NULL,
  total_cents INTEGER NOT NULL DEFAULT 0 CHECK(total_cents >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id),
  FOREIGN KEY(workspace_id,job_id) REFERENCES jobs(workspace_id,id),
  FOREIGN KEY(workspace_id,request_id) REFERENCES requests(workspace_id,id),
  FOREIGN KEY(workspace_id,customer_id) REFERENCES customers(workspace_id,id)
);

CREATE TABLE quote_items (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  quote_id TEXT NOT NULL,
  description TEXT NOT NULL,
  quantity_milli INTEGER NOT NULL CHECK(quantity_milli > 0),
  unit_cents INTEGER NOT NULL CHECK(unit_cents >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id),
  FOREIGN KEY(workspace_id,quote_id) REFERENCES quotes(workspace_id,id)
);

CREATE TABLE invoices (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  job_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  number TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','issued','partially_paid','paid','void')),
  currency TEXT NOT NULL,
  subtotal_cents INTEGER NOT NULL CHECK(subtotal_cents >= 0),
  tax_cents INTEGER NOT NULL CHECK(tax_cents >= 0),
  total_cents INTEGER NOT NULL CHECK(total_cents = subtotal_cents + tax_cents),
  pdf_file_id TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id),
  FOREIGN KEY(workspace_id,job_id) REFERENCES jobs(workspace_id,id),
  FOREIGN KEY(workspace_id,customer_id) REFERENCES customers(workspace_id,id),
  FOREIGN KEY(workspace_id,pdf_file_id) REFERENCES files(workspace_id,id),
  UNIQUE(workspace_id,number)
);

CREATE TABLE invoice_items (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  invoice_id TEXT NOT NULL,
  description TEXT NOT NULL,
  quantity_milli INTEGER NOT NULL CHECK(quantity_milli > 0),
  unit_cents INTEGER NOT NULL CHECK(unit_cents >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id),
  FOREIGN KEY(workspace_id,invoice_id) REFERENCES invoices(workspace_id,id)
);

CREATE TABLE payments (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  invoice_id TEXT NOT NULL,
  provider_reference TEXT UNIQUE,
  amount_cents INTEGER NOT NULL CHECK(amount_cents > 0),
  currency TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','succeeded','failed','refunded')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id),
  FOREIGN KEY(workspace_id,invoice_id) REFERENCES invoices(workspace_id,id)
);

CREATE TABLE integrations (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  provider TEXT NOT NULL,
  account_reference TEXT NOT NULL,
  encrypted_credentials TEXT,
  status TEXT NOT NULL,
  cursor TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id),
  UNIQUE(workspace_id,provider,account_reference)
);

CREATE TABLE inbox_messages (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  integration_id TEXT,
  external_id TEXT NOT NULL,
  channel TEXT NOT NULL,
  sender TEXT,
  body TEXT,
  request_id TEXT,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id),
  FOREIGN KEY(workspace_id,integration_id) REFERENCES integrations(workspace_id,id),
  FOREIGN KEY(workspace_id,request_id) REFERENCES requests(workspace_id,id),
  UNIQUE(workspace_id,channel,external_id)
);

CREATE TABLE receptionist_settings (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
  schedule_json TEXT NOT NULL,
  fallback_contact TEXT,
  timezone TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id),
  UNIQUE(workspace_id)
);

CREATE TABLE call_sessions (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  provider_call_id TEXT NOT NULL UNIQUE,
  request_id TEXT,
  status TEXT NOT NULL,
  summary TEXT,
  consent_at TEXT,
  duration_seconds INTEGER CHECK(duration_seconds >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id),
  FOREIGN KEY(workspace_id,request_id) REFERENCES requests(workspace_id,id)
);

CREATE TABLE vision_sessions (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  call_id TEXT,
  request_id TEXT,
  status TEXT NOT NULL,
  consent_at TEXT,
  summary TEXT,
  duration_seconds INTEGER CHECK(duration_seconds >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id),
  FOREIGN KEY(workspace_id,call_id) REFERENCES call_sessions(workspace_id,id),
  FOREIGN KEY(workspace_id,request_id) REFERENCES requests(workspace_id,id)
);

CREATE TABLE ai_rates (
  id TEXT PRIMARY KEY NOT NULL,
  feature_id TEXT NOT NULL REFERENCES features(id),
  credits_per_unit INTEGER NOT NULL CHECK(credits_per_unit > 0),
  unit TEXT NOT NULL CHECK(unit IN ('action','minute')),
  effective_from TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(feature_id,effective_from)
);

CREATE TABLE ai_credit_periods (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL,
  granted INTEGER NOT NULL CHECK(granted >= 0),
  reserved INTEGER NOT NULL DEFAULT 0 CHECK(reserved >= 0),
  spent INTEGER NOT NULL DEFAULT 0 CHECK(spent >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id),
  CHECK(reserved + spent <= granted),
  UNIQUE(workspace_id,period_start)
);

CREATE TABLE ai_allocations (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  period_id TEXT NOT NULL,
  feature_id TEXT NOT NULL REFERENCES features(id),
  allocated INTEGER NOT NULL CHECK(allocated >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id),
  FOREIGN KEY(workspace_id,period_id) REFERENCES ai_credit_periods(workspace_id,id),
  UNIQUE(workspace_id,period_id,feature_id)
);

CREATE TABLE ai_runs (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  period_id TEXT NOT NULL,
  feature_id TEXT NOT NULL REFERENCES features(id),
  rate_id TEXT NOT NULL REFERENCES ai_rates(id),
  idempotency_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'reserved' CHECK(status IN ('reserved','running','completed','failed','released')),
  reserved_credits INTEGER NOT NULL CHECK(reserved_credits >= 0),
  actual_credits INTEGER CHECK(actual_credits >= 0),
  provider_reference TEXT,
  error_code TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id),
  FOREIGN KEY(workspace_id,period_id) REFERENCES ai_credit_periods(workspace_id,id),
  UNIQUE(workspace_id,idempotency_key)
);

CREATE TABLE ai_credit_ledger (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  run_id TEXT,
  period_id TEXT NOT NULL,
  event_key TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK(event_type IN ('grant','reserve','finalize','release','adjustment')),
  credit_amount INTEGER NOT NULL CHECK(credit_amount > 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id),
  FOREIGN KEY(workspace_id,run_id) REFERENCES ai_runs(workspace_id,id),
  FOREIGN KEY(workspace_id,period_id) REFERENCES ai_credit_periods(workspace_id,id),
  UNIQUE(workspace_id,event_key)
);

CREATE TABLE business_profiles (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  public_name TEXT NOT NULL,
  description TEXT,
  service_area TEXT,
  published INTEGER NOT NULL DEFAULT 0 CHECK(published IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id),
  UNIQUE(workspace_id)
);

CREATE TABLE listings (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  title TEXT NOT NULL,
  description TEXT,
  price_cents INTEGER CHECK(price_cents >= 0),
  currency TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','archived')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id)
);

CREATE TABLE bookings (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  listing_id TEXT NOT NULL,
  consumer_user_id TEXT NOT NULL REFERENCES users(id),
  request_id TEXT,
  status TEXT NOT NULL,
  requested_start TEXT,
  agreed_amount_cents INTEGER CHECK(agreed_amount_cents >= 0),
  currency TEXT NOT NULL,
  commission_bps INTEGER NOT NULL DEFAULT 500 CHECK(commission_bps BETWEEN 0 AND 10000),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id),
  FOREIGN KEY(workspace_id,listing_id) REFERENCES listings(workspace_id,id),
  FOREIGN KEY(workspace_id,request_id) REFERENCES requests(workspace_id,id)
);

CREATE TABLE marketplace_transactions (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  booking_id TEXT NOT NULL,
  provider_reference TEXT UNIQUE,
  gross_cents INTEGER NOT NULL CHECK(gross_cents >= 0),
  commission_cents INTEGER NOT NULL CHECK(commission_cents BETWEEN 0 AND gross_cents),
  currency TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id),
  FOREIGN KEY(workspace_id,booking_id) REFERENCES bookings(workspace_id,id)
);

CREATE TABLE reviews (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  booking_id TEXT NOT NULL,
  author_user_id TEXT NOT NULL REFERENCES users(id),
  rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
  body TEXT,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id),
  FOREIGN KEY(workspace_id,booking_id) REFERENCES bookings(workspace_id,id),
  UNIQUE(workspace_id,booking_id,author_user_id)
);

CREATE TABLE network_connections (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  target_workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','declined','blocked')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id),
  CHECK(workspace_id <> target_workspace_id),
  UNIQUE(workspace_id,target_workspace_id)
);

CREATE TABLE referrals (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  target_workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  request_id TEXT,
  shared_summary TEXT NOT NULL,
  consent_at TEXT,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id),
  FOREIGN KEY(workspace_id,request_id) REFERENCES requests(workspace_id,id),
  CHECK(workspace_id <> target_workspace_id)
);

CREATE TABLE notifications (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL,
  body TEXT NOT NULL,
  read_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id)
);

CREATE TABLE audit_logs (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  actor_user_id TEXT REFERENCES users(id),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  metadata_json TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id)
);

CREATE TABLE webhook_events (
  id TEXT PRIMARY KEY NOT NULL,
  provider TEXT NOT NULL,
  external_event_id TEXT NOT NULL,
  workspace_id TEXT REFERENCES workspaces(id),
  status TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(provider,external_event_id)
);

CREATE TABLE outbox_events (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  event_type TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id)
);

CREATE TABLE idempotency_keys (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  actor_user_id TEXT REFERENCES users(id),
  key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  response_json TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id),
  UNIQUE(workspace_id,key)
);

CREATE INDEX idx_memberships_user_id ON memberships(user_id,status);

CREATE INDEX idx_jobs_workspace_id ON jobs(workspace_id,status,scheduled_start);

CREATE INDEX idx_job_assignments_workspace_id ON job_assignments(workspace_id,membership_id,job_id);

CREATE INDEX idx_requests_workspace_id ON requests(workspace_id,status,created_at);

CREATE INDEX idx_invoices_workspace_id ON invoices(workspace_id,status,created_at);

CREATE INDEX idx_ai_runs_workspace_id ON ai_runs(workspace_id,status,created_at);

CREATE INDEX idx_outbox_events_status ON outbox_events(status,next_attempt_at);

CREATE INDEX idx_notifications_workspace_id ON notifications(workspace_id,user_id,read_at);

CREATE INDEX idx_listings_status ON listings(status,workspace_id);

CREATE INDEX idx_bookings_consumer_user_id ON bookings(consumer_user_id,status);

CREATE INDEX idx_audit_logs_workspace_id ON audit_logs(workspace_id,created_at);

CREATE INDEX idx_referrals_target_workspace_id ON referrals(target_workspace_id,status);

INSERT INTO plans(id,name,monthly_price_cents,seat_limit,base_ai_credits) VALUES ('free','Free',0,5,30),('starter','Starter',1100,5,240),('essential','Essential',2800,10,1480),('business','Business',5900,15,3320),('enterprise','Enterprise',NULL,NULL,NULL);

INSERT INTO trades(id,name) VALUES ('plumbing','Plumbing'),('electrical','Electrical'),('hvac','HVAC'),('roofing','Roofing'),('construction','Construction'),('landscaping','Landscaping');

INSERT INTO features(id,name) VALUES ('inbox','AI inbox'),('invoice','AI invoice'),('receipt','Receipt OCR'),('receptionist','AI receptionist'),('vision','Live Vision');

INSERT INTO plan_features(plan_id,feature_id,enabled) SELECT p.id,f.id,CASE WHEN p.id IN ('essential','business','enterprise') THEN 1 ELSE 0 END FROM plans p CROSS JOIN features f WHERE f.id IN ('receptionist','vision');

INSERT INTO ai_rates(id,feature_id,credits_per_unit,unit,effective_from) VALUES ('inbox-v1','inbox',1,'action','2026-12-28'),('invoice-v1','invoice',2,'action','2026-12-28'),('receipt-v1','receipt',4,'action','2026-12-28'),('receptionist-v1','receptionist',14,'minute','2026-12-28'),('vision-v1','vision',18,'minute','2026-12-28');
