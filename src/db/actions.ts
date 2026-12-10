// action_items repository. Every query filters by owner_id: an action row never leaves its owner's
// scope here. The Actions page reads the open rows by owner and status through idx_actions_owner,
// and update() compares the caller's revision so a newer save answers conflict instead of
// overwriting it.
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

/** The Actions page filters: a status and an assignee scope, both optional. */
export interface ActionFilters {
  status?: "open" | "done";
  owner?: "me" | "unassigned";
}

/** A partial edit with the revision the browser last saw. */
export interface ActionPatch {
  title?: string;
  assigneeId?: string | null;
  dueDate?: number | null;
  status?: "open" | "done";
  revision: number;
}

/** The outcome of an update: written, refused because a newer row exists, or not found. */
export type UpdateActionResult =
  | { kind: "updated"; action: ActionItem }
  | { kind: "conflict"; current: ActionItem }
  | { kind: "missing" };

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

function filterClause(ownerId: string, filters: ActionFilters): { clause: string; binds: Array<string | number> } {
  let clause = "";
  const binds: Array<string | number> = [ownerId];
  if (filters.status) {
    clause += " AND status = ?";
    binds.push(filters.status);
  }
  if (filters.owner === "me") {
    clause += " AND assignee_id = ?";
    binds.push(ownerId);
  } else if (filters.owner === "unassigned") {
    clause += " AND assignee_id IS NULL";
  }
  return { clause, binds };
}

/** The page rows: due date first, then newest. The owner and status index carries the scan. */
export async function listActions(
  db: D1Database,
  ownerId: string,
  filters: ActionFilters = {},
  limit = 25,
  offset = 0,
): Promise<ActionItem[]> {
  const { clause, binds } = filterClause(ownerId, filters);
  const sql = `SELECT * FROM action_items WHERE owner_id = ?${clause} ORDER BY due_date IS NULL, due_date ASC, created_at DESC, id DESC LIMIT ? OFFSET ?`;
  const { results } = await db
    .prepare(sql)
    .bind(...binds, limit, offset)
    .all<ActionItemRow>();
  return results.map(toActionItem);
}

/** The number of rows the same filters match. */
export async function countActions(db: D1Database, ownerId: string, filters: ActionFilters = {}): Promise<number> {
  const { clause, binds } = filterClause(ownerId, filters);
  const sql = `SELECT COUNT(*) AS n FROM action_items WHERE owner_id = ?${clause}`;
  const row = await db
    .prepare(sql)
    .bind(...binds)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

export async function findAction(db: D1Database, ownerId: string, id: string): Promise<ActionItem | null> {
  const row = await db.prepare("SELECT * FROM action_items WHERE id = ? AND owner_id = ?").bind(id, ownerId).first<ActionItemRow>();
  return row ? toActionItem(row) : null;
}

/** Compare the revision and write atomically; a stale revision leaves the row untouched. */
export async function updateAction(
  db: D1Database,
  ownerId: string,
  id: string,
  patch: ActionPatch,
): Promise<UpdateActionResult> {
  const current = await findAction(db, ownerId, id);
  if (!current) return { kind: "missing" };
  if (current.revision !== patch.revision) return { kind: "conflict", current };
  const next: ActionItem = {
    ...current,
    title: patch.title ?? current.title,
    assigneeId: patch.assigneeId === undefined ? current.assigneeId : patch.assigneeId,
    dueDate: patch.dueDate === undefined ? current.dueDate : patch.dueDate,
    status: patch.status ?? current.status,
    revision: current.revision + 1,
    updatedAt: nowMs(),
  };
  const result = await db
    .prepare("UPDATE action_items SET title = ?, assignee_id = ?, due_date = ?, status = ?, revision = ?, updated_at = ? WHERE id = ? AND owner_id = ? AND revision = ?")
    .bind(next.title, next.assigneeId, next.dueDate, next.status, next.revision, next.updatedAt, id, ownerId, patch.revision)
    .run();
  if ((result.meta.changes ?? 0) === 0) {
    const latest = await findAction(db, ownerId, id);
    return latest ? { kind: "conflict", current: latest } : { kind: "missing" };
  }
  return { kind: "updated", action: next };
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
  return findAction(db, ownerId, id);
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
  const current = await findAction(db, ownerId, id);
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

/** Every action item of one workspace. */
export async function deleteActionItemsForWorkspace(
  db: D1Database,
  ownerId: string,
  workspaceId: string,
): Promise<number> {
  const result = await db
    .prepare("DELETE FROM action_items WHERE owner_id = ? AND workspace_id = ?")
    .bind(ownerId, workspaceId)
    .run();
  return result.meta.changes ?? 0;
}