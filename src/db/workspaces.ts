// workspaces repository. Every query filters by owner_id: a workspaces row never leaves its owner's scope here.
import { newId, nowMs } from "./ids.js";

export interface WorkspaceRow {
  id: string;
  owner_id: string;
  name: string;
  consent_version: string | null;
  privacy_audio_days: number;
  privacy_content_days: number;
  disclosure_version: string | null;
  deleted_at: number | null;
  created_at: number;
  updated_at: number;
}

export interface Workspace {
  id: string;
  ownerId: string;
  name: string;
  consentVersion: string | null;
  privacyAudioDays: number;
  privacyContentDays: number;
  disclosureVersion: string | null;
  deletedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface NewWorkspace {
  ownerId: string;
  name: string;
  consentVersion?: string | null;
  privacyAudioDays: number;
  privacyContentDays: number;
  disclosureVersion?: string | null;
  deletedAt?: number | null;
}

export function toWorkspace(row: WorkspaceRow): Workspace {
  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    consentVersion: row.consent_version,
    privacyAudioDays: row.privacy_audio_days,
    privacyContentDays: row.privacy_content_days,
    disclosureVersion: row.disclosure_version,
    deletedAt: row.deleted_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listWorkspaces(db: D1Database, ownerId: string, limit = 100): Promise<Workspace[]> {
  const { results } = await db
    .prepare("SELECT * FROM workspaces WHERE owner_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?")
    .bind(ownerId, limit)
    .all<WorkspaceRow>();
  return results.map(toWorkspace);
}

export async function countWorkspaces(db: D1Database, ownerId: string): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM workspaces WHERE owner_id = ?").bind(ownerId).first<{ n: number }>();
  return row?.n ?? 0;
}

export async function findWorkspace(db: D1Database, ownerId: string, id: string): Promise<Workspace | null> {
  const row = await db.prepare("SELECT * FROM workspaces WHERE id = ? AND owner_id = ?").bind(id, ownerId).first<WorkspaceRow>();
  return row ? toWorkspace(row) : null;
}

export async function createWorkspace(db: D1Database, input: NewWorkspace): Promise<Workspace> {
  const now = nowMs();
  const workspace: Workspace = {
    id: newId(),
    ownerId: input.ownerId,
    name: input.name,
    consentVersion: input.consentVersion ?? null,
    privacyAudioDays: input.privacyAudioDays,
    privacyContentDays: input.privacyContentDays,
    disclosureVersion: input.disclosureVersion ?? null,
    deletedAt: input.deletedAt ?? null,
    createdAt: now,
    updatedAt: now,
  };
  await db
    .prepare("INSERT INTO workspaces (id, owner_id, name, consent_version, privacy_audio_days, privacy_content_days, disclosure_version, deleted_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(workspace.id, workspace.ownerId, workspace.name, workspace.consentVersion, workspace.privacyAudioDays, workspace.privacyContentDays, workspace.disclosureVersion, workspace.deletedAt, now, now)
    .run();
  return workspace;
}

export async function updateWorkspace(
  db: D1Database,
  ownerId: string,
  id: string,
  patch: Partial<Omit<NewWorkspace, "ownerId">>,
): Promise<Workspace | null> {
  const current = await findWorkspace(db, ownerId, id);
  if (!current) return null;
  const next: Workspace = { ...current, updatedAt: nowMs() };
  if (patch.name !== undefined) next.name = patch.name;
  if (patch.consentVersion !== undefined) next.consentVersion = patch.consentVersion;
  if (patch.privacyAudioDays !== undefined) next.privacyAudioDays = patch.privacyAudioDays;
  if (patch.privacyContentDays !== undefined) next.privacyContentDays = patch.privacyContentDays;
  if (patch.disclosureVersion !== undefined) next.disclosureVersion = patch.disclosureVersion;
  if (patch.deletedAt !== undefined) next.deletedAt = patch.deletedAt;
  await db
    .prepare("UPDATE workspaces SET name = ?, consent_version = ?, privacy_audio_days = ?, privacy_content_days = ?, disclosure_version = ?, deleted_at = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
    .bind(next.name, next.consentVersion, next.privacyAudioDays, next.privacyContentDays, next.disclosureVersion, next.deletedAt, next.updatedAt, id, ownerId)
    .run();
  return next;
}

export async function deleteWorkspace(db: D1Database, ownerId: string, id: string): Promise<boolean> {
  const result = await db.prepare("DELETE FROM workspaces WHERE id = ? AND owner_id = ?").bind(id, ownerId).run();
  return (result.meta.changes ?? 0) > 0;
}
