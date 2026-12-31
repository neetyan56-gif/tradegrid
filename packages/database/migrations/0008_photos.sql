-- Mission 03.05 | work photos and walkthrough reports. Additive only: no table is dropped or rebuilt.
-- A photo is a row in files (what is stored) and one in job_files with the same id (which job it belongs to).
-- Where the person stood is deliberately not stored: job suggestions are worked out on the phone.

ALTER TABLE job_files ADD COLUMN category TEXT CHECK(category IN ('before','progress','after','issue','inspection','materials','other'));
ALTER TABLE job_files ADD COLUMN caption TEXT;
ALTER TABLE job_files ADD COLUMN taken_at TEXT;
CREATE INDEX idx_job_files_taken ON job_files(workspace_id,taken_at);

-- Photos waiting on a phone are locked with this key, given only to the member it belongs to while signed in.
CREATE TABLE photo_device_keys (
  membership_id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  secret TEXT NOT NULL,
  FOREIGN KEY(workspace_id,membership_id) REFERENCES memberships(workspace_id,id)
);

-- Reports a person approved. They are records, so they are never edited.
CREATE TABLE job_reports (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  job_id TEXT NOT NULL,
  approved_by TEXT NOT NULL REFERENCES users(id),
  content_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id,id),
  FOREIGN KEY(workspace_id,job_id) REFERENCES jobs(workspace_id,id)
);
CREATE INDEX idx_job_reports_job ON job_reports(workspace_id,job_id);
