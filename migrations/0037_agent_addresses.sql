ALTER TABLE agents ADD COLUMN address_status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE agents ADD COLUMN routing_rule_id TEXT;
CREATE UNIQUE INDEX idx_agents_address ON agents(lower(address));
CREATE TABLE retired_agent_addresses (
  address TEXT PRIMARY KEY COLLATE NOCASE,
  retired_at INTEGER NOT NULL
);

CREATE TRIGGER agents_address_insert BEFORE INSERT ON agents
WHEN EXISTS (SELECT 1 FROM retired_agent_addresses WHERE address = NEW.address)
BEGIN
  SELECT RAISE(ABORT, 'retired agent address');
END;
CREATE TRIGGER agents_address_change BEFORE UPDATE OF address ON agents
WHEN lower(OLD.address) != lower(NEW.address)
BEGIN
  SELECT RAISE(ABORT, 'retired agent address') WHERE EXISTS (SELECT 1 FROM retired_agent_addresses WHERE address = NEW.address);
  INSERT INTO retired_agent_addresses VALUES (lower(OLD.address), unixepoch() * 1000);
END;
CREATE TRIGGER agents_address_delete AFTER DELETE ON agents
BEGIN
  INSERT OR IGNORE INTO retired_agent_addresses VALUES (lower(OLD.address), unixepoch() * 1000);
END;
