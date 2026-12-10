// messages repository. Every query filters by owner_id: a messages row never leaves its owner's scope here.
import { newId, nowMs } from "./ids.js";

export interface MessageRow {
  id: string;
  owner_id: string;
  workspace_id: string;
  conversation_id: string;
  role: string;
  body: string;
  created_at: number;
  updated_at: number;
}

export interface Message {
  id: string;
  ownerId: string;
  workspaceId: string;
  conversationId: string;
  role: string;
  body: string;
  createdAt: number;
  updatedAt: number;
}

export interface NewMessage {
  ownerId: string;
  workspaceId: string;
  conversationId: string;
  role: string;
  body: string;
}

export function toMessage(row: MessageRow): Message {
  return {
    id: row.id,
    ownerId: row.owner_id,
    workspaceId: row.workspace_id,
    conversationId: row.conversation_id,
    role: row.role,
    body: row.body,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listMessages(db: D1Database, ownerId: string, limit = 100): Promise<Message[]> {
  const { results } = await db
    .prepare("SELECT * FROM messages WHERE owner_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?")
    .bind(ownerId, limit)
    .all<MessageRow>();
  return results.map(toMessage);
}

export async function countMessages(db: D1Database, ownerId: string): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM messages WHERE owner_id = ?").bind(ownerId).first<{ n: number }>();
  return row?.n ?? 0;
}

export async function findMessage(db: D1Database, ownerId: string, id: string): Promise<Message | null> {
  const row = await db.prepare("SELECT * FROM messages WHERE id = ? AND owner_id = ?").bind(id, ownerId).first<MessageRow>();
  return row ? toMessage(row) : null;
}

export async function createMessage(db: D1Database, input: NewMessage): Promise<Message> {
  const now = nowMs();
  const message: Message = {
    id: newId(),
    ownerId: input.ownerId,
    workspaceId: input.workspaceId,
    conversationId: input.conversationId,
    role: input.role,
    body: input.body,
    createdAt: now,
    updatedAt: now,
  };
  await db
    .prepare("INSERT INTO messages (id, owner_id, workspace_id, conversation_id, role, body, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(message.id, message.ownerId, message.workspaceId, message.conversationId, message.role, message.body, now, now)
    .run();
  return message;
}

export async function updateMessage(
  db: D1Database,
  ownerId: string,
  id: string,
  patch: Partial<Omit<NewMessage, "ownerId">>,
): Promise<Message | null> {
  const current = await findMessage(db, ownerId, id);
  if (!current) return null;
  const next: Message = { ...current, updatedAt: nowMs() };
  if (patch.workspaceId !== undefined) next.workspaceId = patch.workspaceId;
  if (patch.conversationId !== undefined) next.conversationId = patch.conversationId;
  if (patch.role !== undefined) next.role = patch.role;
  if (patch.body !== undefined) next.body = patch.body;
  await db
    .prepare("UPDATE messages SET workspace_id = ?, conversation_id = ?, role = ?, body = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
    .bind(next.workspaceId, next.conversationId, next.role, next.body, next.updatedAt, id, ownerId)
    .run();
  return next;
}

export async function deleteMessage(db: D1Database, ownerId: string, id: string): Promise<boolean> {
  const result = await db.prepare("DELETE FROM messages WHERE id = ? AND owner_id = ?").bind(id, ownerId).run();
  return (result.meta.changes ?? 0) > 0;
}

export async function listConversationMessages(
  db: D1Database,
  ownerId: string,
  conversationId: string,
  limit = 100,
): Promise<Message[]> {
  const { results } = await db
    .prepare("SELECT * FROM messages WHERE owner_id = ? AND conversation_id = ? ORDER BY created_at ASC, id ASC LIMIT ?")
    .bind(ownerId, conversationId, limit)
    .all<MessageRow>();
  return results.map(toMessage);
}

/** Every chat message of one workspace. */
export async function deleteMessagesForWorkspace(
  db: D1Database,
  ownerId: string,
  workspaceId: string,
): Promise<number> {
  const result = await db
    .prepare("DELETE FROM messages WHERE owner_id = ? AND workspace_id = ?")
    .bind(ownerId, workspaceId)
    .run();
  return result.meta.changes ?? 0;
}