// conversations repository. Every query filters by owner_id: a conversations row never leaves its owner's scope here.
import { newId, nowMs } from "./ids.js";

export interface ConversationRow {
  id: string;
  owner_id: string;
  workspace_id: string;
  scope: string;
  title: string;
  created_at: number;
  updated_at: number;
}

export interface Conversation {
  id: string;
  ownerId: string;
  workspaceId: string;
  scope: string;
  title: string;
  createdAt: number;
  updatedAt: number;
}

export interface NewConversation {
  ownerId: string;
  workspaceId: string;
  scope: string;
  title: string;
}

export function toConversation(row: ConversationRow): Conversation {
  return {
    id: row.id,
    ownerId: row.owner_id,
    workspaceId: row.workspace_id,
    scope: row.scope,
    title: row.title,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listConversations(db: D1Database, ownerId: string, limit = 100): Promise<Conversation[]> {
  const { results } = await db
    .prepare("SELECT * FROM conversations WHERE owner_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?")
    .bind(ownerId, limit)
    .all<ConversationRow>();
  return results.map(toConversation);
}

export async function countConversations(db: D1Database, ownerId: string): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM conversations WHERE owner_id = ?").bind(ownerId).first<{ n: number }>();
  return row?.n ?? 0;
}

export async function findConversation(db: D1Database, ownerId: string, id: string): Promise<Conversation | null> {
  const row = await db.prepare("SELECT * FROM conversations WHERE id = ? AND owner_id = ?").bind(id, ownerId).first<ConversationRow>();
  return row ? toConversation(row) : null;
}

export async function createConversation(db: D1Database, input: NewConversation): Promise<Conversation> {
  const now = nowMs();
  const conversation: Conversation = {
    id: newId(),
    ownerId: input.ownerId,
    workspaceId: input.workspaceId,
    scope: input.scope,
    title: input.title,
    createdAt: now,
    updatedAt: now,
  };
  await db
    .prepare("INSERT INTO conversations (id, owner_id, workspace_id, scope, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(conversation.id, conversation.ownerId, conversation.workspaceId, conversation.scope, conversation.title, now, now)
    .run();
  return conversation;
}

export async function updateConversation(
  db: D1Database,
  ownerId: string,
  id: string,
  patch: Partial<Omit<NewConversation, "ownerId">>,
): Promise<Conversation | null> {
  const current = await findConversation(db, ownerId, id);
  if (!current) return null;
  const next: Conversation = { ...current, updatedAt: nowMs() };
  if (patch.workspaceId !== undefined) next.workspaceId = patch.workspaceId;
  if (patch.scope !== undefined) next.scope = patch.scope;
  if (patch.title !== undefined) next.title = patch.title;
  await db
    .prepare("UPDATE conversations SET workspace_id = ?, scope = ?, title = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
    .bind(next.workspaceId, next.scope, next.title, next.updatedAt, id, ownerId)
    .run();
  return next;
}

export async function deleteConversation(db: D1Database, ownerId: string, id: string): Promise<boolean> {
  const result = await db.prepare("DELETE FROM conversations WHERE id = ? AND owner_id = ?").bind(id, ownerId).run();
  return (result.meta.changes ?? 0) > 0;
}

/** Every chat thread of one workspace. */
export async function deleteConversationsForWorkspace(
  db: D1Database,
  ownerId: string,
  workspaceId: string,
): Promise<number> {
  const result = await db
    .prepare("DELETE FROM conversations WHERE owner_id = ? AND workspace_id = ?")
    .bind(ownerId, workspaceId)
    .run();
  return result.meta.changes ?? 0;
}