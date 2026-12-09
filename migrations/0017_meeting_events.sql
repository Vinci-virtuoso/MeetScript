-- meeting_events: one normalized calendar event, deduped by workspace and calendar uid.
CREATE TABLE IF NOT EXISTS meeting_events (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id),
  workspace_id  TEXT NOT NULL,
  agent_id    TEXT NOT NULL,
  calendar_uid  TEXT NOT NULL,
  organizer_email  TEXT,
  source      TEXT NOT NULL,
  title       TEXT NOT NULL,
  timezone    TEXT NOT NULL,
  starts_at_utc  INTEGER NOT NULL,
  ends_at_utc  INTEGER NOT NULL,
  recurrence_rule  TEXT,
  cancelled_at  INTEGER,
  revision    INTEGER NOT NULL,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_meeting_events_workspace_uid ON meeting_events(workspace_id, calendar_uid);
CREATE INDEX IF NOT EXISTS idx_meeting_events_agent ON meeting_events(agent_id);
CREATE INDEX IF NOT EXISTS idx_meeting_events_owner_id_updated_at ON meeting_events(owner_id, updated_at);
