CREATE TABLE routing_rule_cleanup (
  rule_id TEXT PRIMARY KEY NOT NULL,
  created_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_routing_cleanup_due ON routing_rule_cleanup(next_attempt_at, created_at);
