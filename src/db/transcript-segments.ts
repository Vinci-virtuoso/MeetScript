// transcript_segments repository. Every query filters by owner_id: a transcript_segments row never leaves its owner's scope here.
import { newId, nowMs } from "./ids.js";

export interface TranscriptSegmentRow {
  id: string;
  owner_id: string;
  workspace_id: string;
  meeting_id: string;
  version: number;
  sequence: number;
  starts_ms: number;
  ends_ms: number;
  speaker: string;
  text: string;
  created_at: number;
  updated_at: number;
}

export interface TranscriptSegment {
  id: string;
  ownerId: string;
  workspaceId: string;
  meetingId: string;
  version: number;
  sequence: number;
  startsMs: number;
  endsMs: number;
  speaker: string;
  text: string;
  createdAt: number;
  updatedAt: number;
}

export interface NewTranscriptSegment {
  ownerId: string;
  workspaceId: string;
  meetingId: string;
  version: number;
  sequence: number;
  startsMs: number;
  endsMs: number;
  speaker: string;
  text: string;
}

export function toTranscriptSegment(row: TranscriptSegmentRow): TranscriptSegment {
  return {
    id: row.id,
    ownerId: row.owner_id,
    workspaceId: row.workspace_id,
    meetingId: row.meeting_id,
    version: row.version,
    sequence: row.sequence,
    startsMs: row.starts_ms,
    endsMs: row.ends_ms,
    speaker: row.speaker,
    text: row.text,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listTranscriptSegments(db: D1Database, ownerId: string, limit = 100): Promise<TranscriptSegment[]> {
  const { results } = await db
    .prepare("SELECT * FROM transcript_segments WHERE owner_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?")
    .bind(ownerId, limit)
    .all<TranscriptSegmentRow>();
  return results.map(toTranscriptSegment);
}

export async function countTranscriptSegments(db: D1Database, ownerId: string): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM transcript_segments WHERE owner_id = ?").bind(ownerId).first<{ n: number }>();
  return row?.n ?? 0;
}

export async function findTranscriptSegment(db: D1Database, ownerId: string, id: string): Promise<TranscriptSegment | null> {
  const row = await db.prepare("SELECT * FROM transcript_segments WHERE id = ? AND owner_id = ?").bind(id, ownerId).first<TranscriptSegmentRow>();
  return row ? toTranscriptSegment(row) : null;
}

export async function createTranscriptSegment(db: D1Database, input: NewTranscriptSegment): Promise<TranscriptSegment> {
  const now = nowMs();
  const transcriptSegment: TranscriptSegment = {
    id: newId(),
    ownerId: input.ownerId,
    workspaceId: input.workspaceId,
    meetingId: input.meetingId,
    version: input.version,
    sequence: input.sequence,
    startsMs: input.startsMs,
    endsMs: input.endsMs,
    speaker: input.speaker,
    text: input.text,
    createdAt: now,
    updatedAt: now,
  };
  await db
    .prepare("INSERT INTO transcript_segments (id, owner_id, workspace_id, meeting_id, version, sequence, starts_ms, ends_ms, speaker, text, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(transcriptSegment.id, transcriptSegment.ownerId, transcriptSegment.workspaceId, transcriptSegment.meetingId, transcriptSegment.version, transcriptSegment.sequence, transcriptSegment.startsMs, transcriptSegment.endsMs, transcriptSegment.speaker, transcriptSegment.text, now, now)
    .run();
  return transcriptSegment;
}

export async function updateTranscriptSegment(
  db: D1Database,
  ownerId: string,
  id: string,
  patch: Partial<Omit<NewTranscriptSegment, "ownerId">>,
): Promise<TranscriptSegment | null> {
  const current = await findTranscriptSegment(db, ownerId, id);
  if (!current) return null;
  const next: TranscriptSegment = { ...current, updatedAt: nowMs() };
  if (patch.workspaceId !== undefined) next.workspaceId = patch.workspaceId;
  if (patch.meetingId !== undefined) next.meetingId = patch.meetingId;
  if (patch.version !== undefined) next.version = patch.version;
  if (patch.sequence !== undefined) next.sequence = patch.sequence;
  if (patch.startsMs !== undefined) next.startsMs = patch.startsMs;
  if (patch.endsMs !== undefined) next.endsMs = patch.endsMs;
  if (patch.speaker !== undefined) next.speaker = patch.speaker;
  if (patch.text !== undefined) next.text = patch.text;
  await db
    .prepare("UPDATE transcript_segments SET workspace_id = ?, meeting_id = ?, version = ?, sequence = ?, starts_ms = ?, ends_ms = ?, speaker = ?, text = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
    .bind(next.workspaceId, next.meetingId, next.version, next.sequence, next.startsMs, next.endsMs, next.speaker, next.text, next.updatedAt, id, ownerId)
    .run();
  return next;
}

export async function deleteTranscriptSegment(db: D1Database, ownerId: string, id: string): Promise<boolean> {
  const result = await db.prepare("DELETE FROM transcript_segments WHERE id = ? AND owner_id = ?").bind(id, ownerId).run();
  return (result.meta.changes ?? 0) > 0;
}

/** The exact transcript segment list for one meeting version, ordered by sequence. */
export async function listSegments(
  db: D1Database,
  ownerId: string,
  meetingId: string,
  version: number,
): Promise<TranscriptSegment[]> {
  const { results } = await db
    .prepare("SELECT * FROM transcript_segments WHERE owner_id = ? AND meeting_id = ? AND version = ? ORDER BY sequence ASC")
    .bind(ownerId, meetingId, version)
    .all<TranscriptSegmentRow>();
  return results.map(toTranscriptSegment);
}

/**
 * Keyword candidates over the caller's own transcript segments: every term is a LIKE over the text,
 * and the owner filter keeps another user's transcript out before ranking. The route reauthorizes
 * each candidate against the meetings table and the latest transcript version before generation.
 */
export async function searchTranscriptSegments(
  db: D1Database,
  ownerId: string,
  terms: string[],
  limit = 60,
): Promise<TranscriptSegment[]> {
  if (terms.length === 0) return [];
  const where = terms.map(() => "LOWER(text) LIKE ?").join(" OR ");
  const sql = `SELECT * FROM transcript_segments WHERE owner_id = ? AND (${where}) ORDER BY starts_ms DESC, id DESC LIMIT ?`;
  const { results } = await db
    .prepare(sql)
    .bind(ownerId, ...terms.map((term) => `%${term.toLowerCase()}%`), limit)
    .all<TranscriptSegmentRow>();
  return results.map(toTranscriptSegment);
}

/** Every transcript segment of one workspace. */
export async function deleteTranscriptSegmentsForWorkspace(
  db: D1Database,
  ownerId: string,
  workspaceId: string,
): Promise<number> {
  const result = await db
    .prepare("DELETE FROM transcript_segments WHERE owner_id = ? AND workspace_id = ?")
    .bind(ownerId, workspaceId)
    .run();
  return result.meta.changes ?? 0;
}