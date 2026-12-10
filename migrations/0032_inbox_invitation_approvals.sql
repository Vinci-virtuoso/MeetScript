-- The parsed invitation fields the Inbox (S-19) reads, plus the owner's decision. inbound_messages
-- stays the one row per delivery (deduped by agent and fingerprint); these columns carry the
-- deterministic parser's output and the binding to a workspace. Append only: a change is a new file.
ALTER TABLE inbound_messages ADD COLUMN organizer_email TEXT;
ALTER TABLE inbound_messages ADD COLUMN organizer_domain TEXT;
ALTER TABLE inbound_messages ADD COLUMN organizer_signed_by TEXT;
ALTER TABLE inbound_messages ADD COLUMN title TEXT;
ALTER TABLE inbound_messages ADD COLUMN starts_at_utc INTEGER;
ALTER TABLE inbound_messages ADD COLUMN ends_at_utc INTEGER;
ALTER TABLE inbound_messages ADD COLUMN timezone TEXT;
ALTER TABLE inbound_messages ADD COLUMN meet_url TEXT;
ALTER TABLE inbound_messages ADD COLUMN calendar_uid TEXT;
ALTER TABLE inbound_messages ADD COLUMN sequence INTEGER;
ALTER TABLE inbound_messages ADD COLUMN recurrence_rule TEXT;
ALTER TABLE inbound_messages ADD COLUMN recipient_list_id TEXT;
ALTER TABLE inbound_messages ADD COLUMN recipient_list_revision INTEGER NOT NULL DEFAULT 0;
ALTER TABLE inbound_messages ADD COLUMN new_organizer INTEGER NOT NULL DEFAULT 0;
ALTER TABLE inbound_messages ADD COLUMN issue TEXT;
ALTER TABLE inbound_messages ADD COLUMN parse_detail TEXT;
ALTER TABLE inbound_messages ADD COLUMN event_id TEXT;

-- invitation_approvals: the owner's recorded decision. An approval names the organizer identity,
-- the workspace, the event revision, the consent policy and the recipient-list version it bound.
CREATE TABLE IF NOT EXISTS invitation_approvals (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id),
  invitation_id  TEXT NOT NULL,
  agent_id    TEXT NOT NULL,
  workspace_id  TEXT NOT NULL,
  organizer_email  TEXT NOT NULL,
  event_id    TEXT,
  event_revision  INTEGER NOT NULL,
  consent_version  TEXT NOT NULL,
  recipient_list_id  TEXT,
  recipient_list_revision  INTEGER NOT NULL,
  decision    TEXT NOT NULL,
  decided_at  INTEGER NOT NULL,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_invitation_approvals_invitation ON invitation_approvals(invitation_id);
CREATE INDEX IF NOT EXISTS idx_invitation_approvals_owner ON invitation_approvals(owner_id, decided_at);
