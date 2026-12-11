// agents repository. Every query filters by owner_id: a agents row never leaves its owner's scope here.
import { newId, nowMs } from "./ids.js";

type AddressStatus = "pending" | "active";

export interface AgentRow {
  address_status: AddressStatus;
  routing_rule_id: string | null;
  id: string;
  owner_id: string;
  user_id: string;
  display_name: string;
  address: string;
  status: string;
  default_workspace_id: string | null;
  organizer_policy_id: string | null;
  revision: number;
  created_at: number;
  updated_at: number;
}

export interface Agent {
  addressStatus: AddressStatus;
  routingRuleId: string | null;
  id: string;
  ownerId: string;
  userId: string;
  displayName: string;
  address: string;
  status: string;
  defaultWorkspaceId: string | null;
  organizerPolicyId: string | null;
  revision: number;
  createdAt: number;
  updatedAt: number;
}

export interface NewAgent {
  addressStatus?: AddressStatus;
  ownerId: string;
  userId: string;
  displayName: string;
  address: string;
  status: string;
  defaultWorkspaceId?: string | null;
  organizerPolicyId?: string | null;
  revision: number;
}

export function toAgent(row: AgentRow): Agent {
  return {
    id: row.id,
    addressStatus: row.address_status,
    routingRuleId: row.routing_rule_id,
    ownerId: row.owner_id,
    userId: row.user_id,
    displayName: row.display_name,
    address: row.address,
    status: row.status,
    defaultWorkspaceId: row.default_workspace_id,
    organizerPolicyId: row.organizer_policy_id,
    revision: row.revision,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listAgents(db: D1Database, ownerId: string, limit = 100): Promise<Agent[]> {
  const { results } = await db
    .prepare("SELECT * FROM agents WHERE owner_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?")
    .bind(ownerId, limit)
    .all<AgentRow>();
  return results.map(toAgent);
}

export async function countAgents(db: D1Database, ownerId: string): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM agents WHERE owner_id = ?").bind(ownerId).first<{ n: number }>();
  return row?.n ?? 0;
}

export async function findAgent(db: D1Database, ownerId: string, id: string): Promise<Agent | null> {
  const row = await db.prepare("SELECT * FROM agents WHERE id = ? AND owner_id = ?").bind(id, ownerId).first<AgentRow>();
  return row ? toAgent(row) : null;
}

/**
 * Resolve the Email Routing envelope before reading mail. Look up all statuses so an
 * ambiguous address never routes to an owner, even if only one of the matches is active.
 */
export async function findAgentByInboundAddress(db: D1Database, address: string): Promise<Agent | null> {
  const { results } = await db
    .prepare("SELECT * FROM agents WHERE lower(address) = lower(?) LIMIT 2")
    .bind(address)
    .all<AgentRow>();
  const [row] = results;
  if (results.length !== 1 || row?.address_status !== "active") return null;
  return toAgent(row);
}

export async function createAgent(db: D1Database, input: NewAgent): Promise<Agent> {
  const now = nowMs();
  const agent: Agent = {
    id: newId(),
    addressStatus: input.addressStatus ?? "active",
    routingRuleId: null,
    ownerId: input.ownerId,
    userId: input.userId,
    displayName: input.displayName,
    address: input.address,
    status: input.status,
    defaultWorkspaceId: input.defaultWorkspaceId ?? null,
    organizerPolicyId: input.organizerPolicyId ?? null,
    revision: input.revision,
    createdAt: now,
    updatedAt: now,
  };
  await db
    .prepare("INSERT INTO agents (id, owner_id, user_id, display_name, address, status, default_workspace_id, organizer_policy_id, revision, created_at, updated_at, address_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(agent.id, agent.ownerId, agent.userId, agent.displayName, agent.address, agent.status, agent.defaultWorkspaceId, agent.organizerPolicyId, agent.revision, now, now, agent.addressStatus)
    .run();
  return agent;
}

export async function updateAgent(
  db: D1Database,
  ownerId: string,
  id: string,
  patch: Partial<Omit<NewAgent, "ownerId">>,
): Promise<Agent | null> {
  const current = await findAgent(db, ownerId, id);
  if (!current) return null;
  const next: Agent = { ...current, updatedAt: nowMs() };
  if (patch.userId !== undefined) next.userId = patch.userId;
  if (patch.displayName !== undefined) next.displayName = patch.displayName;
  if (patch.address !== undefined) next.address = patch.address;
  if (patch.status !== undefined) next.status = patch.status;
  if (patch.defaultWorkspaceId !== undefined) next.defaultWorkspaceId = patch.defaultWorkspaceId;
  if (patch.organizerPolicyId !== undefined) next.organizerPolicyId = patch.organizerPolicyId;
  if (patch.revision !== undefined) next.revision = patch.revision;
  await db
    .prepare("UPDATE agents SET user_id = ?, display_name = ?, address = ?, status = ?, default_workspace_id = ?, organizer_policy_id = ?, revision = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
    .bind(next.userId, next.displayName, next.address, next.status, next.defaultWorkspaceId, next.organizerPolicyId, next.revision, next.updatedAt, id, ownerId)
    .run();
  return next;
}

export async function deleteAgent(db: D1Database, ownerId: string, id: string): Promise<boolean> {
  const result = await db.prepare("DELETE FROM agents WHERE id = ? AND owner_id = ?").bind(id, ownerId).run();
  return (result.meta.changes ?? 0) > 0;
}

// Only the cron discovers candidates across owners. All subsequent writes fence on owner and address.
export async function addressCandidates(db: D1Database, domain: string): Promise<Agent[]> {
  const rows = await db.prepare(`SELECT * FROM agents WHERE address_status = 'pending'
    OR lower(substr(address, instr(address, '@') + 1)) != lower(?) ORDER BY updated_at, id LIMIT 10`)
    .bind(domain).all<AgentRow>();
  return rows.results.map(toAgent);
}

export async function rotateAddress(db: D1Database, agent: Agent, address: string) {
  const result = await db.prepare(`UPDATE agents SET address = ?, address_status = 'pending',
    updated_at = ? WHERE owner_id = ? AND id = ? AND address = ?`).bind(address, nowMs(), agent.ownerId, agent.id, agent.address).run();
  return result.meta.changes > 0;
}

export async function recordRoutingAttempt(db: D1Database, agent: Agent, ruleId: string | null) {
  await db.prepare(`UPDATE agents SET routing_rule_id = coalesce(?, routing_rule_id), address_status = ?, updated_at = ?
    WHERE owner_id = ? AND id = ? AND address = ? AND address_status = 'pending'`)
    .bind(ruleId, ruleId ? 'active' : 'pending', nowMs(), agent.ownerId, agent.id, agent.address).run();
}

/** One agent per user (the unique index is the authority; this is the read path). */
export async function findAgentByUserId(db: D1Database, ownerId: string, userId: string): Promise<Agent | null> {
  const row = await db.prepare("SELECT * FROM agents WHERE user_id = ? AND owner_id = ?").bind(userId, ownerId).first<AgentRow>();
  return row ? toAgent(row) : null;
}
