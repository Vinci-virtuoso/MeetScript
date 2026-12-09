-- meeting_occurrences: one scheduled attendance of a meeting event at a normalized UTC time.
CREATE TABLE IF NOT EXISTS meeting_occurrences (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id),
  workspace_id  TEXT NOT NULL,
  event_id    TEXT NOT NULL,
  agent_id    TEXT NOT NULL,
  recurrence_key  TEXT NOT NULL,
  starts_at_utc  INTEGER NOT NULL,
  ends_at_utc  INTEGER NOT NULL,
  state       TEXT NOT NULL,
  revision    INTEGER NOT NULL,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_occurrences_due ON meeting_occurrences(starts_at_utc, state);
CREATE INDEX IF NOT EXISTS idx_occurrences_agent ON meeting_occurrences(agent_id);
CREATE INDEX IF NOT EXISTS idx_meeting_occurrences_owner_id_starts_at ON meeting_occurrences(owner_id, starts_at_utc);
