-- agent_prefs: one row per account for the agent's notification switches. A missing row is the
-- default, so a new account has the recap failure email off and nothing is written until the owner
-- turns it on. The row is owner scoped like every other product table.
CREATE TABLE IF NOT EXISTS agent_prefs (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id),
  recap_failure_email  INTEGER NOT NULL DEFAULT 0,
  revision    INTEGER NOT NULL,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_agent_prefs_owner_id ON agent_prefs(owner_id);
