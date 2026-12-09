-- meetings: one recorded or planned meeting and the workspace users who may read it.
CREATE TABLE IF NOT EXISTS meetings (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id),
  workspace_id  TEXT NOT NULL,
  agent_id    TEXT,
  event_id    TEXT,
  occurrence_id  TEXT,
  title       TEXT NOT NULL,
  meet_url    TEXT NOT NULL,
  meet_code   TEXT,
  status      TEXT NOT NULL,
  access      TEXT NOT NULL,
  duration_minutes  INTEGER NOT NULL,
  starts_at   INTEGER,
  ends_at     INTEGER,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_meetings_meet_code ON meetings(meet_code) WHERE meet_code IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_meetings_cursor ON meetings(workspace_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_meetings_owner_cursor ON meetings(owner_id, created_at DESC, id DESC);

-- meeting_grants: owner scoped rows.
CREATE TABLE IF NOT EXISTS meeting_grants (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id),
  workspace_id  TEXT NOT NULL,
  meeting_id  TEXT NOT NULL,
  user_id     TEXT NOT NULL,
  role        TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_meeting_grants_meeting_user ON meeting_grants(meeting_id, user_id);
CREATE INDEX IF NOT EXISTS idx_meeting_grants_owner_id_updated_at ON meeting_grants(owner_id, updated_at);
