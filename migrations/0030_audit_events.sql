-- audit_events: the minimum lawful non content audit trail and the deletion jobs.
CREATE TABLE IF NOT EXISTS audit_events (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id),
  workspace_id  TEXT NOT NULL,
  kind        TEXT NOT NULL,
  subject     TEXT NOT NULL,
  detail      TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_workspace ON audit_events(workspace_id, created_at);
CREATE INDEX IF NOT EXISTS idx_audit_events_owner_id_created_at ON audit_events(owner_id, created_at);

-- deletion_jobs: owner scoped rows.
CREATE TABLE IF NOT EXISTS deletion_jobs (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id),
  workspace_id  TEXT NOT NULL,
  state       TEXT NOT NULL,
  requested_at  INTEGER NOT NULL,
  completed_at  INTEGER,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_deletion_status ON deletion_jobs(state, requested_at);
CREATE INDEX IF NOT EXISTS idx_deletion_jobs_owner_id_updated_at ON deletion_jobs(owner_id, updated_at);
