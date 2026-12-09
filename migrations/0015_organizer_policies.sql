-- organizer_policies: the organizer authority that approved automatic recaps for one agent.
CREATE TABLE IF NOT EXISTS organizer_policies (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id),
  agent_id    TEXT NOT NULL,
  organizer_email  TEXT NOT NULL,
  scope       TEXT NOT NULL,
  recipient_mode  TEXT NOT NULL,
  revision    INTEGER NOT NULL,
  revoked_at  INTEGER,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_organizer_policies_agent_id ON organizer_policies(agent_id);
CREATE INDEX IF NOT EXISTS idx_organizer_policies_owner_id_updated_at ON organizer_policies(owner_id, updated_at);
