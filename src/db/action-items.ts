// action_items repository. Every query filters by owner_id: a action_items row never leaves its owner's scope here.
import { newId, nowMs } from "./ids.js";

export interface ActionItemRow {
  id: string;
  owner_id: string;
  workspace_id: string;
  meeting_id: string;
  title: string;
  assignee_id: string | null;
  due_date: number | null;
  status: string;
  revision: number;
  created_at: number;
  updated_at: number;
}

export interface ActionItem {
  id: string;
  ownerId: string;
  workspaceId: string;
  meetingId: string;
  title: string;
  assigneeId: string | null;
  dueDate: number | null;
  status: string;
  revision: number;
  createdAt: number;
  updatedAt: number;
}

export interface NewActionItem {
  ownerId: string;
  workspaceId: string;
  meetingId: string;
  title: string;
  assigneeId?: string | null;
  dueDate?: number | null;
  status: string;
  revision: number;
}

export function toActionItem(row: ActionItemRow): ActionItem {
  return {
    id: row.id,
    ownerId: row.owner_id,
    workspaceId: row.workspace_id,
    meetingId: row.meeting_id,
    title: row.title,
    assigneeId: row.assignee_id,
    dueDate: row.due_date,
    status: row.status,
    revision: row.revision,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listActionItems(db: D1Database, ownerId: string, limit = 100): Promise<ActionItem[]> {
  const { results } = await db
    .prepare("SELECT * FROM action_items WHERE owner_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?")
    .bind(ownerId, limit)
    .all<ActionItemRow>();
  return results.map(toActionItem);
}

export async function countActionItems(db: D1Database, ownerId: string): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM action_items WHERE owner_id = ?").bind(ownerId).first<{ n: number }>();
  return row?.n ?? 0;
}

export async function findActionItem(db: D1Database, ownerId: string, id: string): Promise<ActionItem | null> {
  const row = await db.prepare("SELECT * FROM action_items WHERE id = ? AND owner_id = ?").bind(id, ownerId).first<ActionItemRow>();
  return row ? toActionItem(row) : null;
}

export async function createActionItem(db: D1Database, input: NewActionItem): Promise<ActionItem> {
  const now = nowMs();
  const actionItem: ActionItem = {
    id: newId(),
    ownerId: input.ownerId,
    workspaceId: input.workspaceId,
    meetingId: input.meetingId,
    title: input.title,
    assigneeId: input.assigneeId ?? null,
    dueDate: input.dueDate ?? null,
    status: input.status,
    revision: input.revision,
    createdAt: now,
    updatedAt: now,
  };
  await db
    .prepare("INSERT INTO action_items (id, owner_id, workspace_id, meeting_id, title, assignee_id, due_date, status, revision, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(actionItem.id, actionItem.ownerId, actionItem.workspaceId, actionItem.meetingId, actionItem.title, actionItem.assigneeId, actionItem.dueDate, actionItem.status, actionItem.revision, now, now)
    .run();
  return actionItem;
}

export async function updateActionItem(
  db: D1Database,
  ownerId: string,
  id: string,
  patch: Partial<Omit<NewActionItem, "ownerId">>,
): Promise<ActionItem | null> {
  const current = await findActionItem(db, ownerId, id);
  if (!current) return null;
  const next: ActionItem = { ...current, updatedAt: nowMs() };
  if (patch.workspaceId !== undefined) next.workspaceId = patch.workspaceId;
  if (patch.meetingId !== undefined) next.meetingId = patch.meetingId;
  if (patch.title !== undefined) next.title = patch.title;
  if (patch.assigneeId !== undefined) next.assigneeId = patch.assigneeId;
  if (patch.dueDate !== undefined) next.dueDate = patch.dueDate;
  if (patch.status !== undefined) next.status = patch.status;
  if (patch.revision !== undefined) next.revision = patch.revision;
  await db
    .prepare("UPDATE action_items SET workspace_id = ?, meeting_id = ?, title = ?, assignee_id = ?, due_date = ?, status = ?, revision = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
    .bind(next.workspaceId, next.meetingId, next.title, next.assigneeId, next.dueDate, next.status, next.revision, next.updatedAt, id, ownerId)
    .run();
  return next;
}

export async function deleteActionItem(db: D1Database, ownerId: string, id: string): Promise<boolean> {
  const result = await db.prepare("DELETE FROM action_items WHERE id = ? AND owner_id = ?").bind(id, ownerId).run();
  return (result.meta.changes ?? 0) > 0;
}

/** The open actions the home overview lists, newest first. */
export async function listOpenActions(db: D1Database, ownerId: string, limit = 4): Promise<ActionItem[]> {
  const { results } = await db
    .prepare("SELECT * FROM action_items WHERE owner_id = ? AND status = 'open' ORDER BY created_at DESC, id DESC LIMIT ?")
    .bind(ownerId, limit)
    .all<ActionItemRow>();
  return results.map(toActionItem);
}

/** Every action the minutes of one meeting found, oldest first, owner scoped. */
export async function listActionItemsForMeeting(
  db: D1Database,
  ownerId: string,
  meetingId: string,
  limit = 100,
): Promise<ActionItem[]> {
  const { results } = await db
    .prepare("SELECT * FROM action_items WHERE owner_id = ? AND meeting_id = ? ORDER BY created_at ASC, id ASC LIMIT ?")
    .bind(ownerId, meetingId, limit)
    .all<ActionItemRow>();
  return results.map(toActionItem);
}
