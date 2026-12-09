-- recipient_lists: an immutable approved recipient list revision for one meeting.
CREATE TABLE IF NOT EXISTS recipient_lists (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id),
  workspace_id  TEXT NOT NULL,
  meeting_id  TEXT NOT NULL,
  revision    INTEGER NOT NULL,
  fingerprint  TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_recipient_lists_meeting_revision ON recipient_lists(meeting_id, revision);
CREATE INDEX IF NOT EXISTS idx_recipient_lists_owner_id_updated_at ON recipient_lists(owner_id, updated_at);

-- recipient_list_entries: owner scoped rows.
CREATE TABLE IF NOT EXISTS recipient_list_entries (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id),
  list_id     TEXT NOT NULL,
  address_hash  TEXT NOT NULL,
  email       TEXT NOT NULL,
  revoked_at  INTEGER,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_recipient_entries_list ON recipient_list_entries(list_id, address_hash);
CREATE INDEX IF NOT EXISTS idx_recipient_list_entries_owner_id_updated_at ON recipient_list_entries(owner_id, updated_at);
