-- agents: the user's email addressed attendee. One active agent per user; ids are text ULIDs.
CREATE TABLE IF NOT EXISTS agents (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id),
  user_id     TEXT NOT NULL,
  display_name  TEXT NOT NULL,
  address     TEXT NOT NULL,
  status      TEXT NOT NULL,
  default_workspace_id  TEXT,
  organizer_policy_id  TEXT,
  revision    INTEGER NOT NULL,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_agents_user_id ON agents(user_id);
CREATE INDEX IF NOT EXISTS idx_agents_owner_id_updated_at ON agents(owner_id, updated_at);
