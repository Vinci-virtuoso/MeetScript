-- meeting_guest_grants: a per meeting, per recipient read grant with a token hash and an expiry.
CREATE TABLE IF NOT EXISTS meeting_guest_grants (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id),
  workspace_id  TEXT NOT NULL,
  meeting_id  TEXT NOT NULL,
  email       TEXT NOT NULL,
  grant_token_hash  TEXT NOT NULL,
  permissions  TEXT NOT NULL,
  expires_at  INTEGER NOT NULL,
  revoked_at  INTEGER,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_guest_grants_token ON meeting_guest_grants(grant_token_hash);
CREATE INDEX IF NOT EXISTS idx_guest_grants_meeting ON meeting_guest_grants(meeting_id);
CREATE INDEX IF NOT EXISTS idx_meeting_guest_grants_owner_id_expires_at ON meeting_guest_grants(owner_id, expires_at);
