-- workspaces: the tenant that scopes events, meetings, minutes, grants and delivery.
CREATE TABLE IF NOT EXISTS workspaces (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id),
  name        TEXT NOT NULL,
  consent_version  TEXT,
  privacy_audio_days  INTEGER NOT NULL,
  privacy_content_days  INTEGER NOT NULL,
  disclosure_version  TEXT,
  deleted_at  INTEGER,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_workspaces_owner_id_updated_at ON workspaces(owner_id, updated_at);

-- workspace_members: owner scoped rows.
CREATE TABLE IF NOT EXISTS workspace_members (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id),
  workspace_id  TEXT NOT NULL,
  email       TEXT NOT NULL,
  role        TEXT NOT NULL,
  verified_at  INTEGER,
  revoked_at  INTEGER,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_workspace_members_workspace_email ON workspace_members(workspace_id, email);
CREATE INDEX IF NOT EXISTS idx_workspace_members_owner_id_updated_at ON workspace_members(owner_id, updated_at);
