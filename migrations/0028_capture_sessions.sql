-- capture_sessions: one capture lifecycle per meeting and its recording chunks in R2.
CREATE TABLE IF NOT EXISTS capture_sessions (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id),
  workspace_id  TEXT NOT NULL,
  meeting_id  TEXT NOT NULL,
  state       TEXT NOT NULL,
  heartbeat_at  INTEGER,
  started_at  INTEGER,
  ended_at    INTEGER,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_capture_sessions_meeting ON capture_sessions(meeting_id);
CREATE INDEX IF NOT EXISTS idx_capture_sessions_owner_id_updated_at ON capture_sessions(owner_id, updated_at);

-- recording_chunks: owner scoped rows.
CREATE TABLE IF NOT EXISTS recording_chunks (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id),
  workspace_id  TEXT NOT NULL,
  meeting_id  TEXT NOT NULL,
  sequence    INTEGER NOT NULL,
  r2_key      TEXT NOT NULL,
  bytes       INTEGER NOT NULL,
  duration_ms  INTEGER NOT NULL,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_chunks_r2_key ON recording_chunks(r2_key);
CREATE UNIQUE INDEX IF NOT EXISTS idx_chunks_meeting_sequence ON recording_chunks(meeting_id, sequence);
CREATE INDEX IF NOT EXISTS idx_recording_chunks_owner_id_updated_at ON recording_chunks(owner_id, updated_at);
