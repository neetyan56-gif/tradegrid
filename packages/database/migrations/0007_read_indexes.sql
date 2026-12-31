-- Audit fixes | indexes only, so the dashboard, job pages and customer list stop reading every row of a business.
-- The code gives the same answers without them, only at a higher cost in rows read.

-- Saved times come in two spellings (SQLite's and ISO), so the order is by the time itself.
CREATE INDEX idx_job_status_events_recent ON job_status_events(workspace_id,datetime(created_at));
CREATE INDEX idx_audit_logs_recent ON audit_logs(workspace_id,datetime(created_at));
CREATE INDEX idx_audit_logs_entity ON audit_logs(workspace_id,entity_type,entity_id);
CREATE INDEX idx_jobs_customer ON jobs(workspace_id,customer_id);
