-- usage_reservations: one idempotent capture dispatch reservation per workspace and dispatch key.
CREATE TABLE IF NOT EXISTS usage_reservations (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id),
  workspace_id  TEXT NOT NULL,
  dispatch_key  TEXT NOT NULL,
  reserved_seconds  INTEGER NOT NULL,
  state       TEXT NOT NULL,
  expires_at  INTEGER,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_usage_reservations_workspace_key ON usage_reservations(workspace_id, dispatch_key);
CREATE INDEX IF NOT EXISTS idx_usage_reservations_owner_id_created_at ON usage_reservations(owner_id, created_at);
