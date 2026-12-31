-- Mission 03.07 | invoices, payments, expenses and billing details. Additive only: no table is dropped or rebuilt.
-- Money is whole cents. Rates are thousandths of a percent: 13000 is 13%, 9975 is 9.975%.

-- What a business prints on its invoices, and its starting values for new ones. Owner-only, so it is kept away from workspaces.
CREATE TABLE billing_settings (
  workspace_id TEXT PRIMARY KEY NOT NULL REFERENCES workspaces(id),
  email TEXT,
  phone TEXT,
  address TEXT,
  tax_number TEXT,
  -- What customers pay for an hour of work. Never the same thing as private_wages.
  labour_rate_cents INTEGER CHECK(labour_rate_cents >= 0),
  labour_rate_currency TEXT,
  taxes_json TEXT NOT NULL DEFAULT '[]',
  terms_days INTEGER NOT NULL DEFAULT 30 CHECK(terms_days BETWEEN 0 AND 365),
  notes TEXT,
  -- A small JPEG as base64, so a logo needs no file storage.
  logo TEXT
);

-- subtotal_cents is after the discount and before tax, because 0001 requires total = subtotal + tax.
ALTER TABLE invoices ADD COLUMN issue_date TEXT;
ALTER TABLE invoices ADD COLUMN due_date TEXT;
ALTER TABLE invoices ADD COLUMN work TEXT;
ALTER TABLE invoices ADD COLUMN notes TEXT;
ALTER TABLE invoices ADD COLUMN discount_rate INTEGER CHECK(discount_rate BETWEEN 1 AND 100000);
ALTER TABLE invoices ADD COLUMN discount_cents INTEGER NOT NULL DEFAULT 0 CHECK(discount_cents >= 0);
ALTER TABLE invoices ADD COLUMN taxes_json TEXT NOT NULL DEFAULT '[]';
-- The business and customer details as they were when the invoice was marked as sent.
ALTER TABLE invoices ADD COLUMN parties_json TEXT;
ALTER TABLE invoices ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE invoice_items ADD COLUMN kind TEXT NOT NULL DEFAULT 'charge' CHECK(kind IN ('labour','material','charge'));
ALTER TABLE invoice_items ADD COLUMN position INTEGER NOT NULL DEFAULT 0;

-- payments.created_at is when the money was received. provider_reference stays empty for payments the owner wrote down.
ALTER TABLE payments ADD COLUMN method TEXT CHECK(method IN ('cash','cheque','e_transfer','bank_transfer','card','other'));
ALTER TABLE payments ADD COLUMN note TEXT;

-- job_costs.category cannot store the newer categories without rebuilding the table. kind carries those, as jobs.hold_state does.
-- job_costs.created_at is the day the money was spent. tax_cents is part of amount_cents, not on top of it.
ALTER TABLE job_costs ADD COLUMN kind TEXT CHECK(kind IN ('equipment','fuel','travel','subcontractor'));
ALTER TABLE job_costs ADD COLUMN supplier TEXT;
ALTER TABLE job_costs ADD COLUMN tax_cents INTEGER NOT NULL DEFAULT 0 CHECK(tax_cents >= 0);
-- What the customer pays: for one unit of a material, or for the whole of any other cost. Empty means nobody decided yet.
ALTER TABLE job_costs ADD COLUMN sell_cents INTEGER CHECK(sell_cents >= 0);
ALTER TABLE job_costs ADD COLUMN receipt_file_id TEXT REFERENCES files(id);

CREATE INDEX idx_invoices_job ON invoices(workspace_id,job_id);
CREATE INDEX idx_invoice_items_invoice ON invoice_items(workspace_id,invoice_id);
CREATE INDEX idx_payments_invoice ON payments(workspace_id,invoice_id);
CREATE INDEX idx_job_costs_spent ON job_costs(workspace_id,created_at);
