-- action_items: the Actions page reads the owner's open rows by status and due date.
CREATE INDEX IF NOT EXISTS idx_actions_owner_due ON action_items(owner_id, status, due_date);
