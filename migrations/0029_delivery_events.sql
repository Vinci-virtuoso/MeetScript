-- delivery_events: authenticated provider events for one recap delivery.
CREATE TABLE IF NOT EXISTS delivery_events (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id),
  workspace_id  TEXT NOT NULL,
  delivery_id  TEXT NOT NULL,
  provider_event_id  TEXT,
  kind        TEXT NOT NULL,
  occurred_at  INTEGER NOT NULL,
  payload     TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_events_provider ON delivery_events(provider_event_id) WHERE provider_event_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_delivery_events_delivery ON delivery_events(delivery_id, occurred_at);
CREATE INDEX IF NOT EXISTS idx_delivery_events_owner_id_updated_at ON delivery_events(owner_id, updated_at);
