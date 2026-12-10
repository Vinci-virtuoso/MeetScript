// recording_chunks repository. Every query filters by owner_id: a recording_chunks row never leaves its owner's scope here.
import { newId, nowMs } from "./ids.js";

export interface RecordingChunkRow {
  id: string;
  owner_id: string;
  workspace_id: string;
  meeting_id: string;
  sequence: number;
  r2_key: string;
  bytes: number;
  duration_ms: number;
  created_at: number;
  updated_at: number;
}

export interface RecordingChunk {
  id: string;
  ownerId: string;
  workspaceId: string;
  meetingId: string;
  sequence: number;
  r2Key: string;
  bytes: number;
  durationMs: number;
  createdAt: number;
  updatedAt: number;
}

export interface NewRecordingChunk {
  ownerId: string;
  workspaceId: string;
  meetingId: string;
  sequence: number;
  r2Key: string;
  bytes: number;
  durationMs: number;
}

export function toRecordingChunk(row: RecordingChunkRow): RecordingChunk {
  return {
    id: row.id,
    ownerId: row.owner_id,
    workspaceId: row.workspace_id,
    meetingId: row.meeting_id,
    sequence: row.sequence,
    r2Key: row.r2_key,
    bytes: row.bytes,
    durationMs: row.duration_ms,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listRecordingChunks(db: D1Database, ownerId: string, limit = 100): Promise<RecordingChunk[]> {
  const { results } = await db
    .prepare("SELECT * FROM recording_chunks WHERE owner_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?")
    .bind(ownerId, limit)
    .all<RecordingChunkRow>();
  return results.map(toRecordingChunk);
}

export async function countRecordingChunks(db: D1Database, ownerId: string): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM recording_chunks WHERE owner_id = ?").bind(ownerId).first<{ n: number }>();
  return row?.n ?? 0;
}

export async function findRecordingChunk(db: D1Database, ownerId: string, id: string): Promise<RecordingChunk | null> {
  const row = await db.prepare("SELECT * FROM recording_chunks WHERE id = ? AND owner_id = ?").bind(id, ownerId).first<RecordingChunkRow>();
  return row ? toRecordingChunk(row) : null;
}

export async function createRecordingChunk(db: D1Database, input: NewRecordingChunk): Promise<RecordingChunk> {
  const now = nowMs();
  const recordingChunk: RecordingChunk = {
    id: newId(),
    ownerId: input.ownerId,
    workspaceId: input.workspaceId,
    meetingId: input.meetingId,
    sequence: input.sequence,
    r2Key: input.r2Key,
    bytes: input.bytes,
    durationMs: input.durationMs,
    createdAt: now,
    updatedAt: now,
  };
  await db
    .prepare("INSERT INTO recording_chunks (id, owner_id, workspace_id, meeting_id, sequence, r2_key, bytes, duration_ms, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(recordingChunk.id, recordingChunk.ownerId, recordingChunk.workspaceId, recordingChunk.meetingId, recordingChunk.sequence, recordingChunk.r2Key, recordingChunk.bytes, recordingChunk.durationMs, now, now)
    .run();
  return recordingChunk;
}

export async function updateRecordingChunk(
  db: D1Database,
  ownerId: string,
  id: string,
  patch: Partial<Omit<NewRecordingChunk, "ownerId">>,
): Promise<RecordingChunk | null> {
  const current = await findRecordingChunk(db, ownerId, id);
  if (!current) return null;
  const next: RecordingChunk = { ...current, updatedAt: nowMs() };
  if (patch.workspaceId !== undefined) next.workspaceId = patch.workspaceId;
  if (patch.meetingId !== undefined) next.meetingId = patch.meetingId;
  if (patch.sequence !== undefined) next.sequence = patch.sequence;
  if (patch.r2Key !== undefined) next.r2Key = patch.r2Key;
  if (patch.bytes !== undefined) next.bytes = patch.bytes;
  if (patch.durationMs !== undefined) next.durationMs = patch.durationMs;
  await db
    .prepare("UPDATE recording_chunks SET workspace_id = ?, meeting_id = ?, sequence = ?, r2_key = ?, bytes = ?, duration_ms = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
    .bind(next.workspaceId, next.meetingId, next.sequence, next.r2Key, next.bytes, next.durationMs, next.updatedAt, id, ownerId)
    .run();
  return next;
}

export async function deleteRecordingChunk(db: D1Database, ownerId: string, id: string): Promise<boolean> {
  const result = await db.prepare("DELETE FROM recording_chunks WHERE id = ? AND owner_id = ?").bind(id, ownerId).run();
  return (result.meta.changes ?? 0) > 0;
}

export async function listChunks(db: D1Database, ownerId: string, meetingId: string): Promise<RecordingChunk[]> {
  const { results } = await db
    .prepare("SELECT * FROM recording_chunks WHERE owner_id = ? AND meeting_id = ? ORDER BY sequence ASC")
    .bind(ownerId, meetingId)
    .all<RecordingChunkRow>();
  return results.map(toRecordingChunk);
}

/** Audio chunk rows of one workspace. Production also deletes the R2 objects; the D1 ledger is what this step proves locally. */
export async function deleteRecordingChunksForWorkspace(
  db: D1Database,
  ownerId: string,
  workspaceId: string,
): Promise<number> {
  const result = await db
    .prepare("DELETE FROM recording_chunks WHERE owner_id = ? AND workspace_id = ?")
    .bind(ownerId, workspaceId)
    .run();
  return result.meta.changes ?? 0;
}