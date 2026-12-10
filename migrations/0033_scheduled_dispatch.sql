-- 0033: the scheduled attendance lane (S-20). An occurrence carries the event revision it was
-- approved against, the recording disclosure it agreed to, the Meet link the agent joins, and the
-- dispatch fence that lets at most one bot start. Append only: a change is a new file.
ALTER TABLE meeting_occurrences ADD COLUMN event_revision INTEGER NOT NULL DEFAULT 1;
ALTER TABLE meeting_occurrences ADD COLUMN consent_version TEXT;
ALTER TABLE meeting_occurrences ADD COLUMN meet_url TEXT;
ALTER TABLE meeting_occurrences ADD COLUMN dispatch_key TEXT;
ALTER TABLE meeting_occurrences ADD COLUMN dispatched_at INTEGER;
ALTER TABLE meeting_occurrences ADD COLUMN cancelled_at INTEGER;
ALTER TABLE meeting_occurrences ADD COLUMN cancelled_by TEXT;
ALTER TABLE meeting_occurrences ADD COLUMN blocked_reason TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_meeting_occurrences_dispatch_key ON meeting_occurrences(dispatch_key);
CREATE INDEX IF NOT EXISTS idx_meeting_occurrences_agent_starts_at ON meeting_occurrences(agent_id, starts_at_utc);
CREATE UNIQUE INDEX IF NOT EXISTS idx_usage_reservations_dispatch_key ON usage_reservations(dispatch_key);
