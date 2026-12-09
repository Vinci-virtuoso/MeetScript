// recipient_lists repository. Every query filters by owner_id: a recipient_lists row never leaves its owner's scope here.
import { newId, nowMs } from "./ids.js";

export interface RecipientListRow {
  id: string;
  owner_id: string;
  workspace_id: string;
  meeting_id: string;
  revision: number;
  fingerprint: string;
  created_at: number;
  updated_at: number;
}

export interface RecipientList {
  id: string;
  ownerId: string;
  workspaceId: string;
  meetingId: string;
  revision: number;
  fingerprint: string;
  createdAt: number;
  updatedAt: number;
}

export interface NewRecipientList {
  ownerId: string;
  workspaceId: string;
  meetingId: string;
  revision: number;
  fingerprint: string;
}

export function toRecipientList(row: RecipientListRow): RecipientList {
  return {
    id: row.id,
    ownerId: row.owner_id,
    workspaceId: row.workspace_id,
    meetingId: row.meeting_id,
    revision: row.revision,
    fingerprint: row.fingerprint,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listRecipientLists(db: D1Database, ownerId: string, limit = 100): Promise<RecipientList[]> {
  const { results } = await db
    .prepare("SELECT * FROM recipient_lists WHERE owner_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?")
    .bind(ownerId, limit)
    .all<RecipientListRow>();
  return results.map(toRecipientList);
}

export async function countRecipientLists(db: D1Database, ownerId: string): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM recipient_lists WHERE owner_id = ?").bind(ownerId).first<{ n: number }>();
  return row?.n ?? 0;
}

export async function findRecipientList(db: D1Database, ownerId: string, id: string): Promise<RecipientList | null> {
  const row = await db.prepare("SELECT * FROM recipient_lists WHERE id = ? AND owner_id = ?").bind(id, ownerId).first<RecipientListRow>();
  return row ? toRecipientList(row) : null;
}

export async function createRecipientList(db: D1Database, input: NewRecipientList): Promise<RecipientList> {
  const now = nowMs();
  const recipientList: RecipientList = {
    id: newId(),
    ownerId: input.ownerId,
    workspaceId: input.workspaceId,
    meetingId: input.meetingId,
    revision: input.revision,
    fingerprint: input.fingerprint,
    createdAt: now,
    updatedAt: now,
  };
  await db
    .prepare("INSERT INTO recipient_lists (id, owner_id, workspace_id, meeting_id, revision, fingerprint, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(recipientList.id, recipientList.ownerId, recipientList.workspaceId, recipientList.meetingId, recipientList.revision, recipientList.fingerprint, now, now)
    .run();
  return recipientList;
}

export async function updateRecipientList(
  db: D1Database,
  ownerId: string,
  id: string,
  patch: Partial<Omit<NewRecipientList, "ownerId">>,
): Promise<RecipientList | null> {
  const current = await findRecipientList(db, ownerId, id);
  if (!current) return null;
  const next: RecipientList = { ...current, updatedAt: nowMs() };
  if (patch.workspaceId !== undefined) next.workspaceId = patch.workspaceId;
  if (patch.meetingId !== undefined) next.meetingId = patch.meetingId;
  if (patch.revision !== undefined) next.revision = patch.revision;
  if (patch.fingerprint !== undefined) next.fingerprint = patch.fingerprint;
  await db
    .prepare("UPDATE recipient_lists SET workspace_id = ?, meeting_id = ?, revision = ?, fingerprint = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
    .bind(next.workspaceId, next.meetingId, next.revision, next.fingerprint, next.updatedAt, id, ownerId)
    .run();
  return next;
}

export async function deleteRecipientList(db: D1Database, ownerId: string, id: string): Promise<boolean> {
  const result = await db.prepare("DELETE FROM recipient_lists WHERE id = ? AND owner_id = ?").bind(id, ownerId).run();
  return (result.meta.changes ?? 0) > 0;
}
