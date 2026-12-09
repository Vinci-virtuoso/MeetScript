-- conversations: one cited chat thread, its messages and their citations.
CREATE TABLE IF NOT EXISTS conversations (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id),
  workspace_id  TEXT NOT NULL,
  scope       TEXT NOT NULL,
  title       TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_conversations_owner_id_updated_at ON conversations(owner_id, updated_at);

-- messages: owner scoped rows.
CREATE TABLE IF NOT EXISTS messages (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id),
  workspace_id  TEXT NOT NULL,
  conversation_id  TEXT NOT NULL,
  role        TEXT NOT NULL,
  body        TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_messages_owner_id_created_at ON messages(owner_id, created_at);

-- chat_citations: owner scoped rows.
CREATE TABLE IF NOT EXISTS chat_citations (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id),
  workspace_id  TEXT NOT NULL,
  conversation_id  TEXT NOT NULL,
  message_id  TEXT NOT NULL,
  meeting_id  TEXT NOT NULL,
  segment_id  TEXT NOT NULL,
  label       TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chat_citations_message ON chat_citations(message_id);
CREATE INDEX IF NOT EXISTS idx_chat_citations_owner_id_updated_at ON chat_citations(owner_id, updated_at);
