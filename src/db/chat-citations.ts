// chat_citations repository. Every query filters by owner_id: a chat_citations row never leaves its owner's scope here.
import { newId, nowMs } from "./ids.js";

export interface ChatCitationRow {
  id: string;
  owner_id: string;
  workspace_id: string;
  conversation_id: string;
  message_id: string;
  meeting_id: string;
  segment_id: string;
  label: string;
  created_at: number;
  updated_at: number;
}

export interface ChatCitation {
  id: string;
  ownerId: string;
  workspaceId: string;
  conversationId: string;
  messageId: string;
  meetingId: string;
  segmentId: string;
  label: string;
  createdAt: number;
  updatedAt: number;
}

export interface NewChatCitation {
  ownerId: string;
  workspaceId: string;
  conversationId: string;
  messageId: string;
  meetingId: string;
  segmentId: string;
  label: string;
}

export function toChatCitation(row: ChatCitationRow): ChatCitation {
  return {
    id: row.id,
    ownerId: row.owner_id,
    workspaceId: row.workspace_id,
    conversationId: row.conversation_id,
    messageId: row.message_id,
    meetingId: row.meeting_id,
    segmentId: row.segment_id,
    label: row.label,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listChatCitations(db: D1Database, ownerId: string, limit = 100): Promise<ChatCitation[]> {
  const { results } = await db
    .prepare("SELECT * FROM chat_citations WHERE owner_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?")
    .bind(ownerId, limit)
    .all<ChatCitationRow>();
  return results.map(toChatCitation);
}

export async function countChatCitations(db: D1Database, ownerId: string): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM chat_citations WHERE owner_id = ?").bind(ownerId).first<{ n: number }>();
  return row?.n ?? 0;
}

export async function findChatCitation(db: D1Database, ownerId: string, id: string): Promise<ChatCitation | null> {
  const row = await db.prepare("SELECT * FROM chat_citations WHERE id = ? AND owner_id = ?").bind(id, ownerId).first<ChatCitationRow>();
  return row ? toChatCitation(row) : null;
}

export async function createChatCitation(db: D1Database, input: NewChatCitation): Promise<ChatCitation> {
  const now = nowMs();
  const chatCitation: ChatCitation = {
    id: newId(),
    ownerId: input.ownerId,
    workspaceId: input.workspaceId,
    conversationId: input.conversationId,
    messageId: input.messageId,
    meetingId: input.meetingId,
    segmentId: input.segmentId,
    label: input.label,
    createdAt: now,
    updatedAt: now,
  };
  await db
    .prepare("INSERT INTO chat_citations (id, owner_id, workspace_id, conversation_id, message_id, meeting_id, segment_id, label, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(chatCitation.id, chatCitation.ownerId, chatCitation.workspaceId, chatCitation.conversationId, chatCitation.messageId, chatCitation.meetingId, chatCitation.segmentId, chatCitation.label, now, now)
    .run();
  return chatCitation;
}

export async function updateChatCitation(
  db: D1Database,
  ownerId: string,
  id: string,
  patch: Partial<Omit<NewChatCitation, "ownerId">>,
): Promise<ChatCitation | null> {
  const current = await findChatCitation(db, ownerId, id);
  if (!current) return null;
  const next: ChatCitation = { ...current, updatedAt: nowMs() };
  if (patch.workspaceId !== undefined) next.workspaceId = patch.workspaceId;
  if (patch.conversationId !== undefined) next.conversationId = patch.conversationId;
  if (patch.messageId !== undefined) next.messageId = patch.messageId;
  if (patch.meetingId !== undefined) next.meetingId = patch.meetingId;
  if (patch.segmentId !== undefined) next.segmentId = patch.segmentId;
  if (patch.label !== undefined) next.label = patch.label;
  await db
    .prepare("UPDATE chat_citations SET workspace_id = ?, conversation_id = ?, message_id = ?, meeting_id = ?, segment_id = ?, label = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
    .bind(next.workspaceId, next.conversationId, next.messageId, next.meetingId, next.segmentId, next.label, next.updatedAt, id, ownerId)
    .run();
  return next;
}

export async function deleteChatCitation(db: D1Database, ownerId: string, id: string): Promise<boolean> {
  const result = await db.prepare("DELETE FROM chat_citations WHERE id = ? AND owner_id = ?").bind(id, ownerId).run();
  return (result.meta.changes ?? 0) > 0;
}

/** Every citation of one conversation, owner scoped. */
export async function listCitationsForConversation(
  db: D1Database,
  ownerId: string,
  conversationId: string,
): Promise<ChatCitation[]> {
  const { results } = await db
    .prepare("SELECT * FROM chat_citations WHERE owner_id = ? AND conversation_id = ? ORDER BY created_at ASC, id ASC")
    .bind(ownerId, conversationId)
    .all<ChatCitationRow>();
  return results.map(toChatCitation);
}

/** The chat citations (search index rows) of one workspace. */
export async function deleteChatCitationsForWorkspace(
  db: D1Database,
  ownerId: string,
  workspaceId: string,
): Promise<number> {
  const result = await db
    .prepare("DELETE FROM chat_citations WHERE owner_id = ? AND workspace_id = ?")
    .bind(ownerId, workspaceId)
    .run();
  return result.meta.changes ?? 0;
}