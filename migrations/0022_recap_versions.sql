-- recap_versions: one rendered recap with the exact minutes and transcript versions it cites.
CREATE TABLE IF NOT EXISTS recap_versions (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id),
  workspace_id  TEXT NOT NULL,
  meeting_id  TEXT NOT NULL,
  version     INTEGER NOT NULL,
  minutes_version  INTEGER NOT NULL,
  transcript_version  INTEGER NOT NULL,
  completeness  TEXT NOT NULL,
  artifact_hash  TEXT NOT NULL,
  source_expires_at  INTEGER,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_recap_versions_meeting_version ON recap_versions(meeting_id, version);
CREATE INDEX IF NOT EXISTS idx_recap_versions_owner_id_updated_at ON recap_versions(owner_id, updated_at);

-- recap_deliveries: owner scoped rows.
CREATE TABLE IF NOT EXISTS recap_deliveries (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id),
  workspace_id  TEXT NOT NULL,
  meeting_id  TEXT NOT NULL,
  recap_version  INTEGER NOT NULL,
  recipient_email  TEXT NOT NULL,
  send_intent_id  TEXT NOT NULL,
  status      TEXT NOT NULL,
  attempts    INTEGER NOT NULL,
  available_at  INTEGER NOT NULL,
  provider_key  TEXT,
  last_error  TEXT,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_deliveries_intent ON recap_deliveries(meeting_id, recap_version, recipient_email, send_intent_id);
CREATE INDEX IF NOT EXISTS idx_deliveries_retry ON recap_deliveries(status, available_at);
CREATE INDEX IF NOT EXISTS idx_deliveries_meeting ON recap_deliveries(meeting_id);
CREATE INDEX IF NOT EXISTS idx_recap_deliveries_owner_id_updated_at ON recap_deliveries(owner_id, updated_at);
