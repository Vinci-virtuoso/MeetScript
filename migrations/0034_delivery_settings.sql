-- delivery_settings: the owner's recap delivery policy, one row per account.
CREATE TABLE IF NOT EXISTS delivery_settings (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id),
  sender_policy  TEXT NOT NULL,
  guest_link_access  INTEGER NOT NULL,
  revision    INTEGER NOT NULL,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_settings_owner_id ON delivery_settings(owner_id);

-- delivery_suppressions: addresses that never receive a recap, with the reason they were removed.
CREATE TABLE IF NOT EXISTS delivery_suppressions (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id),
  email       TEXT NOT NULL,
  reason      TEXT,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_suppressions_owner_email ON delivery_suppressions(owner_id, email);
