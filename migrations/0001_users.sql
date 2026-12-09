-- users: one row per account. Created by loginbase's onVerified hook (src/server/auth/login.ts).
-- id is a text ULID; timestamps are integer milliseconds since the epoch (UTC).
-- No plan or pro_until: payments is not selected and the PRD has no plan.
CREATE TABLE IF NOT EXISTS users (
  id          TEXT PRIMARY KEY,
  email       TEXT NOT NULL,
  github_id   TEXT,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_github_id ON users(github_id);
