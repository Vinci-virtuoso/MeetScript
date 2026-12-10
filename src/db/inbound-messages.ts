// inbound_messages repository. Every query filters by owner_id: a inbound_messages row never leaves its owner's scope here.
import { newId, nowMs } from "./ids.js";

export interface InboundMessageRow {
  id: string;
  owner_id: string;
  agent_id: string;
  workspace_id: string | null;
  fingerprint: string;
  received_at: number;
  from_address: string;
  subject: string;
  parse_state: string;
  payload_key: string | null;
  payload_expires_at: number | null;
  created_at: number;
  updated_at: number;
}

export interface InboundMessage {
  id: string;
  ownerId: string;
  agentId: string;
  workspaceId: string | null;
  fingerprint: string;
  receivedAt: number;
  fromAddress: string;
  subject: string;
  parseState: string;
  payloadKey: string | null;
  payloadExpiresAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface NewInboundMessage {
  ownerId: string;
  agentId: string;
  workspaceId?: string | null;
  fingerprint: string;
  receivedAt: number;
  fromAddress: string;
  subject: string;
  parseState: string;
  payloadKey?: string | null;
  payloadExpiresAt?: number | null;
}

export function toInboundMessage(row: InboundMessageRow): InboundMessage {
  return {
    id: row.id,
    ownerId: row.owner_id,
    agentId: row.agent_id,
    workspaceId: row.workspace_id,
    fingerprint: row.fingerprint,
    receivedAt: row.received_at,
    fromAddress: row.from_address,
    subject: row.subject,
    parseState: row.parse_state,
    payloadKey: row.payload_key,
    payloadExpiresAt: row.payload_expires_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listInboundMessages(db: D1Database, ownerId: string, limit = 100): Promise<InboundMessage[]> {
  const { results } = await db
    .prepare("SELECT * FROM inbound_messages WHERE owner_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?")
    .bind(ownerId, limit)
    .all<InboundMessageRow>();
  return results.map(toInboundMessage);
}

export async function countInboundMessages(db: D1Database, ownerId: string): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM inbound_messages WHERE owner_id = ?").bind(ownerId).first<{ n: number }>();
  return row?.n ?? 0;
}

export async function findInboundMessage(db: D1Database, ownerId: string, id: string): Promise<InboundMessage | null> {
  const row = await db.prepare("SELECT * FROM inbound_messages WHERE id = ? AND owner_id = ?").bind(id, ownerId).first<InboundMessageRow>();
  return row ? toInboundMessage(row) : null;
}

export async function createInboundMessage(db: D1Database, input: NewInboundMessage): Promise<InboundMessage> {
  const now = nowMs();
  const inboundMessage: InboundMessage = {
    id: newId(),
    ownerId: input.ownerId,
    agentId: input.agentId,
    workspaceId: input.workspaceId ?? null,
    fingerprint: input.fingerprint,
    receivedAt: input.receivedAt,
    fromAddress: input.fromAddress,
    subject: input.subject,
    parseState: input.parseState,
    payloadKey: input.payloadKey ?? null,
    payloadExpiresAt: input.payloadExpiresAt ?? null,
    createdAt: now,
    updatedAt: now,
  };
  await db
    .prepare("INSERT INTO inbound_messages (id, owner_id, agent_id, workspace_id, fingerprint, received_at, from_address, subject, parse_state, payload_key, payload_expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(inboundMessage.id, inboundMessage.ownerId, inboundMessage.agentId, inboundMessage.workspaceId, inboundMessage.fingerprint, inboundMessage.receivedAt, inboundMessage.fromAddress, inboundMessage.subject, inboundMessage.parseState, inboundMessage.payloadKey, inboundMessage.payloadExpiresAt, now, now)
    .run();
  return inboundMessage;
}

export async function updateInboundMessage(
  db: D1Database,
  ownerId: string,
  id: string,
  patch: Partial<Omit<NewInboundMessage, "ownerId">>,
): Promise<InboundMessage | null> {
  const current = await findInboundMessage(db, ownerId, id);
  if (!current) return null;
  const next: InboundMessage = { ...current, updatedAt: nowMs() };
  if (patch.agentId !== undefined) next.agentId = patch.agentId;
  if (patch.workspaceId !== undefined) next.workspaceId = patch.workspaceId;
  if (patch.fingerprint !== undefined) next.fingerprint = patch.fingerprint;
  if (patch.receivedAt !== undefined) next.receivedAt = patch.receivedAt;
  if (patch.fromAddress !== undefined) next.fromAddress = patch.fromAddress;
  if (patch.subject !== undefined) next.subject = patch.subject;
  if (patch.parseState !== undefined) next.parseState = patch.parseState;
  if (patch.payloadKey !== undefined) next.payloadKey = patch.payloadKey;
  if (patch.payloadExpiresAt !== undefined) next.payloadExpiresAt = patch.payloadExpiresAt;
  await db
    .prepare("UPDATE inbound_messages SET agent_id = ?, workspace_id = ?, fingerprint = ?, received_at = ?, from_address = ?, subject = ?, parse_state = ?, payload_key = ?, payload_expires_at = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
    .bind(next.agentId, next.workspaceId, next.fingerprint, next.receivedAt, next.fromAddress, next.subject, next.parseState, next.payloadKey, next.payloadExpiresAt, next.updatedAt, id, ownerId)
    .run();
  return next;
}

export async function deleteInboundMessage(db: D1Database, ownerId: string, id: string): Promise<boolean> {
  const result = await db.prepare("DELETE FROM inbound_messages WHERE id = ? AND owner_id = ?").bind(id, ownerId).run();
  return (result.meta.changes ?? 0) > 0;
}

export async function findInboundByFingerprint(
  db: D1Database,
  ownerId: string,
  agentId: string,
  fingerprint: string,
): Promise<InboundMessage | null> {
  const row = await db
    .prepare("SELECT * FROM inbound_messages WHERE owner_id = ? AND agent_id = ? AND fingerprint = ?")
    .bind(ownerId, agentId, fingerprint)
    .first<InboundMessageRow>();
  return row ? toInboundMessage(row) : null;
}

/** The invitations waiting for approval, newest first. */
export async function listPendingInvitations(db: D1Database, ownerId: string, limit = 4): Promise<InboundMessage[]> {
  const { results } = await db
    .prepare("SELECT * FROM inbound_messages WHERE owner_id = ? AND parse_state IN ('pending', 'needs_review') ORDER BY received_at DESC, id DESC LIMIT ?")
    .bind(ownerId, limit)
    .all<InboundMessageRow>();
  return results.map(toInboundMessage);
}
