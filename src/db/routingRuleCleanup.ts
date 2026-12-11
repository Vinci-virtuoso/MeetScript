// Enqueued inside the user cascade, before the agent's rule id is lost.
export function enqueueOwnerRule(db: D1Database, ownerId: string, at: number) {
  return db.prepare(`INSERT INTO routing_rule_cleanup (rule_id, created_at)
    SELECT routing_rule_id, ? FROM agents WHERE owner_id = ? AND routing_rule_id IS NOT NULL
    RETURNING rule_id`).bind(at, ownerId);
}

export async function dueRules(db: D1Database, at: number) {
  const rows = await db.prepare(`SELECT rule_id FROM routing_rule_cleanup WHERE next_attempt_at <= ?
    ORDER BY next_attempt_at, created_at LIMIT 10`).bind(at).all<{ rule_id: string }>();
  return rows.results;
}

export function deferRule(db: D1Database, id: string, at: number) {
  // Start at five minutes and cap the interval so eventual recovery is discovered.
  return db.prepare(`UPDATE routing_rule_cleanup SET attempts = attempts + 1,
    next_attempt_at = ? + min(86400000, 300000 * (1 << min(attempts, 9))) WHERE rule_id = ?`).bind(at, id).run();
}

export function forgetRule(db: D1Database, id: string) {
  return db.prepare("DELETE FROM routing_rule_cleanup WHERE rule_id = ?").bind(id).run();
}
