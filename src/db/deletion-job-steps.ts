// deletion_job_steps repository. One row per cleanup step of one deletion job. Every query filters
// by owner_id: a step row never leaves its owner's scope here. attempts counts how often a step ran,
// so a retry after a failure is visible and a step that failed is never reported as done.
import { newId, nowMs } from "./ids.js";

export interface DeletionJobStepRow {
  id: string;
  owner_id: string;
  job_id: string;
  step: string;
  state: string;
  attempts: number;
  detail: string | null;
  created_at: number;
  updated_at: number;
}

export interface DeletionJobStep {
  id: string;
  ownerId: string;
  jobId: string;
  step: string;
  state: string;
  attempts: number;
  detail: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface NewDeletionJobStep {
  ownerId: string;
  jobId: string;
  step: string;
  state: string;
  attempts: number;
  detail?: string | null;
}

export function toDeletionJobStep(row: DeletionJobStepRow): DeletionJobStep {
  return {
    id: row.id,
    ownerId: row.owner_id,
    jobId: row.job_id,
    step: row.step,
    state: row.state,
    attempts: row.attempts,
    detail: row.detail,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listDeletionJobSteps(
  db: D1Database,
  ownerId: string,
  jobId: string,
  limit = 50,
): Promise<DeletionJobStep[]> {
  const { results } = await db
    .prepare("SELECT * FROM deletion_job_steps WHERE owner_id = ? AND job_id = ? ORDER BY created_at ASC, id ASC LIMIT ?")
    .bind(ownerId, jobId, limit)
    .all<DeletionJobStepRow>();
  return results.map(toDeletionJobStep);
}

export async function findDeletionJobStep(
  db: D1Database,
  ownerId: string,
  id: string,
): Promise<DeletionJobStep | null> {
  const row = await db
    .prepare("SELECT * FROM deletion_job_steps WHERE id = ? AND owner_id = ?")
    .bind(id, ownerId)
    .first<DeletionJobStepRow>();
  return row ? toDeletionJobStep(row) : null;
}

export async function createDeletionJobStep(db: D1Database, input: NewDeletionJobStep): Promise<DeletionJobStep> {
  const now = nowMs();
  const step: DeletionJobStep = {
    id: newId(),
    ownerId: input.ownerId,
    jobId: input.jobId,
    step: input.step,
    state: input.state,
    attempts: input.attempts,
    detail: input.detail ?? null,
    createdAt: now,
    updatedAt: now,
  };
  await db
    .prepare("INSERT INTO deletion_job_steps (id, owner_id, job_id, step, state, attempts, detail, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(step.id, step.ownerId, step.jobId, step.step, step.state, step.attempts, step.detail, now, now)
    .run();
  return step;
}

export async function updateDeletionJobStep(
  db: D1Database,
  ownerId: string,
  id: string,
  patch: Partial<Omit<NewDeletionJobStep, "ownerId">>,
): Promise<DeletionJobStep | null> {
  const current = await findDeletionJobStep(db, ownerId, id);
  if (!current) return null;
  const next: DeletionJobStep = { ...current, updatedAt: nowMs() };
  if (patch.jobId !== undefined) next.jobId = patch.jobId;
  if (patch.step !== undefined) next.step = patch.step;
  if (patch.state !== undefined) next.state = patch.state;
  if (patch.attempts !== undefined) next.attempts = patch.attempts;
  if (patch.detail !== undefined) next.detail = patch.detail;
  await db
    .prepare("UPDATE deletion_job_steps SET job_id = ?, step = ?, state = ?, attempts = ?, detail = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
    .bind(next.jobId, next.step, next.state, next.attempts, next.detail, next.updatedAt, id, ownerId)
    .run();
  return next;
}

/** The step of one job by its stable key, so a resume never duplicates a step row. */
export async function findDeletionJobStepByKey(
  db: D1Database,
  ownerId: string,
  jobId: string,
  step: string,
): Promise<DeletionJobStep | null> {
  const row = await db
    .prepare("SELECT * FROM deletion_job_steps WHERE owner_id = ? AND job_id = ? AND step = ? LIMIT 1")
    .bind(ownerId, jobId, step)
    .first<DeletionJobStepRow>();
  return row ? toDeletionJobStep(row) : null;
}
