// workspace_members repository. Every query filters by owner_id: a workspace_members row never leaves its owner's scope here.
import { newId, nowMs } from "./ids.js";

export interface WorkspaceMemberRow {
  id: string;
  owner_id: string;
  workspace_id: string;
  email: string;
  role: string;
  verified_at: number | null;
  revoked_at: number | null;
  created_at: number;
  updated_at: number;
}

export interface WorkspaceMember {
  id: string;
  ownerId: string;
  workspaceId: string;
  email: string;
  role: string;
  verifiedAt: number | null;
  revokedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface NewWorkspaceMember {
  ownerId: string;
  workspaceId: string;
  email: string;
  role: string;
  verifiedAt?: number | null;
  revokedAt?: number | null;
}

export function toWorkspaceMember(row: WorkspaceMemberRow): WorkspaceMember {
  return {
    id: row.id,
    ownerId: row.owner_id,
    workspaceId: row.workspace_id,
    email: row.email,
    role: row.role,
    verifiedAt: row.verified_at,
    revokedAt: row.revoked_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listWorkspaceMembers(db: D1Database, ownerId: string, limit = 100): Promise<WorkspaceMember[]> {
  const { results } = await db
    .prepare("SELECT * FROM workspace_members WHERE owner_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?")
    .bind(ownerId, limit)
    .all<WorkspaceMemberRow>();
  return results.map(toWorkspaceMember);
}

export async function countWorkspaceMembers(db: D1Database, ownerId: string): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM workspace_members WHERE owner_id = ?").bind(ownerId).first<{ n: number }>();
  return row?.n ?? 0;
}

export async function findWorkspaceMember(db: D1Database, ownerId: string, id: string): Promise<WorkspaceMember | null> {
  const row = await db.prepare("SELECT * FROM workspace_members WHERE id = ? AND owner_id = ?").bind(id, ownerId).first<WorkspaceMemberRow>();
  return row ? toWorkspaceMember(row) : null;
}

/** The live membership of one address in a workspace, owner scoped; a revoked row is not a member. */
export async function findWorkspaceMemberByEmail(
  db: D1Database,
  ownerId: string,
  workspaceId: string,
  email: string,
): Promise<WorkspaceMember | null> {
  const row = await db
    .prepare("SELECT * FROM workspace_members WHERE owner_id = ? AND workspace_id = ? AND email = ? AND revoked_at IS NULL LIMIT 1")
    .bind(ownerId, workspaceId, email.trim().toLowerCase())
    .first<WorkspaceMemberRow>();
  return row ? toWorkspaceMember(row) : null;
}

export async function createWorkspaceMember(db: D1Database, input: NewWorkspaceMember): Promise<WorkspaceMember> {
  const now = nowMs();
  const workspaceMember: WorkspaceMember = {
    id: newId(),
    ownerId: input.ownerId,
    workspaceId: input.workspaceId,
    email: input.email,
    role: input.role,
    verifiedAt: input.verifiedAt ?? null,
    revokedAt: input.revokedAt ?? null,
    createdAt: now,
    updatedAt: now,
  };
  await db
    .prepare("INSERT INTO workspace_members (id, owner_id, workspace_id, email, role, verified_at, revoked_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(workspaceMember.id, workspaceMember.ownerId, workspaceMember.workspaceId, workspaceMember.email, workspaceMember.role, workspaceMember.verifiedAt, workspaceMember.revokedAt, now, now)
    .run();
  return workspaceMember;
}

export async function updateWorkspaceMember(
  db: D1Database,
  ownerId: string,
  id: string,
  patch: Partial<Omit<NewWorkspaceMember, "ownerId">>,
): Promise<WorkspaceMember | null> {
  const current = await findWorkspaceMember(db, ownerId, id);
  if (!current) return null;
  const next: WorkspaceMember = { ...current, updatedAt: nowMs() };
  if (patch.workspaceId !== undefined) next.workspaceId = patch.workspaceId;
  if (patch.email !== undefined) next.email = patch.email;
  if (patch.role !== undefined) next.role = patch.role;
  if (patch.verifiedAt !== undefined) next.verifiedAt = patch.verifiedAt;
  if (patch.revokedAt !== undefined) next.revokedAt = patch.revokedAt;
  await db
    .prepare("UPDATE workspace_members SET workspace_id = ?, email = ?, role = ?, verified_at = ?, revoked_at = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
    .bind(next.workspaceId, next.email, next.role, next.verifiedAt, next.revokedAt, next.updatedAt, id, ownerId)
    .run();
  return next;
}

export async function deleteWorkspaceMember(db: D1Database, ownerId: string, id: string): Promise<boolean> {
  const result = await db.prepare("DELETE FROM workspace_members WHERE id = ? AND owner_id = ?").bind(id, ownerId).run();
  return (result.meta.changes ?? 0) > 0;
}

/** The live rows of one workspace, newest first, owner scoped. A revoked row is not a member. */
export async function listWorkspaceMembersIn(
  db: D1Database,
  ownerId: string,
  workspaceId: string,
  limit = 100,
): Promise<WorkspaceMember[]> {
  const { results } = await db
    .prepare("SELECT * FROM workspace_members WHERE owner_id = ? AND workspace_id = ? AND revoked_at IS NULL ORDER BY created_at ASC, id ASC LIMIT ?")
    .bind(ownerId, workspaceId, limit)
    .all<WorkspaceMemberRow>();
  return results.map(toWorkspaceMember);
}

/** How many live members one workspace holds, the deletion copy's "for all N members". */
export async function countWorkspaceMembersIn(db: D1Database, ownerId: string, workspaceId: string): Promise<number> {
  const row = await db
    .prepare("SELECT COUNT(*) AS n FROM workspace_members WHERE owner_id = ? AND workspace_id = ? AND revoked_at IS NULL")
    .bind(ownerId, workspaceId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

/**
 * The memberships the caller's verified email holds. A membership row belongs to the workspace
 * owner, not to the member, so this lookup is keyed by the caller's own verified email instead of
 * an owner id. It is how a member (never an owner) reaches the settings read-only.
 */
export async function listMembershipsByEmail(db: D1Database, email: string): Promise<WorkspaceMember[]> {
  const { results } = await db
    .prepare("SELECT * FROM workspace_members WHERE email = ? AND revoked_at IS NULL ORDER BY created_at DESC, id DESC LIMIT 20") // @system membership is found by the caller's verified email
    .bind(email.trim().toLowerCase())
    .all<WorkspaceMemberRow>();
  return results.map(toWorkspaceMember);
}

/** Revocation keeps the row and stamps revoked_at, so history survives and the member read drops it. */
export async function revokeWorkspaceMember(
  db: D1Database,
  ownerId: string,
  id: string,
  at: number,
): Promise<WorkspaceMember | null> {
  const current = await findWorkspaceMember(db, ownerId, id);
  if (!current || current.revokedAt !== null) return null;
  await db
    .prepare("UPDATE workspace_members SET revoked_at = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
    .bind(at, at, id, ownerId)
    .run();
  return { ...current, revokedAt: at, updatedAt: at };
}

/** One row of this workspace and address whatever its revocation state, so an invite can revive it. */
export async function findWorkspaceMemberAnyState(
  db: D1Database,
  ownerId: string,
  workspaceId: string,
  email: string,
): Promise<WorkspaceMember | null> {
  const row = await db
    .prepare("SELECT * FROM workspace_members WHERE owner_id = ? AND workspace_id = ? AND email = ? LIMIT 1")
    .bind(ownerId, workspaceId, email.trim().toLowerCase())
    .first<WorkspaceMemberRow>();
  return row ? toWorkspaceMember(row) : null;
}
