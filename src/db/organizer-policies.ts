// organizer_policies repository. Every query filters by owner_id: a organizer_policies row never leaves its owner's scope here.
import { newId, nowMs } from "./ids.js";

export interface OrganizerPolicyRow {
  id: string;
  owner_id: string;
  agent_id: string;
  organizer_email: string;
  scope: string;
  recipient_mode: string;
  revision: number;
  revoked_at: number | null;
  created_at: number;
  updated_at: number;
}

export interface OrganizerPolicy {
  id: string;
  ownerId: string;
  agentId: string;
  organizerEmail: string;
  scope: string;
  recipientMode: string;
  revision: number;
  revokedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface NewOrganizerPolicy {
  ownerId: string;
  agentId: string;
  organizerEmail: string;
  scope: string;
  recipientMode: string;
  revision: number;
  revokedAt?: number | null;
}

export function toOrganizerPolicy(row: OrganizerPolicyRow): OrganizerPolicy {
  return {
    id: row.id,
    ownerId: row.owner_id,
    agentId: row.agent_id,
    organizerEmail: row.organizer_email,
    scope: row.scope,
    recipientMode: row.recipient_mode,
    revision: row.revision,
    revokedAt: row.revoked_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listOrganizerPolicies(db: D1Database, ownerId: string, limit = 100): Promise<OrganizerPolicy[]> {
  const { results } = await db
    .prepare("SELECT * FROM organizer_policies WHERE owner_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?")
    .bind(ownerId, limit)
    .all<OrganizerPolicyRow>();
  return results.map(toOrganizerPolicy);
}

export async function countOrganizerPolicies(db: D1Database, ownerId: string): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM organizer_policies WHERE owner_id = ?").bind(ownerId).first<{ n: number }>();
  return row?.n ?? 0;
}

export async function findOrganizerPolicy(db: D1Database, ownerId: string, id: string): Promise<OrganizerPolicy | null> {
  const row = await db.prepare("SELECT * FROM organizer_policies WHERE id = ? AND owner_id = ?").bind(id, ownerId).first<OrganizerPolicyRow>();
  return row ? toOrganizerPolicy(row) : null;
}

/** One standing policy per organizer per agent; the route upserts through this read. */
export async function findOrganizerPolicyByEmail(db: D1Database, ownerId: string, agentId: string, email: string): Promise<OrganizerPolicy | null> {
  const row = await db.prepare("SELECT * FROM organizer_policies WHERE agent_id = ? AND organizer_email = ? AND owner_id = ? ORDER BY updated_at DESC, id DESC LIMIT 1").bind(agentId, email.trim().toLowerCase(), ownerId).first<OrganizerPolicyRow>();
  return row ? toOrganizerPolicy(row) : null;
}

export async function createOrganizerPolicy(db: D1Database, input: NewOrganizerPolicy): Promise<OrganizerPolicy> {
  const now = nowMs();
  const organizerPolicy: OrganizerPolicy = {
    id: newId(),
    ownerId: input.ownerId,
    agentId: input.agentId,
    organizerEmail: input.organizerEmail,
    scope: input.scope,
    recipientMode: input.recipientMode,
    revision: input.revision,
    revokedAt: input.revokedAt ?? null,
    createdAt: now,
    updatedAt: now,
  };
  await db
    .prepare("INSERT INTO organizer_policies (id, owner_id, agent_id, organizer_email, scope, recipient_mode, revision, revoked_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(organizerPolicy.id, organizerPolicy.ownerId, organizerPolicy.agentId, organizerPolicy.organizerEmail, organizerPolicy.scope, organizerPolicy.recipientMode, organizerPolicy.revision, organizerPolicy.revokedAt, now, now)
    .run();
  return organizerPolicy;
}

export async function updateOrganizerPolicy(
  db: D1Database,
  ownerId: string,
  id: string,
  patch: Partial<Omit<NewOrganizerPolicy, "ownerId">>,
): Promise<OrganizerPolicy | null> {
  const current = await findOrganizerPolicy(db, ownerId, id);
  if (!current) return null;
  const next: OrganizerPolicy = { ...current, updatedAt: nowMs() };
  if (patch.agentId !== undefined) next.agentId = patch.agentId;
  if (patch.organizerEmail !== undefined) next.organizerEmail = patch.organizerEmail;
  if (patch.scope !== undefined) next.scope = patch.scope;
  if (patch.recipientMode !== undefined) next.recipientMode = patch.recipientMode;
  if (patch.revision !== undefined) next.revision = patch.revision;
  if (patch.revokedAt !== undefined) next.revokedAt = patch.revokedAt;
  await db
    .prepare("UPDATE organizer_policies SET agent_id = ?, organizer_email = ?, scope = ?, recipient_mode = ?, revision = ?, revoked_at = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
    .bind(next.agentId, next.organizerEmail, next.scope, next.recipientMode, next.revision, next.revokedAt, next.updatedAt, id, ownerId)
    .run();
  return next;
}

export async function deleteOrganizerPolicy(db: D1Database, ownerId: string, id: string): Promise<boolean> {
  const result = await db.prepare("DELETE FROM organizer_policies WHERE id = ? AND owner_id = ?").bind(id, ownerId).run();
  return (result.meta.changes ?? 0) > 0;
}
