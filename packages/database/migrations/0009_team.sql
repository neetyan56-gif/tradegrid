-- Mission 03.06 | employee details and invitations. Additive only: no table is created, dropped or rebuilt.
-- The planned security/privacy migration takes the next free number after this one.

-- What the business knows about a person who works there. Pay stays in private_wages, which only the owner can read.
ALTER TABLE memberships ADD COLUMN job_title TEXT;
ALTER TABLE memberships ADD COLUMN phone TEXT;

-- What the owner typed for someone who has not joined yet. The link itself is never stored, only its SHA-256 hash.
ALTER TABLE invitations ADD COLUMN display_name TEXT;
ALTER TABLE invitations ADD COLUMN job_title TEXT;
ALTER TABLE invitations ADD COLUMN phone TEXT;
CREATE INDEX idx_invitations_workspace ON invitations(workspace_id,email_normalized);
