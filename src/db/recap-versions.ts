// recap_versions repository. Every query filters by owner_id: a recap_versions row never leaves its owner's scope here.
import { newId, nowMs } from "./ids.js";

export interface RecapVersionRow {
  id: string;
  owner_id: string;
  workspace_id: string;
  meeting_id: string;
  version: number;
  minutes_version: number;
  transcript_version: number;
  completeness: string;
  artifact_hash: string;
  source_expires_at: number | null;
  created_at: number;
  updated_at: number;
}

export interface RecapVersion {
  id: string;
  ownerId: string;
  workspaceId: string;
  meetingId: string;
  version: number;
  minutesVersion: number;
  transcriptVersion: number;
  completeness: string;
  artifactHash: string;
  sourceExpiresAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface NewRecapVersion {
  ownerId: string;
  workspaceId: string;
  meetingId: string;
  version: number;
  minutesVersion: number;
  transcriptVersion: number;
  completeness: string;
  artifactHash: string;
  sourceExpiresAt?: number | null;
}

export function toRecapVersion(row: RecapVersionRow): RecapVersion {
  return {
    id: row.id,
    ownerId: row.owner_id,
    workspaceId: row.workspace_id,
    meetingId: row.meeting_id,
    version: row.version,
    minutesVersion: row.minutes_version,
    transcriptVersion: row.transcript_version,
    completeness: row.completeness,
    artifactHash: row.artifact_hash,
    sourceExpiresAt: row.source_expires_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listRecapVersions(db: D1Database, ownerId: string, limit = 100): Promise<RecapVersion[]> {
  const { results } = await db
    .prepare("SELECT * FROM recap_versions WHERE owner_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?")
    .bind(ownerId, limit)
    .all<RecapVersionRow>();
  return results.map(toRecapVersion);
}

export async function countRecapVersions(db: D1Database, ownerId: string): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM recap_versions WHERE owner_id = ?").bind(ownerId).first<{ n: number }>();
  return row?.n ?? 0;
}

export async function findRecapVersion(db: D1Database, ownerId: string, id: string): Promise<RecapVersion | null> {
  const row = await db.prepare("SELECT * FROM recap_versions WHERE id = ? AND owner_id = ?").bind(id, ownerId).first<RecapVersionRow>();
  return row ? toRecapVersion(row) : null;
}

export async function createRecapVersion(db: D1Database, input: NewRecapVersion): Promise<RecapVersion> {
  const now = nowMs();
  const recapVersion: RecapVersion = {
    id: newId(),
    ownerId: input.ownerId,
    workspaceId: input.workspaceId,
    meetingId: input.meetingId,
    version: input.version,
    minutesVersion: input.minutesVersion,
    transcriptVersion: input.transcriptVersion,
    completeness: input.completeness,
    artifactHash: input.artifactHash,
    sourceExpiresAt: input.sourceExpiresAt ?? null,
    createdAt: now,
    updatedAt: now,
  };
  await db
    .prepare("INSERT INTO recap_versions (id, owner_id, workspace_id, meeting_id, version, minutes_version, transcript_version, completeness, artifact_hash, source_expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(recapVersion.id, recapVersion.ownerId, recapVersion.workspaceId, recapVersion.meetingId, recapVersion.version, recapVersion.minutesVersion, recapVersion.transcriptVersion, recapVersion.completeness, recapVersion.artifactHash, recapVersion.sourceExpiresAt, now, now)
    .run();
  return recapVersion;
}

export async function updateRecapVersion(
  db: D1Database,
  ownerId: string,
  id: string,
  patch: Partial<Omit<NewRecapVersion, "ownerId">>,
): Promise<RecapVersion | null> {
  const current = await findRecapVersion(db, ownerId, id);
  if (!current) return null;
  const next: RecapVersion = { ...current, updatedAt: nowMs() };
  if (patch.workspaceId !== undefined) next.workspaceId = patch.workspaceId;
  if (patch.meetingId !== undefined) next.meetingId = patch.meetingId;
  if (patch.version !== undefined) next.version = patch.version;
  if (patch.minutesVersion !== undefined) next.minutesVersion = patch.minutesVersion;
  if (patch.transcriptVersion !== undefined) next.transcriptVersion = patch.transcriptVersion;
  if (patch.completeness !== undefined) next.completeness = patch.completeness;
  if (patch.artifactHash !== undefined) next.artifactHash = patch.artifactHash;
  if (patch.sourceExpiresAt !== undefined) next.sourceExpiresAt = patch.sourceExpiresAt;
  await db
    .prepare("UPDATE recap_versions SET workspace_id = ?, meeting_id = ?, version = ?, minutes_version = ?, transcript_version = ?, completeness = ?, artifact_hash = ?, source_expires_at = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
    .bind(next.workspaceId, next.meetingId, next.version, next.minutesVersion, next.transcriptVersion, next.completeness, next.artifactHash, next.sourceExpiresAt, next.updatedAt, id, ownerId)
    .run();
  return next;
}

export async function deleteRecapVersion(db: D1Database, ownerId: string, id: string): Promise<boolean> {
  const result = await db.prepare("DELETE FROM recap_versions WHERE id = ? AND owner_id = ?").bind(id, ownerId).run();
  return (result.meta.changes ?? 0) > 0;
}

/** The latest rendered recap of one meeting, owner scoped. */
export async function findLatestRecapVersion(
  db: D1Database,
  ownerId: string,
  meetingId: string,
): Promise<RecapVersion | null> {
  const row = await db
    .prepare("SELECT * FROM recap_versions WHERE owner_id = ? AND meeting_id = ? ORDER BY version DESC LIMIT 1")
    .bind(ownerId, meetingId)
    .first<RecapVersionRow>();
  return row ? toRecapVersion(row) : null;
}

/** The rendered recap artifacts of one workspace. */
export async function deleteRecapVersionsForWorkspace(
  db: D1Database,
  ownerId: string,
  workspaceId: string,
): Promise<number> {
  const result = await db
    .prepare("DELETE FROM recap_versions WHERE owner_id = ? AND workspace_id = ?")
    .bind(ownerId, workspaceId)
    .run();
  return result.meta.changes ?? 0;
}