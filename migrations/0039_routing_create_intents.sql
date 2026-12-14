-- No foreign key to the account: an unacknowledged POST can outlive it.
CREATE TABLE routing_create_intents (
  address TEXT PRIMARY KEY NOT NULL COLLATE NOCASE,
  agent_id TEXT NOT NULL,
  worker TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER NOT NULL
);
CREATE INDEX idx_routing_intents_due ON routing_create_intents(next_attempt_at);

-- Once active, routing_rule_id is the durable cleanup authority instead.
CREATE TRIGGER agents_routing_active AFTER UPDATE OF address_status ON agents
WHEN NEW.address_status = 'active' AND NEW.routing_rule_id IS NOT NULL
BEGIN
  DELETE FROM routing_create_intents WHERE address = NEW.address AND agent_id = NEW.id;
END;

-- Move a known rule id to the existing retry queue in the rotation transaction.
CREATE TRIGGER agents_routing_rotated AFTER UPDATE OF address ON agents
WHEN lower(NEW.address) != lower(OLD.address) AND OLD.routing_rule_id IS NOT NULL
BEGIN
  INSERT OR IGNORE INTO routing_rule_cleanup(rule_id, created_at) VALUES (OLD.routing_rule_id, unixepoch() * 1000);
  UPDATE agents SET routing_rule_id = NULL, address_status = 'pending' WHERE id = NEW.id AND owner_id = NEW.owner_id;
END;

-- Older rotations left the previous address's id on the pending row.
INSERT OR IGNORE INTO routing_rule_cleanup(rule_id, created_at)
SELECT routing_rule_id, updated_at FROM agents WHERE address_status = 'pending' AND routing_rule_id IS NOT NULL;
UPDATE agents SET routing_rule_id = NULL WHERE address_status = 'pending' AND routing_rule_id IS NOT NULL;
