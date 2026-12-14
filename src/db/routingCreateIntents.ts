import type { Agent } from './agents.js';

export async function claimRoutingCreate(db: D1Database, agent: Agent, worker: string, at: number) {
  // Fence both the first POST and retries on the current pending address.
  const result = await db.prepare(`INSERT INTO routing_create_intents(address, agent_id, worker, next_attempt_at)
    SELECT address, id, ?, ? + 300000 FROM agents
    WHERE owner_id = ? AND id = ? AND address = ? AND address_status = 'pending'
    ON CONFLICT(address) DO UPDATE SET attempts = attempts + 1,
      next_attempt_at = ? + min(86400000, 300000 * (1 << min(attempts + 1, 9)))
    WHERE next_attempt_at <= ? AND agent_id = excluded.agent_id AND worker = excluded.worker`)
    .bind(worker, at, agent.ownerId, agent.id, agent.address, at, at).run();
  return result.meta.changes > 0;
}

export async function dueRetiredIntents(db: D1Database, at: number) {
  const rows = await db.prepare(`SELECT i.address, i.agent_id, i.worker FROM routing_create_intents i
    JOIN retired_agent_addresses r ON r.address = i.address
    WHERE i.next_attempt_at <= ? ORDER BY i.next_attempt_at LIMIT 10`).bind(at)
    .all<{ address: string; agent_id: string; worker: string }>();
  return rows.results;
}

export function deferIntent(db: D1Database, address: string, at: number) {
  return db.prepare(`UPDATE routing_create_intents SET attempts = attempts + 1,
    next_attempt_at = ? + min(86400000, 300000 * (1 << min(attempts, 9))) WHERE address = ?`).bind(at, address).run();
}

export function forgetIntent(db: D1Database, address: string) {
  return db.prepare('DELETE FROM routing_create_intents WHERE address = ?').bind(address).run();
}
