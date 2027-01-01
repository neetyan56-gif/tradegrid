-- Mission 03.08 | receptionist, Live Vision, inbox and the review queue. Additive only: no table is created, dropped or rebuilt.
-- The planned security/privacy migration takes the next free number after this one.

-- What was understood about a request (contact, place, service, urgency), as checked JSON. description keeps the customer's own words.
ALTER TABLE requests ADD COLUMN details_json TEXT;
ALTER TABLE requests ADD COLUMN decided_by TEXT REFERENCES users(id);
ALTER TABLE requests ADD COLUMN decided_at TEXT;

-- schedule_json (0001) holds hours, coverage and windows. This holds everything else the owner sets.
-- receptionist_settings.enabled stays unused: the switch is workspace_features, as for every other AI feature.
ALTER TABLE receptionist_settings ADD COLUMN settings_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE call_sessions ADD COLUMN details_json TEXT;
ALTER TABLE vision_sessions ADD COLUMN details_json TEXT;
ALTER TABLE inbox_messages ADD COLUMN subject TEXT;
ALTER TABLE inbox_messages ADD COLUMN details_json TEXT;

-- The credit check adds up one period's runs each time credits are set aside.
CREATE INDEX idx_ai_runs_period ON ai_runs(workspace_id,period_id,feature_id);
CREATE INDEX idx_call_sessions_recent ON call_sessions(workspace_id,created_at);
CREATE INDEX idx_vision_sessions_recent ON vision_sessions(workspace_id,created_at);
