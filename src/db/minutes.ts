// minutes repository. Every query filters by owner_id: a minutes row never leaves its owner's scope here.
import { newId, nowMs } from "./ids.js";

export interface MinutesRow {
  id: string;
  owner_id: string;
  workspace_id: string;
  meeting_id: string;
  version: number;
  transcript_version: number;
  body: string;
  created_at: number;
  updated_at: number;
}

export interface Minutes {
  id: string;
  ownerId: string;
  workspaceId: string;
  meetingId: string;
  version: number;
  transcriptVersion: number;
  body: string;
  createdAt: number;
  updatedAt: number;
}

export interface NewMinutes {
  ownerId: string;
  workspaceId: string;
  meetingId: string;
  version: number;
  transcriptVersion: number;
  body: string;
}

export function toMinutes(row: MinutesRow): Minutes {
  return {
    id: row.id,
    ownerId: row.owner_id,
    workspaceId: row.workspace_id,
    meetingId: row.meeting_id,
    version: row.version,
    transcriptVersion: row.transcript_version,
    body: row.body,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listMinutes(db: D1Database, ownerId: string, limit = 100): Promise<Minutes[]> {
  const { results } = await db
    .prepare("SELECT * FROM minutes WHERE owner_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?")
    .bind(ownerId, limit)
    .all<MinutesRow>();
  return results.map(toMinutes);
}

export async function countMinutes(db: D1Database, ownerId: string): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM minutes WHERE owner_id = ?").bind(ownerId).first<{ n: number }>();
  return row?.n ?? 0;
}

export async function findMinutes(db: D1Database, ownerId: string, id: string): Promise<Minutes | null> {
  const row = await db.prepare("SELECT * FROM minutes WHERE id = ? AND owner_id = ?").bind(id, ownerId).first<MinutesRow>();
  return row ? toMinutes(row) : null;
}

export async function createMinutes(db: D1Database, input: NewMinutes): Promise<Minutes> {
  const now = nowMs();
  const minutes: Minutes = {
    id: newId(),
    ownerId: input.ownerId,
    workspaceId: input.workspaceId,
    meetingId: input.meetingId,
    version: input.version,
    transcriptVersion: input.transcriptVersion,
    body: input.body,
    createdAt: now,
    updatedAt: now,
  };
  await db
    .prepare("INSERT INTO minutes (id, owner_id, workspace_id, meeting_id, version, transcript_version, body, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(minutes.id, minutes.ownerId, minutes.workspaceId, minutes.meetingId, minutes.version, minutes.transcriptVersion, minutes.body, now, now)
    .run();
  return minutes;
}

export async function updateMinutes(
  db: D1Database,
  ownerId: string,
  id: string,
  patch: Partial<Omit<NewMinutes, "ownerId">>,
): Promise<Minutes | null> {
  const current = await findMinutes(db, ownerId, id);
  if (!current) return null;
  const next: Minutes = { ...current, updatedAt: nowMs() };
  if (patch.workspaceId !== undefined) next.workspaceId = patch.workspaceId;
  if (patch.meetingId !== undefined) next.meetingId = patch.meetingId;
  if (patch.version !== undefined) next.version = patch.version;
  if (patch.transcriptVersion !== undefined) next.transcriptVersion = patch.transcriptVersion;
  if (patch.body !== undefined) next.body = patch.body;
  await db
    .prepare("UPDATE minutes SET workspace_id = ?, meeting_id = ?, version = ?, transcript_version = ?, body = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
    .bind(next.workspaceId, next.meetingId, next.version, next.transcriptVersion, next.body, next.updatedAt, id, ownerId)
    .run();
  return next;
}

export async function deleteMinutes(db: D1Database, ownerId: string, id: string): Promise<boolean> {
  const result = await db.prepare("DELETE FROM minutes WHERE id = ? AND owner_id = ?").bind(id, ownerId).run();
  return (result.meta.changes ?? 0) > 0;
}

export async function findMinutesVersion(
  db: D1Database,
  ownerId: string,
  meetingId: string,
  version: number,
): Promise<Minutes | null> {
  const row = await db
    .prepare("SELECT * FROM minutes WHERE owner_id = ? AND meeting_id = ? AND version = ?")
    .bind(ownerId, meetingId, version)
    .first<MinutesRow>();
  return row ? toMinutes(row) : null;
}

export async function findLatestMinutes(db: D1Database, ownerId: string, meetingId: string): Promise<Minutes | null> {
  const row = await db
    .prepare("SELECT * FROM minutes WHERE owner_id = ? AND meeting_id = ? ORDER BY version DESC LIMIT 1")
    .bind(ownerId, meetingId)
    .first<MinutesRow>();
  return row ? toMinutes(row) : null;
}

/** Every minutes version of one workspace. */
export async function deleteMinutesForWorkspace(
  db: D1Database,
  ownerId: string,
  workspaceId: string,
): Promise<number> {
  const result = await db
    .prepare("DELETE FROM minutes WHERE owner_id = ? AND workspace_id = ?")
    .bind(ownerId, workspaceId)
    .run();
  return result.meta.changes ?? 0;
}