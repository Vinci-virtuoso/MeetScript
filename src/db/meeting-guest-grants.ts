// meeting_guest_grants repository. Every query filters by owner_id: a meeting_guest_grants row never leaves its owner's scope here.
import { newId, nowMs } from "./ids.js";

export interface MeetingGuestGrantRow {
  id: string;
  owner_id: string;
  workspace_id: string;
  meeting_id: string;
  email: string;
  grant_token_hash: string;
  permissions: string;
  expires_at: number;
  revoked_at: number | null;
  created_at: number;
  updated_at: number;
}

export interface MeetingGuestGrant {
  id: string;
  ownerId: string;
  workspaceId: string;
  meetingId: string;
  email: string;
  grantTokenHash: string;
  permissions: string;
  expiresAt: number;
  revokedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface NewMeetingGuestGrant {
  ownerId: string;
  workspaceId: string;
  meetingId: string;
  email: string;
  grantTokenHash: string;
  permissions: string;
  expiresAt: number;
  revokedAt?: number | null;
}

export function toMeetingGuestGrant(row: MeetingGuestGrantRow): MeetingGuestGrant {
  return {
    id: row.id,
    ownerId: row.owner_id,
    workspaceId: row.workspace_id,
    meetingId: row.meeting_id,
    email: row.email,
    grantTokenHash: row.grant_token_hash,
    permissions: row.permissions,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listMeetingGuestGrants(db: D1Database, ownerId: string, limit = 100): Promise<MeetingGuestGrant[]> {
  const { results } = await db
    .prepare("SELECT * FROM meeting_guest_grants WHERE owner_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?")
    .bind(ownerId, limit)
    .all<MeetingGuestGrantRow>();
  return results.map(toMeetingGuestGrant);
}

export async function countMeetingGuestGrants(db: D1Database, ownerId: string): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM meeting_guest_grants WHERE owner_id = ?").bind(ownerId).first<{ n: number }>();
  return row?.n ?? 0;
}

export async function findMeetingGuestGrant(db: D1Database, ownerId: string, id: string): Promise<MeetingGuestGrant | null> {
  const row = await db.prepare("SELECT * FROM meeting_guest_grants WHERE id = ? AND owner_id = ?").bind(id, ownerId).first<MeetingGuestGrantRow>();
  return row ? toMeetingGuestGrant(row) : null;
}

export async function createMeetingGuestGrant(db: D1Database, input: NewMeetingGuestGrant): Promise<MeetingGuestGrant> {
  const now = nowMs();
  const meetingGuestGrant: MeetingGuestGrant = {
    id: newId(),
    ownerId: input.ownerId,
    workspaceId: input.workspaceId,
    meetingId: input.meetingId,
    email: input.email,
    grantTokenHash: input.grantTokenHash,
    permissions: input.permissions,
    expiresAt: input.expiresAt,
    revokedAt: input.revokedAt ?? null,
    createdAt: now,
    updatedAt: now,
  };
  await db
    .prepare("INSERT INTO meeting_guest_grants (id, owner_id, workspace_id, meeting_id, email, grant_token_hash, permissions, expires_at, revoked_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(meetingGuestGrant.id, meetingGuestGrant.ownerId, meetingGuestGrant.workspaceId, meetingGuestGrant.meetingId, meetingGuestGrant.email, meetingGuestGrant.grantTokenHash, meetingGuestGrant.permissions, meetingGuestGrant.expiresAt, meetingGuestGrant.revokedAt, now, now)
    .run();
  return meetingGuestGrant;
}

export async function updateMeetingGuestGrant(
  db: D1Database,
  ownerId: string,
  id: string,
  patch: Partial<Omit<NewMeetingGuestGrant, "ownerId">>,
): Promise<MeetingGuestGrant | null> {
  const current = await findMeetingGuestGrant(db, ownerId, id);
  if (!current) return null;
  const next: MeetingGuestGrant = { ...current, updatedAt: nowMs() };
  if (patch.workspaceId !== undefined) next.workspaceId = patch.workspaceId;
  if (patch.meetingId !== undefined) next.meetingId = patch.meetingId;
  if (patch.email !== undefined) next.email = patch.email;
  if (patch.grantTokenHash !== undefined) next.grantTokenHash = patch.grantTokenHash;
  if (patch.permissions !== undefined) next.permissions = patch.permissions;
  if (patch.expiresAt !== undefined) next.expiresAt = patch.expiresAt;
  if (patch.revokedAt !== undefined) next.revokedAt = patch.revokedAt;
  await db
    .prepare("UPDATE meeting_guest_grants SET workspace_id = ?, meeting_id = ?, email = ?, grant_token_hash = ?, permissions = ?, expires_at = ?, revoked_at = ?, updated_at = ? WHERE id = ? AND owner_id = ?")
    .bind(next.workspaceId, next.meetingId, next.email, next.grantTokenHash, next.permissions, next.expiresAt, next.revokedAt, next.updatedAt, id, ownerId)
    .run();
  return next;
}

export async function deleteMeetingGuestGrant(db: D1Database, ownerId: string, id: string): Promise<boolean> {
  const result = await db.prepare("DELETE FROM meeting_guest_grants WHERE id = ? AND owner_id = ?").bind(id, ownerId).run();
  return (result.meta.changes ?? 0) > 0;
}
