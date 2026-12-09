-- transcripts: one versioned transcript of a meeting and its segments.
CREATE TABLE IF NOT EXISTS transcripts (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id),
  workspace_id  TEXT NOT NULL,
  meeting_id  TEXT NOT NULL,
  version     INTEGER NOT NULL,
  language    TEXT NOT NULL,
  model       TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_transcripts_meeting_version ON transcripts(workspace_id, meeting_id, version);
CREATE INDEX IF NOT EXISTS idx_transcripts_owner_id_updated_at ON transcripts(owner_id, updated_at);

-- transcript_segments: owner scoped rows.
CREATE TABLE IF NOT EXISTS transcript_segments (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id),
  workspace_id  TEXT NOT NULL,
  meeting_id  TEXT NOT NULL,
  version     INTEGER NOT NULL,
  sequence    INTEGER NOT NULL,
  starts_ms   INTEGER NOT NULL,
  ends_ms     INTEGER NOT NULL,
  speaker     TEXT NOT NULL,
  text        TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_transcript_segments_meeting ON transcript_segments(workspace_id, meeting_id, version, sequence);
CREATE INDEX IF NOT EXISTS idx_transcript_segments_owner_id_meeting ON transcript_segments(owner_id, meeting_id);
