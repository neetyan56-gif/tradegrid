-- Mission 03.03 | jobs, customers and scheduling. Additive only: no table is created, dropped or rebuilt.
-- The planned security/privacy migration takes the next free number after this one.

-- jobs.status cannot store "new request" or "on hold" without rebuilding a table that eight others point to.
-- hold_state carries those two. The status people see is COALESCE(hold_state, status).
ALTER TABLE jobs ADD COLUMN hold_state TEXT CHECK(hold_state IN ('new_request','on_hold'));
ALTER TABLE jobs ADD COLUMN number INTEGER;
ALTER TABLE jobs ADD COLUMN category TEXT;
ALTER TABLE jobs ADD COLUMN priority TEXT NOT NULL DEFAULT 'normal' CHECK(priority IN ('low','normal','high','urgent'));
ALTER TABLE jobs ADD COLUMN estimated_labor_minutes INTEGER CHECK(estimated_labor_minutes >= 0);
ALTER TABLE jobs ADD COLUMN completed_at TEXT;
ALTER TABLE jobs ADD COLUMN archived_at TEXT;
ALTER TABLE jobs ADD COLUMN updated_at TEXT;
UPDATE jobs SET number = (SELECT COUNT(*) FROM jobs earlier WHERE earlier.workspace_id = jobs.workspace_id AND earlier.rowid <= jobs.rowid);

ALTER TABLE customers ADD COLUMN company_name TEXT;
ALTER TABLE customers ADD COLUMN notes TEXT;
ALTER TABLE customers ADD COLUMN updated_at TEXT;
-- Addresses are never edited in place, so past jobs keep the address they were done at.
ALTER TABLE customers ADD COLUMN primary_address_id TEXT;

-- Fictional sample records only, until a map service is approved.
ALTER TABLE customer_addresses ADD COLUMN latitude REAL CHECK(latitude BETWEEN -90 AND 90);
ALTER TABLE customer_addresses ADD COLUMN longitude REAL CHECK(longitude BETWEEN -180 AND 180);

-- A material is a job cost with a quantity. A NULL unit cost means nobody has entered the price yet.
ALTER TABLE job_costs ADD COLUMN quantity_milli INTEGER CHECK(quantity_milli > 0);
ALTER TABLE job_costs ADD COLUMN unit_cents INTEGER CHECK(unit_cents >= 0);

CREATE UNIQUE INDEX idx_jobs_number ON jobs(workspace_id,number);
CREATE INDEX idx_jobs_schedule ON jobs(workspace_id,scheduled_start);
CREATE INDEX idx_customers_name ON customers(workspace_id,name);
CREATE INDEX idx_customer_addresses_customer ON customer_addresses(workspace_id,customer_id);
CREATE INDEX idx_job_costs_job ON job_costs(workspace_id,job_id);
CREATE INDEX idx_job_notes_job ON job_notes(workspace_id,job_id);
CREATE INDEX idx_job_status_events_job ON job_status_events(workspace_id,job_id);
CREATE INDEX idx_payments_workspace ON payments(workspace_id,status,created_at);
