-- minutes: the cited summary of a meeting, versioned with its source transcript version.
CREATE TABLE IF NOT EXISTS minutes (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id),
  workspace_id  TEXT NOT NULL,
  meeting_id  TEXT NOT NULL,
  version     INTEGER NOT NULL,
  transcript_version  INTEGER NOT NULL,
  body        TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_minutes_meeting_version ON minutes(workspace_id, meeting_id, version);
CREATE INDEX IF NOT EXISTS idx_minutes_owner_id_updated_at ON minutes(owner_id, updated_at);

-- action_items: owner scoped rows.
CREATE TABLE IF NOT EXISTS action_items (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id),
  workspace_id  TEXT NOT NULL,
  meeting_id  TEXT NOT NULL,
  title       TEXT NOT NULL,
  assignee_id  TEXT,
  due_date    INTEGER,
  status      TEXT NOT NULL,
  revision    INTEGER NOT NULL,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_actions_owner ON action_items(owner_id, status);
CREATE INDEX IF NOT EXISTS idx_actions_meeting ON action_items(meeting_id);
