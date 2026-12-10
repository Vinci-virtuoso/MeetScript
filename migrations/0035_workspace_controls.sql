-- workspace controls: the workspace's default time zone and the cleanup steps of a deletion job.
-- A deletion tombstones the workspace first (workspaces.deleted_at) and then records one row per
-- cleanup step, so the settings page can show which step finished and which one failed. Nothing is
-- reported as complete while one step is not done.
ALTER TABLE workspaces ADD COLUMN time_zone TEXT;

CREATE TABLE IF NOT EXISTS deletion_job_steps (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id),
  job_id      TEXT NOT NULL,
  step        TEXT NOT NULL,
  state       TEXT NOT NULL,
  attempts    INTEGER NOT NULL,
  detail      TEXT,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_deletion_steps_job_step ON deletion_job_steps(job_id, step);
CREATE INDEX IF NOT EXISTS idx_deletion_job_steps_owner_id_updated_at ON deletion_job_steps(owner_id, updated_at);
