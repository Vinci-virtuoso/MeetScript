// deletion_jobs repository. Every query filters by owner_id: a deletion_jobs row never leaves its owner's scope here.
import { newId, nowMs } from "./ids.js";

export interface DeletionJobRow {
  id: string;
  owner_id: string;
  workspace_id: string;
  state: string;
  requested_at: number;
  completed_at: number | null;
  created_at: number;
  updated_at: number;
}

export interface DeletionJob {
  id: string;
  ownerId: string;
  workspaceId: string;
  state: string;
  requestedAt: number;
  completedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface NewDeletionJob {
  ownerId: string;
  workspaceId: string;
  state: string;
  requestedAt: number;
  completedAt?: number | null;
}

export function toDeletionJob(row: DeletionJobRow): DeletionJob {
  return {
    id: row.id,
    ownerId: row.owner_id,
    workspaceId: row.workspace_id,
    state: row.state,
    requestedAt: row.requested_at,
    completedAt: row.completed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listDeletionJobs(db: D1Database, ownerId: string, limit = 100): Promise<DeletionJob[]> {
  const { results } = await db
    .prepare("SELECT * FROM deletion_jobs WHERE owner_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?")
    .bind(ownerId, limit)
    .all<DeletionJobRow>();
  return results.map(toDeletionJob);
}

export async function countDeletionJobs(db: D1Database, ownerId: string): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM deletion_jobs WHERE owner_id = ?").bind(ownerId).first<{ n: number }>();
  return row?.n ?? 0;
}

export async function findDeletionJob(db: D1Database, ownerId: string, id: string): Promise<DeletionJob | null> {
  const row = await db.prepare("SELECT * FROM deletion_jobs WHERE id = ? AND owner_id = ?").bind(id, ownerId).first<DeletionJobRow>();
  return row ? toDeletionJob(row) : null;
}

export async function createDeletionJob(db: D1Database, input: NewDeletionJob): Promise<DeletionJob> {
  const now = nowMs();
  const deletionJob: DeletionJob = {
    id: newId(),
    ownerId: input.ownerId,
    workspaceId: input.workspaceId,
    state: input.state,
    requestedAt: input.requestedAt,
    completedAt: input.completedAt ?? null,
    createdAt: now,
    updatedAt: now,
  };
  await db
    .prepare("INSERT INTO deletion_jobs (id, owner_id, workspace_id, state, requested_at, completed_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(deletionJob.id, deletionJob.ownerId, deletionJob.workspaceId, deletionJob.state, deletionJob.requestedAt, deletionJob.completedAt, now, now)
    .run();
  return deletionJob;
}

export async function updateDeletionJob(
  db: D1Database,
  ownerId: string,
  id: string,
  patch: Partial<Omit<NewDeletionJob, "ownerId">>,
): Promise<DeletionJob | null> {
  const current = await findDeletionJob(db, ownerId, id);
  if (!current) return null;
  const next: DeletionJob = { ...current, updatedAt: nowMs() };
  if (patch.workspaceId !== undefined) next.workspaceId = patch.workspaceId;
  if (patch.state !== undefined) next.state = patch.state;
  if (patch.requestedAt !== undefined) next.requestedAt = patch.requestedAt;
  if (patch.completedAt !== undefined) next.completedAt = patch.completedAt;
  await db
    .prepare("UPDATE deletion_jobs SET workspace_id = ?, state = ?, requested_at = ?, completed_at = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
    .bind(next.workspaceId, next.state, next.requestedAt, next.completedAt, next.updatedAt, id, ownerId)
    .run();
  return next;
}

export async function deleteDeletionJob(db: D1Database, ownerId: string, id: string): Promise<boolean> {
  const result = await db.prepare("DELETE FROM deletion_jobs WHERE id = ? AND owner_id = ?").bind(id, ownerId).run();
  return (result.meta.changes ?? 0) > 0;
}

/** The newest job of one workspace, complete or not, so the page can show completion after reload. */
export async function latestDeletionJobForWorkspace(
  db: D1Database,
  ownerId: string,
  workspaceId: string,
): Promise<DeletionJob | null> {
  const row = await db
    .prepare("SELECT * FROM deletion_jobs WHERE owner_id = ? AND workspace_id = ? ORDER BY created_at DESC, id DESC LIMIT 1")
    .bind(ownerId, workspaceId)
    .first<DeletionJobRow>();
  return row ? toDeletionJob(row) : null;
}

/** The job a second deletion request resumes: the newest one that has not completed. */
export async function findOpenDeletionJobForWorkspace(
  db: D1Database,
  ownerId: string,
  workspaceId: string,
): Promise<DeletionJob | null> {
  const row = await db
    .prepare("SELECT * FROM deletion_jobs WHERE owner_id = ? AND workspace_id = ? AND completed_at IS NULL ORDER BY created_at DESC, id DESC LIMIT 1")
    .bind(ownerId, workspaceId)
    .first<DeletionJobRow>();
  return row ? toDeletionJob(row) : null;
}
