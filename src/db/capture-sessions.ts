// capture_sessions repository. Every query filters by owner_id: a capture_sessions row never leaves its owner's scope here.
import { newId, nowMs } from "./ids.js";

export interface CaptureSessionRow {
  id: string;
  owner_id: string;
  workspace_id: string;
  meeting_id: string;
  state: string;
  heartbeat_at: number | null;
  started_at: number | null;
  ended_at: number | null;
  created_at: number;
  updated_at: number;
}

export interface CaptureSession {
  id: string;
  ownerId: string;
  workspaceId: string;
  meetingId: string;
  state: string;
  heartbeatAt: number | null;
  startedAt: number | null;
  endedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface NewCaptureSession {
  ownerId: string;
  workspaceId: string;
  meetingId: string;
  state: string;
  heartbeatAt?: number | null;
  startedAt?: number | null;
  endedAt?: number | null;
}

export function toCaptureSession(row: CaptureSessionRow): CaptureSession {
  return {
    id: row.id,
    ownerId: row.owner_id,
    workspaceId: row.workspace_id,
    meetingId: row.meeting_id,
    state: row.state,
    heartbeatAt: row.heartbeat_at,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listCaptureSessions(db: D1Database, ownerId: string, limit = 100): Promise<CaptureSession[]> {
  const { results } = await db
    .prepare("SELECT * FROM capture_sessions WHERE owner_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?")
    .bind(ownerId, limit)
    .all<CaptureSessionRow>();
  return results.map(toCaptureSession);
}

export async function countCaptureSessions(db: D1Database, ownerId: string): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM capture_sessions WHERE owner_id = ?").bind(ownerId).first<{ n: number }>();
  return row?.n ?? 0;
}

export async function findCaptureSession(db: D1Database, ownerId: string, id: string): Promise<CaptureSession | null> {
  const row = await db.prepare("SELECT * FROM capture_sessions WHERE id = ? AND owner_id = ?").bind(id, ownerId).first<CaptureSessionRow>();
  return row ? toCaptureSession(row) : null;
}

export async function createCaptureSession(db: D1Database, input: NewCaptureSession): Promise<CaptureSession> {
  const now = nowMs();
  const captureSession: CaptureSession = {
    id: newId(),
    ownerId: input.ownerId,
    workspaceId: input.workspaceId,
    meetingId: input.meetingId,
    state: input.state,
    heartbeatAt: input.heartbeatAt ?? null,
    startedAt: input.startedAt ?? null,
    endedAt: input.endedAt ?? null,
    createdAt: now,
    updatedAt: now,
  };
  await db
    .prepare("INSERT INTO capture_sessions (id, owner_id, workspace_id, meeting_id, state, heartbeat_at, started_at, ended_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(captureSession.id, captureSession.ownerId, captureSession.workspaceId, captureSession.meetingId, captureSession.state, captureSession.heartbeatAt, captureSession.startedAt, captureSession.endedAt, now, now)
    .run();
  return captureSession;
}

export async function updateCaptureSession(
  db: D1Database,
  ownerId: string,
  id: string,
  patch: Partial<Omit<NewCaptureSession, "ownerId">>,
): Promise<CaptureSession | null> {
  const current = await findCaptureSession(db, ownerId, id);
  if (!current) return null;
  const next: CaptureSession = { ...current, updatedAt: nowMs() };
  if (patch.workspaceId !== undefined) next.workspaceId = patch.workspaceId;
  if (patch.meetingId !== undefined) next.meetingId = patch.meetingId;
  if (patch.state !== undefined) next.state = patch.state;
  if (patch.heartbeatAt !== undefined) next.heartbeatAt = patch.heartbeatAt;
  if (patch.startedAt !== undefined) next.startedAt = patch.startedAt;
  if (patch.endedAt !== undefined) next.endedAt = patch.endedAt;
  await db
    .prepare("UPDATE capture_sessions SET workspace_id = ?, meeting_id = ?, state = ?, heartbeat_at = ?, started_at = ?, ended_at = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
    .bind(next.workspaceId, next.meetingId, next.state, next.heartbeatAt, next.startedAt, next.endedAt, next.updatedAt, id, ownerId)
    .run();
  return next;
}

export async function deleteCaptureSession(db: D1Database, ownerId: string, id: string): Promise<boolean> {
  const result = await db.prepare("DELETE FROM capture_sessions WHERE id = ? AND owner_id = ?").bind(id, ownerId).run();
  return (result.meta.changes ?? 0) > 0;
}

/** The capture session of one meeting, owner scoped (the newest when a retry left two). */
export async function findCaptureSessionByMeeting(
  db: D1Database,
  ownerId: string,
  meetingId: string,
): Promise<CaptureSession | null> {
  const row = await db
    .prepare("SELECT * FROM capture_sessions WHERE owner_id = ? AND meeting_id = ? ORDER BY created_at DESC, id DESC LIMIT 1")
    .bind(ownerId, meetingId)
    .first<CaptureSessionRow>();
  return row ? toCaptureSession(row) : null;
}

/** The capture lifecycle rows of one workspace. */
export async function deleteCaptureSessionsForWorkspace(
  db: D1Database,
  ownerId: string,
  workspaceId: string,
): Promise<number> {
  const result = await db
    .prepare("DELETE FROM capture_sessions WHERE owner_id = ? AND workspace_id = ?")
    .bind(ownerId, workspaceId)
    .run();
  return result.meta.changes ?? 0;
}