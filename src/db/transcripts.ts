// transcripts repository. Every query filters by owner_id: a transcripts row never leaves its owner's scope here.
import { newId, nowMs } from "./ids.js";

export interface TranscriptRow {
  id: string;
  owner_id: string;
  workspace_id: string;
  meeting_id: string;
  version: number;
  language: string;
  model: string;
  created_at: number;
  updated_at: number;
}

export interface Transcript {
  id: string;
  ownerId: string;
  workspaceId: string;
  meetingId: string;
  version: number;
  language: string;
  model: string;
  createdAt: number;
  updatedAt: number;
}

export interface NewTranscript {
  ownerId: string;
  workspaceId: string;
  meetingId: string;
  version: number;
  language: string;
  model: string;
}

export function toTranscript(row: TranscriptRow): Transcript {
  return {
    id: row.id,
    ownerId: row.owner_id,
    workspaceId: row.workspace_id,
    meetingId: row.meeting_id,
    version: row.version,
    language: row.language,
    model: row.model,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listTranscripts(db: D1Database, ownerId: string, limit = 100): Promise<Transcript[]> {
  const { results } = await db
    .prepare("SELECT * FROM transcripts WHERE owner_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?")
    .bind(ownerId, limit)
    .all<TranscriptRow>();
  return results.map(toTranscript);
}

export async function countTranscripts(db: D1Database, ownerId: string): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM transcripts WHERE owner_id = ?").bind(ownerId).first<{ n: number }>();
  return row?.n ?? 0;
}

export async function findTranscript(db: D1Database, ownerId: string, id: string): Promise<Transcript | null> {
  const row = await db.prepare("SELECT * FROM transcripts WHERE id = ? AND owner_id = ?").bind(id, ownerId).first<TranscriptRow>();
  return row ? toTranscript(row) : null;
}

export async function createTranscript(db: D1Database, input: NewTranscript): Promise<Transcript> {
  const now = nowMs();
  const transcript: Transcript = {
    id: newId(),
    ownerId: input.ownerId,
    workspaceId: input.workspaceId,
    meetingId: input.meetingId,
    version: input.version,
    language: input.language,
    model: input.model,
    createdAt: now,
    updatedAt: now,
  };
  await db
    .prepare("INSERT INTO transcripts (id, owner_id, workspace_id, meeting_id, version, language, model, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(transcript.id, transcript.ownerId, transcript.workspaceId, transcript.meetingId, transcript.version, transcript.language, transcript.model, now, now)
    .run();
  return transcript;
}

export async function updateTranscript(
  db: D1Database,
  ownerId: string,
  id: string,
  patch: Partial<Omit<NewTranscript, "ownerId">>,
): Promise<Transcript | null> {
  const current = await findTranscript(db, ownerId, id);
  if (!current) return null;
  const next: Transcript = { ...current, updatedAt: nowMs() };
  if (patch.workspaceId !== undefined) next.workspaceId = patch.workspaceId;
  if (patch.meetingId !== undefined) next.meetingId = patch.meetingId;
  if (patch.version !== undefined) next.version = patch.version;
  if (patch.language !== undefined) next.language = patch.language;
  if (patch.model !== undefined) next.model = patch.model;
  await db
    .prepare("UPDATE transcripts SET workspace_id = ?, meeting_id = ?, version = ?, language = ?, model = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
    .bind(next.workspaceId, next.meetingId, next.version, next.language, next.model, next.updatedAt, id, ownerId)
    .run();
  return next;
}

export async function deleteTranscript(db: D1Database, ownerId: string, id: string): Promise<boolean> {
  const result = await db.prepare("DELETE FROM transcripts WHERE id = ? AND owner_id = ?").bind(id, ownerId).run();
  return (result.meta.changes ?? 0) > 0;
}

export async function findTranscriptVersion(
  db: D1Database,
  ownerId: string,
  meetingId: string,
  version: number,
): Promise<Transcript | null> {
  const row = await db
    .prepare("SELECT * FROM transcripts WHERE owner_id = ? AND meeting_id = ? AND version = ?")
    .bind(ownerId, meetingId, version)
    .first<TranscriptRow>();
  return row ? toTranscript(row) : null;
}

export async function findLatestTranscript(db: D1Database, ownerId: string, meetingId: string): Promise<Transcript | null> {
  const row = await db
    .prepare("SELECT * FROM transcripts WHERE owner_id = ? AND meeting_id = ? ORDER BY version DESC LIMIT 1")
    .bind(ownerId, meetingId)
    .first<TranscriptRow>();
  return row ? toTranscript(row) : null;
}

/** Every transcript version of one workspace. */
export async function deleteTranscriptsForWorkspace(
  db: D1Database,
  ownerId: string,
  workspaceId: string,
): Promise<number> {
  const result = await db
    .prepare("DELETE FROM transcripts WHERE owner_id = ? AND workspace_id = ?")
    .bind(ownerId, workspaceId)
    .run();
  return result.meta.changes ?? 0;
}