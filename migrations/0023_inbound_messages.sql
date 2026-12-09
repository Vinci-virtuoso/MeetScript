-- inbound_messages: one received invitation, deduped by agent and fingerprint.
CREATE TABLE IF NOT EXISTS inbound_messages (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id),
  agent_id    TEXT NOT NULL,
  workspace_id  TEXT,
  fingerprint  TEXT NOT NULL,
  received_at  INTEGER NOT NULL,
  from_address  TEXT NOT NULL,
  subject     TEXT NOT NULL,
  parse_state  TEXT NOT NULL,
  payload_key  TEXT,
  payload_expires_at  INTEGER,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_inbound_fingerprint ON inbound_messages(agent_id, fingerprint);
CREATE INDEX IF NOT EXISTS idx_inbound_agent ON inbound_messages(agent_id, received_at);
CREATE INDEX IF NOT EXISTS idx_inbound_messages_owner_id_received_at ON inbound_messages(owner_id, received_at);
